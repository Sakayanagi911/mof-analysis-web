from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os
import tempfile
import threading
import time
import uuid

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from services import xtb_runner
from services.cost_analysis import get_corrected_linker_mw, get_hybrid_cp_correction

router = APIRouter()

START_TIME = time.monotonic()
MAX_CONCURRENT_XTB = max(1, int(os.getenv("MAX_CONCURRENT_XTB", "1")))
MAX_UPLOAD_BYTES = 2 * 1024 * 1024
JOB_TTL_SECONDS = 900

# ponytail: in-memory job dict + single-process executor; swap to Redis/Celery if multi-worker or >100 jobs/hr
_EXECUTOR = ThreadPoolExecutor(max_workers=MAX_CONCURRENT_XTB, thread_name_prefix="xtb-job")
_JOBS: dict[str, dict] = {}
_JOBS_LOCK = threading.Lock()


class CpEstimateRequest(BaseModel):
    smiles: str
    temperature_c: float = 85.0


def _prune_expired_jobs(now: float) -> None:
    expired = [jid for jid, job in _JOBS.items() if now - job["updated_at"] > JOB_TTL_SECONDS]
    for jid in expired:
        _JOBS.pop(jid, None)


def _active_job_count() -> int:
    return sum(1 for job in _JOBS.values() if job["status"] in ("queued", "running"))


def _run_xtb_job(job_id: str, upload_mode: str, files: list[tuple[str, bytes]]) -> None:
    with _JOBS_LOCK:
        if job_id in _JOBS:
            _JOBS[job_id]["status"] = "running"
            _JOBS[job_id]["updated_at"] = time.monotonic()

    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            paths = []
            for fname, payload in files:
                dest = Path(tmpdir) / Path(fname).name
                dest.write_bytes(payload)
                paths.append(str(dest))

            if upload_mode == "two_xyz":
                raw = xtb_runner.analyze_two_xyz_files(paths[0], paths[1])
            elif upload_mode == "single_xyz":
                raw = xtb_runner.analyze_embedded_xyz(paths[0])
            else:
                raw = xtb_runner.analyze_cif_structure(paths[0])

        result = xtb_runner.format_structure_result(raw, upload_mode)
        with _JOBS_LOCK:
            if job_id in _JOBS:
                _JOBS[job_id].update(
                    status="done",
                    results=result,
                    error=None if raw.get("success") else raw.get("error"),
                    updated_at=time.monotonic(),
                )
    except Exception as exc:
        with _JOBS_LOCK:
            if job_id in _JOBS:
                _JOBS[job_id].update(status="error", results=None, error=str(exc), updated_at=time.monotonic())


@router.get("/health")
async def health():
    with _JOBS_LOCK:
        _prune_expired_jobs(time.monotonic())
        active = _active_job_count()
    return {
        "status": "ok",
        "xtb_available": xtb_runner.XTB_AVAILABLE,
        "rdkit_available": True,
        "active_jobs": active,
        "max_jobs": MAX_CONCURRENT_XTB,
        "uptime_s": round(time.monotonic() - START_TIME, 1),
    }


@router.post("/api/cp-estimate")
async def estimate_cp(req: CpEstimateRequest):
    smiles = req.smiles.strip()
    if not smiles or smiles == "-":
        raise HTTPException(status_code=400, detail="Valid SMILES string is required")
    cp = get_hybrid_cp_correction(smiles, req.temperature_c)
    mw = get_corrected_linker_mw(smiles)
    return {
        "cp_final_j_mol_k": cp["cp_final_j_mol_k"],
        "cp_joback_j_mol_k": cp["cp_joback_j_mol_k"],
        "delta_cp_student": cp["delta_cp_student"],
        "linker_mw": mw,
    }


@router.post("/api/jobs/xtb")
async def submit_xtb_job(
    file_free: UploadFile | None = File(None),
    file_embedded: UploadFile | None = File(None),
    file: UploadFile | None = File(None),
):
    if not xtb_runner.XTB_AVAILABLE:
        raise HTTPException(status_code=503, detail="xTB binary unavailable on this node")

    files: list[tuple[str, bytes]] = []
    if file_free and file_embedded:
        upload_mode = "two_xyz"
        files = [
            (f"free_{Path(file_free.filename or 'free.xyz').name}", await file_free.read()),
            (f"embedded_{Path(file_embedded.filename or 'embedded.xyz').name}", await file_embedded.read()),
        ]
    elif file_embedded or (file and (file.filename or "").lower().endswith(".xyz")):
        upload_mode = "single_xyz"
        target = file_embedded or file
        files = [(f"embedded_{Path(target.filename or 'embedded.xyz').name}", await target.read())]
    elif file and (file.filename or "").lower().endswith(".cif"):
        upload_mode = "cif"
        files = [(f"structure_{Path(file.filename or 'structure.cif').name}", await file.read())]
    else:
        raise HTTPException(status_code=400, detail="Upload .xyz or .cif structure file(s)")

    total_bytes = sum(len(data) for _, data in files)
    if total_bytes == 0 or total_bytes > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Upload must be between 1 byte and 2 MB")

    now = time.monotonic()
    with _JOBS_LOCK:
        _prune_expired_jobs(now)
        if _active_job_count() >= MAX_CONCURRENT_XTB + 1:
            raise HTTPException(status_code=429, detail="Worker queue full; retry another node")
        job_id = uuid.uuid4().hex
        _JOBS[job_id] = {"status": "queued", "results": None, "error": None, "updated_at": now}

    _EXECUTOR.submit(_run_xtb_job, job_id, upload_mode, files)
    return JSONResponse(status_code=202, content={"job_id": job_id, "status": "queued"})


@router.get("/api/jobs/{job_id}")
async def get_xtb_job(job_id: str):
    now = time.monotonic()
    with _JOBS_LOCK:
        _prune_expired_jobs(now)
        job = _JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found or expired")
        return {
            "job_id": job_id,
            "status": job["status"],
            "results": job["results"],
            "error": job["error"],
        }
