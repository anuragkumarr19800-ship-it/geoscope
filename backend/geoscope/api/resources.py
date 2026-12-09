"""Application resources shared by the reference and photo-detection routes."""

from __future__ import annotations

import json
import re
import threading
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import Depends, HTTPException, Request

SAFE_ID = re.compile(r"^[a-zA-Z0-9_-]{1,96}$")


class RequestLimits:
    """Apply a short per-client budget to upload operations."""

    def __init__(self):
        self.events = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, request: Request, action: str, maximum: int) -> None:
        key = (request.client.host if request.client else "unknown", action)
        now = time.monotonic()
        with self.lock:
            queue = self.events[key]
            while queue and now - queue[0] >= 60:
                queue.popleft()
            if len(queue) >= maximum:
                raise HTTPException(
                    429,
                    "Please wait a minute before starting another operation.",
                    headers={"Retry-After": "60"},
                )
            queue.append(now)
            if len(self.events) > 2000:
                self.events = defaultdict(
                    deque,
                    {key: values for key, values in self.events.items() if values and now - values[-1] < 60},
                )


class AppResources:
    """Own the artifact directory and bounded upload worker for one process."""

    def __init__(self, artifacts: Path):
        self.artifacts = artifacts
        self.limits = RequestLimits()
        self.upload_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="geoscope-upload")

    @classmethod
    @contextmanager
    def open(cls, artifacts: Path):
        resources = cls(artifacts)
        try:
            yield resources
        finally:
            resources.upload_worker.shutdown(wait=False, cancel_futures=True)

    @property
    def study_ready(self) -> bool:
        return (self.artifacts / "study.json").is_file() and (self.artifacts / "model.joblib").is_file()

    def analysis_run_ids(self) -> list[str]:
        study = self.require_artifact("study.json")
        return [study["selected_run_id"]]

    def validate_run_id(self, run_id: str | None) -> None:
        if run_id is not None and run_id not in self.analysis_run_ids():
            raise HTTPException(404, "This patch analysis run is not available.")

    def require_artifact(self, name: str) -> dict:
        path = self.artifacts / name
        try:
            return _read_json(path, path.stat().st_mtime_ns)
        except FileNotFoundError:
            raise HTTPException(
                503, "Reference model artifacts are not prepared. Check the artifacts directory."
            ) from None


@lru_cache(maxsize=8)
def _read_json(path: Path, modified_ns: int) -> dict:
    """Cache immutable artifacts by path and revision."""
    del modified_ns
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def get_resources(request: Request) -> AppResources:
    return request.app.state.resources


Resources = Annotated[AppResources, Depends(get_resources)]
