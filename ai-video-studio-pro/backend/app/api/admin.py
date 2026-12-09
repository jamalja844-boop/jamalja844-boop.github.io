from __future__ import annotations

import platform
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.auth import user_out
from app.api.deps import admin_only
from app.core import licensing, updates
from app.core.audit import audit
from app.core.secrets_store import put_secret
from app.core.security import hash_password, validate_password_strength
from app.core.settings_store import all_settings, get_setting, set_setting
from app.db import get_db
from app.models import AuditLog, Job, JobStatus, License, Project, Role, Secret, User
from app.pipeline import media
from app.pipeline.costs import month_spent
from app.version import __version__

router = APIRouter(prefix="/api/admin", tags=["admin"])


class UserIn(BaseModel):
    email: EmailStr
    full_name: str = ""
    password: str | None = None
    role: Role = Role.editor
    is_active: bool = True
    permissions: list[str] = []


class SecretIn(BaseModel):
    name: str
    value: str
    description: str = ""


class SettingsIn(BaseModel):
    values: dict[str, Any]


class LicenseIn(BaseModel):
    customer: str
    plan: str = "standard"
    seats: int = 1
    expires_at: datetime | None = None


class UpdateIn(BaseModel):
    action: str
    version: str


class VerifyIn(BaseModel):
    key: str


# ---------------------------------------------------------------- users

@router.get("/users")
def users(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [user_out(u) for u in db.scalars(select(User).order_by(User.created_at))]


@router.post("/users", status_code=201)
def create_user(body: UserIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email.lower())):
        raise HTTPException(409, "E-mailadres bestaat al")
    if not body.password:
        raise HTTPException(400, "Wachtwoord vereist")
    validate_password_strength(body.password)
    u = User(email=body.email.lower(), full_name=body.full_name, password_hash=hash_password(body.password),
             role=body.role, is_active=body.is_active, permissions=body.permissions)
    db.add(u)
    audit(db, admin.id, "user.created", email=u.email, role=u.role)
    db.commit()
    return user_out(u)


@router.put("/users/{uid}")
def update_user(uid: str, body: UserIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "Gebruiker niet gevonden")
    if u.id == admin.id and (body.role != Role.admin or not body.is_active):
        raise HTTPException(400, "Je kunt je eigen beheerdersrechten niet intrekken")
    u.email, u.full_name, u.role, u.is_active, u.permissions = (body.email.lower(), body.full_name, body.role,
                                                               body.is_active, body.permissions)
    if body.password:
        validate_password_strength(body.password)
        u.password_hash = hash_password(body.password)
    audit(db, admin.id, "user.updated", email=u.email)
    db.commit()
    return user_out(u)


@router.delete("/users/{uid}")
def delete_user(uid: str, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "Gebruiker niet gevonden")
    if u.id == admin.id:
        raise HTTPException(400, "Je kunt jezelf niet verwijderen")
    db.delete(u)
    audit(db, admin.id, "user.deleted", email=u.email)
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- secrets (API keys)

@router.get("/secrets")
def secrets(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [{"id": s.id, "name": s.name, "description": s.description, "last4": s.last4,
             "updated_at": s.updated_at} for s in db.scalars(select(Secret).order_by(Secret.name))
            if s.name != licensing.KEY_NAME]


@router.post("/secrets", status_code=201)
def save_secret(body: SecretIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    if body.name == licensing.KEY_NAME:
        raise HTTPException(400, "Gereserveerde naam")
    s = put_secret(db, body.name, body.value, body.description)
    audit(db, admin.id, "secret.saved", name=body.name)
    db.commit()
    return {"id": s.id, "name": s.name, "last4": s.last4}


@router.delete("/secrets/{sid}")
def delete_secret(sid: str, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    s = db.get(Secret, sid)
    if not s or s.name == licensing.KEY_NAME:
        raise HTTPException(404, "Sleutel niet gevonden")
    db.delete(s)
    audit(db, admin.id, "secret.deleted", name=s.name)
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- settings / budget

@router.get("/settings")
def get_settings_(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    return {"values": all_settings(db), "month_spent": month_spent(db)}


@router.put("/settings")
def put_settings(body: SettingsIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    for k, v in body.values.items():
        if k.startswith("budget.") and k != "budget.require_approval" and (not isinstance(v, int | float) or v < 0):
            raise HTTPException(400, f"{k} moet een positief getal zijn")
        set_setting(db, k, v)
    audit(db, admin.id, "settings.updated", keys=list(body.values))
    db.commit()
    return {"values": all_settings(db)}


# ---------------------------------------------------------------- system / updates

@router.get("/system")
def system(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    counts = {s.value: db.scalar(select(func.count()).select_from(Job).where(Job.status == s)) for s in JobStatus}
    return {"version": __version__, "python": platform.python_version(), "platform": platform.platform(),
            "tools": media.tool_versions(), "jobs": counts,
            "projects": db.scalar(select(func.count()).select_from(Project)),
            "users": db.scalar(select(func.count()).select_from(User)), "time": datetime.now(UTC)}


@router.get("/updates")
async def update_status(_: User = Depends(admin_only)):
    st = updates.status()
    try:
        st["releases"] = await updates.latest_releases()
    except Exception as e:  # noqa: BLE001
        st["releases"], st["releases_error"] = [], str(e)
    return st


@router.post("/updates")
def request_update(body: UpdateIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    req = updates.request(body.action, body.version, admin.email)
    audit(db, admin.id, f"update.{body.action}", version=body.version)
    db.commit()
    return req


# ---------------------------------------------------------------- licenses

def _require_commercial(db: Session) -> None:
    if not get_setting(db, "license.commercial_enabled"):
        raise HTTPException(403, "Commerciële distributie is niet geactiveerd (Admin > Instellingen)")


@router.get("/licenses")
def licenses(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    return {"enabled": bool(get_setting(db, "license.commercial_enabled")),
            "public_key": licensing.public_key_pem(db) if get_setting(db, "license.commercial_enabled") else None,
            "items": [{k: getattr(lic, k) for k in ("id", "customer", "plan", "seats", "expires_at", "key", "revoked",
                                                    "created_at")} for lic in db.scalars(select(License).order_by(License.created_at.desc()))]}


@router.post("/licenses", status_code=201)
def create_license(body: LicenseIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    _require_commercial(db)
    lic = License(customer=body.customer, plan=body.plan, seats=body.seats, expires_at=body.expires_at, key="")
    db.add(lic)
    db.flush()
    lic.key = licensing.issue(db, license_id=lic.id, customer=lic.customer, plan=lic.plan, seats=lic.seats,
                              expires_at=lic.expires_at)
    audit(db, admin.id, "license.issued", customer=lic.customer)
    db.commit()
    return {"id": lic.id, "key": lic.key}


@router.post("/licenses/{lid}/revoke")
def revoke_license(lid: str, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    lic = db.get(License, lid)
    if not lic:
        raise HTTPException(404, "Licentie niet gevonden")
    lic.revoked = True
    audit(db, admin.id, "license.revoked", customer=lic.customer)
    db.commit()
    return {"ok": True}


@router.post("/licenses/verify")
def verify_license(body: VerifyIn, _: User = Depends(admin_only), db: Session = Depends(get_db)):
    _require_commercial(db)
    payload = licensing.verify(body.key, licensing.public_key_pem(db))
    lic = db.get(License, payload["lid"])
    return {"valid": not (lic and lic.revoked), "revoked": bool(lic and lic.revoked), "payload": payload}


# ---------------------------------------------------------------- audit

@router.get("/audit")
def audit_log(limit: int = 200, _: User = Depends(admin_only), db: Session = Depends(get_db)):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(min(limit, 1000)))
    return [{"ts": r.ts, "user_id": r.user_id, "action": r.action, "detail": r.detail} for r in rows]
