"""Bound the request before multipart parsing and isolate image work from the event loop."""

from __future__ import annotations

import asyncio
import io
import warnings
from pathlib import Path

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.responses import JSONResponse


class UploadBodyLimitMiddleware:
    """Buffer at most two small request envelopes before the multipart parser sees them."""

    def __init__(self, app, limits: dict[str, int]):
        self.app = app
        self.limits = limits
        self.slots = asyncio.Semaphore(2)

    async def __call__(self, scope, receive, send):
        limit = self.limits.get(scope.get("path", "")) if scope["type"] == "http" else None
        if limit is None or scope.get("method") != "POST":
            await self.app(scope, receive, send)
            return
        if self.slots.locked():
            await JSONResponse({"detail": "Image analysis is busy. Please try again shortly."}, status_code=429)(scope, receive, send)
            return
        async with self.slots:
            chunks, received = [], 0
            while True:
                message = await receive()
                if message["type"] == "http.disconnect":
                    return
                chunk = message.get("body", b"")
                received += len(chunk)
                if received > limit:
                    await JSONResponse({"detail": "Each image must be smaller than 8 MB."}, status_code=413)(scope, receive, send)
                    return
                if chunk:
                    chunks.append(chunk)
                if not message.get("more_body", False):
                    break
            body = b"".join(chunks)
            chunks.clear()
            replayed = False

            async def bounded_receive():
                nonlocal replayed
                if not replayed:
                    replayed = True
                    return {"type": "http.request", "body": body, "more_body": False}
                return await receive()

            await self.app(scope, bounded_receive, send)


def decode_image(raw: bytes, min_side: int = 16, max_side: int = 4096) -> Image.Image:
    """Decode untrusted bytes as a bounded JPEG, PNG or WebP image and return it as RGB."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw)) as source:
                if source.format not in ("JPEG", "PNG", "WEBP"):
                    raise HTTPException(415, "Supported image formats are JPEG, PNG and WebP.")
                width, height = source.size
                if min(width, height) < min_side or max(width, height) > max_side:
                    raise HTTPException(422, f"Choose an image between {min_side} and {max_side} pixels on each side.")
                source.load()
                return ImageOps.exif_transpose(source).convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(422, "The file could not be decoded as a safe image.") from None


def analyze_upload(raw: bytes, artifacts_dir: Path) -> dict:
    """Decode, validate, resize and infer in the single bounded image worker."""
    notices = []
    rgb_source = decode_image(raw)
    width, height = rgb_source.size
    if width != height:
        min_dim = min(width, height)
        left = (width - min_dim) // 2
        top = (height - min_dim) // 2
        square = rgb_source.crop((left, top, left + min_dim, top + min_dim))
        image = square.resize((64, 64), Image.Resampling.LANCZOS)
        notices.append(f"Image center-cropped ({width}×{height} → {min_dim}×{min_dim}) to maintain 1:1 aspect ratio and scaled to 64×64.")
    elif (width, height) != (64, 64):
        image = rgb_source.resize((64, 64), Image.Resampling.LANCZOS)
        notices.append(f"Image scaled from {width}×{height} to the study's 64×64 patch format.")
    else:
        image = rgb_source
    from geoscope.inference import analyze_image
    result = analyze_image(image, artifacts_dir)
    result["warnings"] = notices + result.get("warnings", [])
    result["input_size"] = [width, height]
    result["retention"] = "The uploaded image is not retained after this request; temporary upload buffers are closed."
    return result
