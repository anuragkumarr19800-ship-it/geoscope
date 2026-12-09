"""Tests for the GeoScope Patch Detector (photo detection only)."""

import asyncio
import io
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from geoscope import app as app_module
from geoscope.features import FEATURE_NAMES, extract_features
from geoscope.settings import MAX_UPLOAD_ENVELOPE

BACKEND = Path(__file__).resolve().parents[1] / "backend" / "geoscope"
DEMO_PATCH_01 = Path(__file__).resolve().parents[1] / "examples" / "demo-patch-01.jpg"
DEMO_PATCH_02 = Path(__file__).resolve().parents[1] / "examples" / "demo-patch-02.jpg"
NETWORK = re.compile(
    r"^\s*(?:import|from)\s+(?:urllib|requests|httpx|aiohttp|http\.client|socket|websockets|google|openai|anthropic)\b",
    re.M,
)


@pytest.fixture
def client():
    with TestClient(app_module.app) as value:
        yield value


def test_application_code_makes_no_network_calls():
    offenders = [
        path.name for path in BACKEND.rglob("*.py")
        if NETWORK.search(path.read_text(encoding="utf-8"))
    ]
    assert offenders == []


def test_no_api_keys_are_read_by_the_application():
    for path in BACKEND.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert "API_KEY" not in text and ".env.local" not in text, path.name


def test_health_and_capabilities(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    assert health.json()["study_ready"] is True
    assert health.headers["x-content-type-options"] == "nosniff"

    cap = client.get("/api/capabilities")
    assert cap.status_code == 200
    data = cap.json()
    assert data["reference_run_id"] == "pca95-k10-s42"
    assert data["analysis_runs"] == ["pca95-k10-s42"]


@pytest.mark.parametrize(
    "method,route",
    [
        ("POST", "/api/map-regions"),
        ("POST", "/api/sort-photos"),
        ("POST", "/api/experiments"),
        ("GET", "/api/experiments"),
        ("GET", "/api/export/study.json"),
        ("GET", "/api/export/config.json"),
        ("GET", "/api/export/metrics.csv"),
    ],
)
def test_removed_feature_routes_are_gone(client, method, route):
    response = client.request(method, route)
    assert response.status_code in (404, 405)


def test_feature_extraction_is_deterministic():
    with Image.open(DEMO_PATCH_01) as image:
        first = extract_features(image)
        second = extract_features(image)
    assert first.shape == (len(FEATURE_NAMES),) == (78,)
    assert np.array_equal(first, second)


def test_detect_demo_patches(client):
    presets = client.get("/api/analyzer/presets")
    assert presets.status_code == 200
    preset_items = presets.json()
    assert len(preset_items) == 5
    for preset in preset_items:
        thumb = client.get(f"/api/patches/{preset['id']}.jpg")
        assert thumb.status_code == 200
        analyzed = client.post("/api/analyze", files={"file": (f"{preset['id']}.jpg", thumb.content, "image/jpeg")})
        assert analyzed.status_code == 200
        assert analyzed.json()["cluster_name"]

    res_01 = client.post("/api/analyze", files={"file": (DEMO_PATCH_01.name, DEMO_PATCH_01.read_bytes(), "image/jpeg")})
    assert res_01.status_code == 200
    assert res_01.headers["cache-control"] == "no-store"
    d1 = res_01.json()
    assert d1["cluster"] == 9
    assert d1["cluster_name"] == "Residential Buildings"
    assert len(d1["features"]) == 78
    assert len(d1["neighbors"]) == 8
    assert d1["anomaly"]["status"] in ("NORMAL", "BORDERLINE", "ANOMALY_DETECTED")

    res_02 = client.post("/api/analyze", files={"file": (DEMO_PATCH_02.name, DEMO_PATCH_02.read_bytes(), "image/jpeg")})
    assert res_02.status_code == 200
    d2 = res_02.json()
    assert d2["cluster"] == 3
    assert d2["cluster_name"] == "River & Waterways"
    assert d2["margin"] == pytest.approx(d2["alternate_distance"] - d2["distance"])
    assert d2["cluster"] != d2["alternate_cluster"]


def test_audit_and_built_frontend_serving(client):
    audit = client.get("/api/audit")
    assert audit.status_code == 200
    assert len(audit.json()["contingency"]) == 10
    assert client.get("/api/audit", params={"run_id": "unknown"}).status_code == 404

    index = client.get("/")
    assert index.status_code == 200
    assert "GeoScope · Satellite Photo Detector" in index.text
    asset_match = re.search(r'/assets/[^"\']+\.(?:js|css)', index.text)
    assert asset_match is not None
    assert client.get(asset_match.group(0)).status_code == 200


def test_non_square_image_is_center_cropped_and_detected(client):
    buffer = io.BytesIO()
    Image.new("RGB", (128, 64), (34, 92, 45)).save(buffer, format="PNG")
    res = client.post("/api/analyze", files={"file": ("wide.png", buffer.getvalue(), "image/png")})
    assert res.status_code == 200
    body = res.json()
    assert body["input_size"] == [128, 64]
    assert any("center-cropped" in w for w in body["warnings"])


def test_invalid_uploads_and_unknown_run_id_rejected(client):
    assert client.post("/api/analyze", files={"file": ("fake.jpg", b"not an image", "image/jpeg")}).status_code == 422
    assert client.post("/api/analyze", files={"file": ("empty.png", b"", "image/png")}).status_code == 422
    assert client.post(
        "/api/analyze",
        params={"run_id": "../model"},
        files={"file": (DEMO_PATCH_01.name, DEMO_PATCH_01.read_bytes(), "image/jpeg")},
    ).status_code == 404


def test_anonymous_previews_and_traversal(client):
    patch_id = client.get("/api/study").json()["points"][0]["id"]
    response = client.get(f"/api/patches/{patch_id}.jpg")
    assert response.status_code == 200 and response.headers["content-type"] == "image/jpeg"
    assert client.get("/api/patches/not-present.jpg").status_code == 404
    assert client.get("/api/patches/..%2F..%2Fteam.json.jpg").status_code == 404


def test_chunked_upload_is_bounded_before_multipart_parsing(client):
    boundary = "geoscope-test-boundary"
    header = f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="large.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode()
    payload = [header] + [b"x" * 65536] * 144 + [f"\r\n--{boundary}--\r\n".encode()]
    chunks = iter(enumerate(payload))
    consumed = 0
    messages = []

    async def receive():
        nonlocal consumed
        try:
            index, chunk = next(chunks)
        except StopIteration:
            await asyncio.Future()
        consumed += len(chunk)
        return {"type": "http.request", "body": chunk, "more_body": index < len(payload) - 1}

    async def send(message):
        messages.append(message)

    scope = {
        "type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1", "method": "POST", "scheme": "http", "path": "/api/analyze",
        "raw_path": b"/api/analyze", "query_string": b"", "root_path": "",
        "headers": [(b"content-type", f"multipart/form-data; boundary={boundary}".encode())],
        "client": ("127.0.0.1", 1234), "server": ("testserver", 80),
    }
    asyncio.run(asyncio.wait_for(app_module.app(scope, receive, send), timeout=10))
    assert next(message for message in messages if message["type"] == "http.response.start")["status"] == 413
    assert consumed <= MAX_UPLOAD_ENVELOPE + 65536


def test_image_decode_does_not_block_health_requests(client, monkeypatch):
    content = DEMO_PATCH_02.read_bytes()
    decode_started = threading.Event()
    real_open = Image.open

    def slow_open(*args, **kwargs):
        decode_started.set()
        time.sleep(0.6)
        return real_open(*args, **kwargs)

    monkeypatch.setattr(Image, "open", slow_open)
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(client.post, "/api/analyze", files={"file": ("patch.jpg", content, "image/jpeg")})
        assert decode_started.wait(timeout=5)
        started = time.monotonic()
        assert client.get("/api/health").status_code == 200
        latency = time.monotonic() - started
        assert future.result(timeout=10).status_code == 200
    assert latency < 0.4, f"Health request stalled for {latency:.3f}s during image decode"
