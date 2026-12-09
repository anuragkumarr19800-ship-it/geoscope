"""Read-only reference endpoints required by the Patch Analyzer."""

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from geoscope import __version__
from geoscope.api.resources import SAFE_ID, Resources
from geoscope.settings import MAX_UPLOAD

router = APIRouter(tags=["Reference model"])


@router.get("/health")
def health(resources: Resources):
    return {"status": "ok", "study_ready": resources.study_ready, "version": __version__}


@router.get("/capabilities")
def capabilities(resources: Resources):
    analysis_runs = resources.analysis_run_ids() if resources.study_ready else []
    return {
        "upload_max_bytes": MAX_UPLOAD,
        "reference_run_id": analysis_runs[0] if analysis_runs else None,
        "analysis_runs": analysis_runs,
    }


@router.get("/study")
def study(resources: Resources):
    data = resources.require_artifact("study.json")
    return {
        "dataset": data["dataset"],
        "feature_names": data["feature_names"],
        "selected_run_id": data["selected_run_id"],
        "runs": data["runs"],
        "points": [
            {"id": point["id"], "pca": point["pca"], "cluster": point["cluster"]}
            for point in data["points"]
        ],
    }


@router.get("/audit")
def reference_audit(resources: Resources, run_id: str | None = None):
    resources.validate_run_id(run_id)
    return resources.require_artifact("audit.json")


@router.get("/patches/{patch_id}.jpg")
def patch(patch_id: str, resources: Resources):
    if not SAFE_ID.fullmatch(patch_id):
        raise HTTPException(404, "Patch not found.")
    path = resources.artifacts / "thumbnails" / f"{patch_id}.jpg"
    if not path.is_file():
        raise HTTPException(404, "This patch is not part of the bundled preview cohort.")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})
