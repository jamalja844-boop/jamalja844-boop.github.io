"""Goedkeuringen, providers/modellen, agents, kosten, systeemstatus en audit-log."""
from __future__ import annotations

import shutil

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from ..agents import PIPELINE, REQUIRED
from ..agents.base import load_skill
from ..config import get_settings
from ..db import get_db, utcnow
from ..models import Approval, AuditLog, CostEntry, Project, ProviderCredential, User
from ..orchestrator.budget import month_spent
from ..orchestrator.queue import enqueue_run, queue_health
from ..providers import youtube
from ..providers.credentials import ALLOWED_CREDENTIALS, secret_source
from ..providers.registry import PROVIDERS
from ..security import audit, encrypt, get_current_user, require_admin, require_editor

router = APIRouter(prefix="/api", tags=["admin"])


# ---------- Goedkeuringen ----------

def approval_out(a: Approval, db: Session) -> dict:
    p = db.get(Project, a.project_id)
    return {"id": a.id, "project_id": a.project_id, "project_title": p.title if p else None, "run_id": a.run_id,
            "kind": a.kind, "status": a.status, "amount_usd": a.amount_usd, "payload": a.payload, "note": a.note,
            "requested_at": a.requested_at.isoformat(),
            "decided_at": a.decided_at.isoformat() if a.decided_at else None}


@router.get("/approvals")
def list_approvals(status: str | None = "pending", _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Approval)
    if status:
        q = q.filter(Approval.status == status)
    return [approval_out(a, db) for a in q.order_by(Approval.id.desc()).limit(200).all()]


class ApproveIn(BaseModel):
    privacy: str = "private"  # alleen voor publish
    confirm_public: bool = False
    export_only: bool = False
    title: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=5000)
    note: str | None = None


@router.post("/approvals/{approval_id}/approve")
def approve(approval_id: int, body: ApproveIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = db.get(Approval, approval_id)
    if not a:
        raise HTTPException(404, "Goedkeuring niet gevonden")
    if a.status != "pending":
        raise HTTPException(409, "Al beslist")
    project = db.get(Project, a.project_id)
    if a.kind == "cost":
        project.approved_budget_usd = round(max(project.approved_budget_usd, project.spent_usd) + a.amount_usd, 6)
    elif a.kind == "publish":
        if body.privacy not in youtube.PRIVACY:
            raise HTTPException(400, "Ongeldige privacystatus")
        if body.privacy == "public" and not body.confirm_public:
            raise HTTPException(400, "Openbaar publiceren vereist expliciete bevestiging (confirm_public)")
        payload = dict(a.payload)
        payload.update(privacy=body.privacy, export_only=body.export_only)
        if body.title:
            payload["title"] = body.title.replace("<", "").replace(">", "")
        if body.description:
            payload["description"] = body.description
        a.payload = payload
    a.status, a.decided_by, a.decided_at, a.note = "approved", user.id, utcnow(), body.note
    audit(db, user, f"approval_{a.kind}_approved", "approval", a.id, amount=a.amount_usd,
          privacy=(a.payload or {}).get("privacy"))
    db.commit()
    if a.run_id:
        enqueue_run(a.run_id)
    return approval_out(a, db)


class RejectIn(BaseModel):
    note: str | None = None


@router.post("/approvals/{approval_id}/reject")
def reject(approval_id: int, body: RejectIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = db.get(Approval, approval_id)
    if not a:
        raise HTTPException(404, "Goedkeuring niet gevonden")
    if a.status != "pending":
        raise HTTPException(409, "Al beslist")
    a.status, a.decided_by, a.decided_at, a.note = "rejected", user.id, utcnow(), body.note
    audit(db, user, f"approval_{a.kind}_rejected", "approval", a.id)
    project = db.get(Project, a.project_id)
    if a.kind == "cost" and a.run_id:
        from ..models import Run
        run = db.get(Run, a.run_id)
        run.status, run.error, run.finished_at = "cancelled", "Kosten niet goedgekeurd", utcnow()
        project.status = "cancelled"
    db.commit()
    if a.kind == "publish" and a.run_id:
        enqueue_run(a.run_id)  # publicatiestap rondt af als 'niet gepubliceerd'
    return approval_out(a, db)


# ---------- Providers & modellen ----------

@router.get("/providers")
def providers(_: User = Depends(get_current_user)):
    out = [p.info() | {"credentials": {n: secret_source(n) for n in p.credential_names}} for p in PROVIDERS.values()]
    out.append({"name": "youtube", "label": "YouTube Data API v3 / Analytics / OAuth", "kinds": ["youtube"],
                "paid": False, "configured": youtube.data_api_available(), "oauth_configured": youtube.oauth_available(),
                "docs_url": "https://developers.google.com/youtube/v3", "models": [],
                "credentials": {n: secret_source(n) for n in ("youtube_api_key", "google_client_id",
                                                               "google_client_secret")}})
    return out


@router.post("/providers/{name}/check")
def provider_check(name: str, _: User = Depends(require_admin)):
    p = PROVIDERS.get(name)
    if not p:
        raise HTTPException(404, "Onbekende provider")
    if not p.is_configured():
        return {"ok": False, "detail": "Niet geconfigureerd"}
    return p.check()


class CredentialIn(BaseModel):
    name: str
    value: str = Field(min_length=1, max_length=4000)


@router.put("/providers/credentials")
def set_credential(body: CredentialIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    if body.name not in ALLOWED_CREDENTIALS:
        raise HTTPException(400, "Onbekende sleutelnaam")
    row = db.query(ProviderCredential).filter_by(name=body.name).first() or ProviderCredential(name=body.name)
    row.secret_enc, row.updated_by, row.updated_at = encrypt(body.value.strip()), admin.id, utcnow()
    db.add(row)
    audit(db, admin, "credential_set", "credential", None, name=body.name)  # waarde wordt nooit gelogd
    db.commit()
    return {"ok": True, "name": body.name, "source": secret_source(body.name)}


@router.delete("/providers/credentials/{name}")
def delete_credential(name: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    db.query(ProviderCredential).filter_by(name=name).delete()
    audit(db, admin, "credential_deleted", "credential", None, name=name)
    db.commit()
    return {"ok": True}


# ---------- Agents ----------

@router.get("/agents")
def agents(_: User = Depends(get_current_user)):
    return [a.info() | {"order": i, "required": a.key in REQUIRED} for i, a in enumerate(PIPELINE)]


@router.get("/agents/{key}/skill")
def agent_skill(key: str, _: User = Depends(get_current_user)):
    text_ = load_skill(key)
    if not text_:
        raise HTTPException(404, "Geen SKILL.md gevonden")
    return {"key": key, "skill": text_}


# ---------- Kosten ----------

@router.get("/costs/summary")
def costs(_: User = Depends(get_current_user), db: Session = Depends(get_db)):
    by_provider = db.query(CostEntry.provider, func.sum(CostEntry.cost_usd)).group_by(CostEntry.provider).all()
    by_project = (db.query(Project.id, Project.title, Project.spent_usd, Project.approved_budget_usd, Project.budget_usd)
                  .order_by(Project.spent_usd.desc()).limit(20).all())
    return {"month_spent_usd": round(month_spent(db), 4), "monthly_budget_usd": get_settings().monthly_budget_usd,
            "by_provider": [{"provider": p, "cost_usd": round(c or 0, 4)} for p, c in by_provider],
            "by_project": [{"id": i, "title": t, "spent_usd": s, "approved_budget_usd": a, "budget_usd": b}
                           for i, t, s, a, b in by_project]}


# ---------- Systeem ----------

@router.get("/health")
def health():
    return {"ok": True}


@router.get("/system/status")
def system_status(_: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:  # noqa: BLE001
        db_ok = False
    from ..providers.registry import available
    return {"database": db_ok, "queue": queue_health(), "ffmpeg": bool(shutil.which("ffmpeg")),
            "ffprobe": bool(shutil.which("ffprobe")), "espeak": bool(shutil.which("espeak-ng")),
            "capabilities": {k: available(k) for k in ("llm", "image", "tts")},
            "youtube": {"data_api": youtube.data_api_available(), "oauth": youtube.oauth_available()},
            "skills_loaded": sum(1 for a in PIPELINE if load_skill(a.key)), "agents": len(PIPELINE)}


@router.get("/audit")
def audit_log(limit: int = 200, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(min(limit, 1000)).all()
    users = {u.id: u.email for u in db.query(User).all()}
    return [{"id": r.id, "user": users.get(r.user_id), "action": r.action, "entity": r.entity,
             "entity_id": r.entity_id, "data": r.data, "created_at": r.created_at.isoformat()} for r in rows]
