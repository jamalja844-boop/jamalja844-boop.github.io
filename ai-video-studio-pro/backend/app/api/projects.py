from __future__ import annotations

import shutil
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import services
from app.api.deps import current_user
from app.config import get_settings
from app.core.security import verify_path_signature
from app.db import get_db
from app.models import Job, Scene, User
from app.pipeline.costs import estimate_project
from app.pipeline.producer import project_dir, rel

router = APIRouter(tags=["projects"])

ALLOWED_UPLOADS = {
    "image": {".png", ".jpg", ".jpeg", ".webp"},
    "video": {".mp4", ".mov", ".webm", ".mkv"},
    "audio": {".mp3", ".wav", ".flac", ".ogg", ".m4a"},
}
MAX_UPLOAD_BYTES = 2 * 1024**3


class ProjectIn(BaseModel):
    title: str | None = None
    topic: str | None = None
    script: str | None = None
    language: str | None = None
    style: str | None = None
    duration_seconds: int | None = None
    resolution: str | None = None
    aspect_ratio: str | None = None
    fps: int | None = None
    pipeline: dict[str, str | None] | None = None
    options: dict[str, Any] | None = None
    character: dict[str, Any] | None = None


class SceneIn(BaseModel):
    title: str | None = None
    narration: str | None = None
    visual_prompt: str | None = None
    camera: str | None = None
    duration_seconds: float | None = None
    seed: int | None = None
    locked: bool | None = None


class BudgetIn(BaseModel):
    max_usd: float


class JobIn(BaseModel):
    kind: str = "produce"
    scene_id: str | None = None
    parts: list[str] | None = None
    reassemble: bool = True
    replan: bool = False


@router.get("/api/projects")
def list_projects(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [services.project_dict(p, with_scenes=False) for p in services.list_projects(db, user)]


@router.post("/api/projects", status_code=201)
def create_project(body: ProjectIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return services.project_dict(services.create_project(db, user, body.model_dump(exclude_none=True)))


@router.get("/api/projects/{project_id}")
def get_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    d = services.project_dict(p)
    active = db.scalar(select(Job).where(Job.project_id == p.id).order_by(Job.created_at.desc()))
    d["last_job"] = services.job_live(db, active) if active else None
    return d


@router.patch("/api/projects/{project_id}")
def update_project(project_id: str, body: ProjectIn, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    return services.project_dict(services.update_project(db, user, p, body.model_dump(exclude_none=True)))


@router.delete("/api/projects/{project_id}")
def delete_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    if not services.can_write(user):
        raise HTTPException(403, "Geen schrijfrechten")
    d = get_settings().projects_dir / p.id
    db.delete(p)
    db.commit()
    shutil.rmtree(d, ignore_errors=True)
    return {"ok": True}


@router.post("/api/projects/{project_id}/duplicate", status_code=201)
def duplicate_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    src = services.get_project(db, user, project_id)
    data = {k: getattr(src, k) for k in services.PROJECT_FIELDS}
    data["title"] = f"{src.title} (kopie)"
    p = services.create_project(db, user, data)
    for s in src.scenes:
        db.add(Scene(project_id=p.id, index=s.index, title=s.title, narration=s.narration,
                     visual_prompt=s.visual_prompt, camera=s.camera, duration_seconds=s.duration_seconds, seed=s.seed))
    db.commit()
    db.refresh(p)
    return services.project_dict(p)


@router.patch("/api/projects/{project_id}/scenes/{scene_id}")
def update_scene(project_id: str, scene_id: str, body: SceneIn, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    s = db.get(Scene, scene_id)
    if not s or s.project_id != p.id:
        raise HTTPException(404, "Scène niet gevonden")
    return services.scene_dict(services.update_scene(db, user, s, body.model_dump(exclude_none=True)))


@router.post("/api/projects/{project_id}/scenes", status_code=201)
def add_scene(project_id: str, body: SceneIn, after_index: int | None = None, user: User = Depends(current_user),
              db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    if not services.can_write(user):
        raise HTTPException(403, "Geen schrijfrechten")
    idx = len(p.scenes) if after_index is None else after_index + 1
    for s in p.scenes:
        if s.index >= idx:
            s.index += 1
    s = Scene(project_id=p.id, index=idx, title=body.title or "", narration=body.narration or "",
              visual_prompt=body.visual_prompt or "", camera=body.camera or "",
              duration_seconds=body.duration_seconds or 5, seed=body.seed or (idx * 7919))
    db.add(s)
    db.commit()
    return services.scene_dict(s)


@router.delete("/api/projects/{project_id}/scenes/{scene_id}")
def delete_scene(project_id: str, scene_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    s = db.get(Scene, scene_id)
    if not s or s.project_id != p.id:
        raise HTTPException(404, "Scène niet gevonden")
    db.delete(s)
    db.flush()
    db.refresh(p)
    for i, sc in enumerate(sorted(p.scenes, key=lambda x: x.index)):
        sc.index = i
    db.commit()
    return {"ok": True}


@router.post("/api/projects/{project_id}/scenes/reorder")
def reorder_scenes(project_id: str, order: list[str], user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    ids = {s.id: s for s in p.scenes}
    if set(order) != set(ids):
        raise HTTPException(400, "Volgorde moet alle scènes bevatten")
    for i, sid in enumerate(order):
        ids[sid].index = i
    db.commit()
    return {"ok": True}


async def _save_upload(file: UploadFile, kind: str, dest_dir: Path) -> Path:
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_UPLOADS[kind]:
        raise HTTPException(400, f"Bestandstype {ext or '?'} niet toegestaan voor {kind}")
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / f"{uuid.uuid4().hex[:12]}{ext}"
    size = 0
    with dest.open("wb") as f:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                f.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(413, "Bestand te groot")
            f.write(chunk)
    return dest


@router.post("/api/projects/{project_id}/scenes/{scene_id}/upload")
async def upload_scene_source(project_id: str, scene_id: str, kind: str = Query(pattern="^(image|video)$"),
                              file: UploadFile = File(...), user: User = Depends(current_user),
                              db: Session = Depends(get_db)):
    """Upload your own image (image-to-video) or video (video-to-video) for a scene."""
    p = services.get_project(db, user, project_id)
    s = db.get(Scene, scene_id)
    if not s or s.project_id != p.id:
        raise HTTPException(404, "Scène niet gevonden")
    dest = await _save_upload(file, kind, project_dir(p) / "uploads")
    services.update_scene(db, user, s, {f"source_{kind}": rel(dest)})
    return services.scene_dict(s)


@router.post("/api/projects/{project_id}/upload")
async def upload_project_asset(project_id: str, kind: str = Query(pattern="^(character|music)$"),
                               file: UploadFile = File(...), user: User = Depends(current_user),
                               db: Session = Depends(get_db)):
    """Character reference image (consistency) or your own background music."""
    p = services.get_project(db, user, project_id)
    dest = await _save_upload(file, "image" if kind == "character" else "audio", project_dir(p) / "uploads")
    if kind == "character":
        services.update_project(db, user, p, {"character": {**(p.character or {}), "reference_image": rel(dest)}})
    else:
        services.update_project(db, user, p, {"options": {**(p.options or {}), "music_file": rel(dest)}})
    return services.project_dict(p)


@router.get("/api/projects/{project_id}/estimate")
def estimate(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return estimate_project(db, services.get_project(db, user, project_id))


@router.post("/api/projects/{project_id}/budget")
def approve_budget(project_id: str, body: BudgetIn, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    return services.approve_budget(db, user, services.get_project(db, user, project_id), body.max_usd)


@router.post("/api/projects/{project_id}/jobs", status_code=201)
def start_job(project_id: str, body: JobIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = services.get_project(db, user, project_id)
    payload: dict[str, Any] = {}
    if body.kind == "scene":
        if not body.scene_id:
            raise HTTPException(400, "scene_id ontbreekt")
        payload = {"scene_id": body.scene_id, "parts": body.parts or ["voice", "visual", "clip"],
                   "reassemble": body.reassemble}
    if body.kind == "produce" and body.replan:
        payload["replan"] = True
    try:
        job = services.start_job(db, user, p, body.kind, payload)
    except ValueError as e:
        raise HTTPException(409, str(e)) from None
    return services.job_dict(job)


@router.get("/api/files/{path:path}")
def get_file(path: str, exp: int, sig: str):
    """Serve generated media with an expiring signature (works in <video>/<img> tags)."""
    if not verify_path_signature(path, exp, sig):
        raise HTTPException(403, "Link verlopen of ongeldig")
    base = get_settings().data_dir.resolve()
    full = (base / path).resolve()
    if base not in full.parents or not full.is_file():
        raise HTTPException(404, "Bestand niet gevonden")
    return FileResponse(full, filename=full.name if full.suffix == ".mp4" and "export" in full.parts else None)
