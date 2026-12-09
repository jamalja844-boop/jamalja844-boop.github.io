from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import admin_only, current_user
from app.core.audit import audit
from app.db import get_db
from app.models import AIModel, GPUTarget, Provider, Secret, User
from app.providers.base import Capability
from app.providers.comfyui import BUILTIN_WORKFLOWS
from app.providers.registry import REGISTRY, instantiate
from app.worker import enqueue

router = APIRouter(prefix="/api", tags=["providers"])


class ProviderIn(BaseModel):
    name: str
    kind: str
    base_url: str = ""
    secret_id: str | None = None
    gpu_target_id: str | None = None
    config: dict[str, Any] = {}
    enabled: bool = True
    is_paid: bool = False


class ModelIn(BaseModel):
    provider_id: str
    name: str
    capability: Capability
    model_ref: str = ""
    version: str = ""
    params: dict[str, Any] = {}
    min_vram_gb: float = 0
    cost_per_unit: float = 0
    cost_unit: str = "call"
    max_clip_seconds: float = 5
    enabled: bool = True


def provider_out(p: Provider) -> dict:
    return {"id": p.id, "name": p.name, "kind": p.kind, "base_url": p.base_url, "secret_id": p.secret_id,
            "gpu_target_id": p.gpu_target_id, "config": p.config, "enabled": p.enabled, "is_paid": p.is_paid,
            "last_check": p.last_check, "is_ai": REGISTRY[p.kind].is_ai if p.kind in REGISTRY else None,
            "model_count": len(p.models)}


def model_out(m: AIModel) -> dict:
    return {k: getattr(m, k) for k in ("id", "provider_id", "name", "capability", "model_ref", "version", "params",
                                       "min_vram_gb", "cost_per_unit", "cost_unit", "max_clip_seconds", "enabled",
                                       "install_state")} | {"provider_name": m.provider.name,
                                                             "provider_kind": m.provider.kind,
                                                             "is_ai": REGISTRY.get(m.provider.kind).is_ai
                                                             if m.provider.kind in REGISTRY else None}


def _validate(db: Session, body: ProviderIn) -> None:
    if body.kind not in REGISTRY:
        raise HTTPException(400, f"Onbekend providertype '{body.kind}'")
    if body.secret_id and not db.get(Secret, body.secret_id):
        raise HTTPException(400, "Sleutel bestaat niet")
    if body.gpu_target_id and not db.get(GPUTarget, body.gpu_target_id):
        raise HTTPException(400, "GPU-doel bestaat niet")


@router.get("/provider-kinds")
def kinds(_: User = Depends(current_user)):
    return {"kinds": [cls.describe() for cls in REGISTRY.values()], "comfyui_workflows": {
        k: {"label": v[0], "capability": v[1]} for k, v in BUILTIN_WORKFLOWS.items()}}


@router.get("/providers")
def list_providers(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return [provider_out(p) for p in db.scalars(select(Provider).order_by(Provider.name))]


@router.post("/providers", status_code=201)
def create_provider(body: ProviderIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    _validate(db, body)
    p = Provider(**body.model_dump())
    db.add(p)
    audit(db, user.id, "provider.created", name=p.name, kind=p.kind)
    db.commit()
    return provider_out(p)


@router.put("/providers/{pid}")
def update_provider(pid: str, body: ProviderIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    p = db.get(Provider, pid)
    if not p:
        raise HTTPException(404, "Provider niet gevonden")
    _validate(db, body)
    for k, v in body.model_dump().items():
        setattr(p, k, v)
    audit(db, user.id, "provider.updated", name=p.name)
    db.commit()
    return provider_out(p)


@router.delete("/providers/{pid}")
def delete_provider(pid: str, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    p = db.get(Provider, pid)
    if not p:
        raise HTTPException(404, "Provider niet gevonden")
    db.delete(p)
    audit(db, user.id, "provider.deleted", name=p.name)
    db.commit()
    return {"ok": True}


@router.post("/providers/{pid}/test")
async def test_provider(pid: str, _: User = Depends(admin_only), db: Session = Depends(get_db)):
    p = db.get(Provider, pid)
    if not p:
        raise HTTPException(404, "Provider niet gevonden")
    try:
        result = await instantiate(db, p).health()
    except Exception as e:  # noqa: BLE001
        result = {"ok": False, "detail": str(e)}
    p.last_check = result
    db.commit()
    return result


@router.get("/providers/{pid}/remote-models")
async def remote_models(pid: str, _: User = Depends(admin_only), db: Session = Depends(get_db)):
    p = db.get(Provider, pid)
    if not p:
        raise HTTPException(404, "Provider niet gevonden")
    try:
        return await instantiate(db, p).list_models()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Kon modellen niet ophalen: {e}") from None


@router.get("/models")
def list_models(capability: str | None = None, _: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(AIModel).order_by(AIModel.capability, AIModel.name)
    if capability:
        q = q.where(AIModel.capability == capability)
    return [model_out(m) for m in db.scalars(q)]


@router.post("/models", status_code=201)
def create_model(body: ModelIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    p = db.get(Provider, body.provider_id)
    if not p:
        raise HTTPException(400, "Provider bestaat niet")
    cls = REGISTRY.get(p.kind)
    if cls and body.capability not in cls.capabilities:
        raise HTTPException(400, f"{p.kind} ondersteunt '{body.capability}' niet")
    m = AIModel(**body.model_dump())
    db.add(m)
    audit(db, user.id, "model.created", name=m.name)
    db.commit()
    db.refresh(m)
    return model_out(m)


@router.put("/models/{mid}")
def update_model(mid: str, body: ModelIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    m = db.get(AIModel, mid)
    if not m:
        raise HTTPException(404, "Model niet gevonden")
    for k, v in body.model_dump().items():
        setattr(m, k, v)
    db.commit()
    return model_out(m)


@router.delete("/models/{mid}")
def delete_model(mid: str, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    m = db.get(AIModel, mid)
    if not m:
        raise HTTPException(404, "Model niet gevonden")
    db.delete(m)
    audit(db, user.id, "model.deleted", name=m.name)
    db.commit()
    return {"ok": True}


@router.post("/models/{mid}/install")
def install_model(mid: str, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    """Download/update a model on its provider (e.g. `ollama pull`). Runs as a background job."""
    m = db.get(AIModel, mid)
    if not m:
        raise HTTPException(404, "Model niet gevonden")
    job = enqueue(db, "model_install", user_id=user.id, payload={"model_id": m.id})
    m.install_state = "installing"  # shown at once, so the model list keeps polling until the job ends
    audit(db, user.id, "model.install", name=m.name)
    db.commit()
    return {"job_id": job.id}
