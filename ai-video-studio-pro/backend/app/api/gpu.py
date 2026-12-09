from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import admin_only, current_user
from app.core.audit import audit
from app.core.secrets_store import get_secret_value
from app.db import get_db
from app.gpu import manager
from app.models import AIModel, GPUTarget, User

router = APIRouter(prefix="/api/gpu", tags=["gpu"])
KINDS = {"local": "Eigen computer", "lan_server": "Lokale AI-server", "runpod": "RunPod", "vastai": "Vast.ai",
         "custom": "Andere GPU-provider", "api": "Officiële video-API"}


class TargetIn(BaseModel):
    name: str
    kind: str
    endpoint: str = ""
    secret_id: str | None = None
    hourly_cost: float = 0
    config: dict[str, Any] = {}
    enabled: bool = True


class PodIn(BaseModel):
    name: str
    image: str = "runpod/comfyui:latest"
    gpu_id: str
    gpu_count: int = 1
    ports: list[str] = ["8188/http", "22/tcp"]
    cloud: str = "SECURE"
    confirm_paid: bool = False


def out(t: GPUTarget) -> dict:
    return {k: getattr(t, k) for k in ("id", "name", "kind", "endpoint", "secret_id", "hourly_cost", "config",
                                       "detected", "status", "enabled", "updated_at")} | {"kind_label": KINDS.get(t.kind)}


def _get(db: Session, tid: str) -> GPUTarget:
    t = db.get(GPUTarget, tid)
    if not t:
        raise HTTPException(404, "GPU-doel niet gevonden")
    return t


@router.get("/kinds")
def kinds(_: User = Depends(current_user)):
    return KINDS


@router.get("/local")
async def local(_: User = Depends(current_user)):
    return await manager.detect_local()


@router.get("/targets")
def list_targets(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return [out(t) for t in db.scalars(select(GPUTarget).order_by(GPUTarget.name))]


@router.post("/targets", status_code=201)
def create_target(body: TargetIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    if body.kind not in KINDS:
        raise HTTPException(400, "Onbekend type")
    t = GPUTarget(**body.model_dump())
    db.add(t)
    audit(db, user.id, "gpu.created", name=t.name)
    db.commit()
    return out(t)


@router.put("/targets/{tid}")
def update_target(tid: str, body: TargetIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    t = _get(db, tid)
    for k, v in body.model_dump().items():
        setattr(t, k, v)
    db.commit()
    return out(t)


@router.delete("/targets/{tid}")
def delete_target(tid: str, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    db.delete(_get(db, tid))
    db.commit()
    return {"ok": True}


@router.post("/targets/{tid}/detect")
async def detect(tid: str, _: User = Depends(admin_only), db: Session = Depends(get_db)):
    t = _get(db, tid)
    try:
        t.detected = await manager.detect_target(t.kind, t.endpoint, get_secret_value(db, t.secret_id))
        t.status = "online"
    except Exception as e:  # noqa: BLE001
        t.detected = {"error": str(e)}
        t.status = "offline"
    db.commit()
    return out(t)


@router.get("/targets/{tid}/compatibility")
def compatibility(tid: str, _: User = Depends(current_user), db: Session = Depends(get_db)):
    t = _get(db, tid)
    vram = float((t.detected or {}).get("best_vram_gb") or 0)
    models = [{"id": m.id, "name": m.name, "capability": m.capability, "min_vram_gb": m.min_vram_gb}
              for m in db.scalars(select(AIModel))]
    return {"vram_gb": vram, "models": manager.compatibility(models, vram)}


@router.get("/targets/{tid}/runpod/gpus")
async def runpod_gpus(tid: str, _: User = Depends(admin_only), db: Session = Depends(get_db)):
    t = _get(db, tid)
    key = get_secret_value(db, t.secret_id)
    if t.kind != "runpod" or not key:
        raise HTTPException(400, "Geen RunPod-doel met API-sleutel")
    return await manager.RunPod(key).gpu_types()


@router.post("/targets/{tid}/runpod/pods")
async def runpod_create(tid: str, body: PodIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    """Start a paid RunPod pod. Requires explicit confirmation (confirm_paid=true)."""
    t = _get(db, tid)
    key = get_secret_value(db, t.secret_id)
    if t.kind != "runpod" or not key:
        raise HTTPException(400, "Geen RunPod-doel met API-sleutel")
    if not body.confirm_paid:
        raise HTTPException(400, "Bevestig eerst dat dit een betaalde GPU start (confirm_paid)")
    pod = await manager.RunPod(key).create_pod(name=body.name, image=body.image, gpu_id=body.gpu_id,
                                               gpu_count=body.gpu_count, ports=body.ports, cloud=body.cloud)
    audit(db, user.id, "gpu.runpod.create", pod=pod.get("id"), gpu=body.gpu_id)
    db.commit()
    return pod


@router.post("/targets/{tid}/runpod/pods/{pod_id}/{action}")
async def runpod_action(tid: str, pod_id: str, action: str, user: User = Depends(admin_only),
                        db: Session = Depends(get_db)):
    t = _get(db, tid)
    key = get_secret_value(db, t.secret_id)
    if t.kind != "runpod" or not key:
        raise HTTPException(400, "Geen RunPod-doel met API-sleutel")
    res = await manager.RunPod(key).action(pod_id, action)
    audit(db, user.id, f"gpu.runpod.{action}", pod=pod_id)
    db.commit()
    return res


@router.get("/targets/{tid}/vast/offers")
async def vast_offers(tid: str, min_vram_gb: float = 16, max_dph: float = 2.0, _: User = Depends(admin_only),
                      db: Session = Depends(get_db)):
    t = _get(db, tid)
    key = get_secret_value(db, t.secret_id)
    if t.kind != "vastai" or not key:
        raise HTTPException(400, "Geen Vast.ai-doel met API-sleutel")
    return await manager.VastAI(key).offers(min_vram_gb, max_dph)
