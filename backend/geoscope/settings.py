"""Filesystem paths and upload resource limits for the photo detector."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ARTIFACTS = Path(os.getenv("GEOSCOPE_ARTIFACTS", str(ROOT / "artifacts"))).resolve()
FRONTEND = ROOT / "frontend" / "dist"

MAX_UPLOAD = 8 * 1024 * 1024
MAX_UPLOAD_ENVELOPE = MAX_UPLOAD + 256 * 1024
UPLOAD_LIMITS = {
    "/api/analyze": MAX_UPLOAD_ENVELOPE,
}
