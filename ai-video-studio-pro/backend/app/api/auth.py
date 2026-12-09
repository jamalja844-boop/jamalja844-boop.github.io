from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.audit import audit
from app.core.security import (
    create_access_token,
    hash_password,
    new_api_token,
    validate_password_strength,
    verify_password,
)
from app.db import get_db
from app.models import ApiToken, Role, User

router = APIRouter(prefix="/api/auth", tags=["auth"])
MAX_FAILED = 5
LOCK_MINUTES = 15


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class SetupIn(LoginIn):
    full_name: str = ""


class PasswordIn(BaseModel):
    current_password: str
    new_password: str


class TokenIn(BaseModel):
    name: str
    expires_days: int | None = 365


def user_out(u: User) -> dict:
    return {"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role, "is_active": u.is_active,
            "permissions": u.permissions, "created_at": u.created_at}


@router.get("/status")
def setup_status(db: Session = Depends(get_db)):
    return {"needs_setup": not db.scalar(select(func.count()).select_from(User))}


@router.post("/setup")
def setup(body: SetupIn, db: Session = Depends(get_db)):
    """Create the first admin account. Only possible while there are no users."""
    if db.scalar(select(func.count()).select_from(User)):
        raise HTTPException(409, "Setup is al uitgevoerd")
    validate_password_strength(body.password)
    u = User(email=body.email.lower(), full_name=body.full_name, password_hash=hash_password(body.password),
             role=Role.admin)
    db.add(u)
    db.commit()
    audit(db, u.id, "setup.admin_created")
    db.commit()
    return {"access_token": create_access_token(u.id, u.role), "user": user_out(u)}


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    u = db.scalar(select(User).where(User.email == body.email.lower()))
    now = datetime.now(UTC)
    if u and u.locked_until and u.locked_until > now:
        raise HTTPException(429, "Account tijdelijk geblokkeerd na te veel mislukte pogingen")
    if not u or not verify_password(body.password, u.password_hash) or not u.is_active:
        if u:
            u.failed_logins += 1
            if u.failed_logins >= MAX_FAILED:
                u.locked_until = now + timedelta(minutes=LOCK_MINUTES)
                u.failed_logins = 0
            db.commit()
        raise HTTPException(401, "E-mail of wachtwoord onjuist")
    u.failed_logins, u.locked_until = 0, None
    audit(db, u.id, "auth.login")
    db.commit()
    return {"access_token": create_access_token(u.id, u.role), "user": user_out(u)}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


@router.post("/password")
def change_password(body: PasswordIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Huidig wachtwoord onjuist")
    validate_password_strength(body.new_password)
    user.password_hash = hash_password(body.new_password)
    audit(db, user.id, "auth.password_changed")
    db.commit()
    return {"ok": True}


@router.get("/tokens")
def list_tokens(user: User = Depends(current_user), db: Session = Depends(get_db)):
    toks = db.scalars(select(ApiToken).where(ApiToken.user_id == user.id).order_by(ApiToken.created_at.desc()))
    return [{"id": t.id, "name": t.name, "prefix": t.prefix, "created_at": t.created_at, "last_used_at": t.last_used_at,
             "expires_at": t.expires_at, "revoked": t.revoked} for t in toks]


@router.post("/tokens")
def create_token(body: TokenIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    raw, hashed, prefix = new_api_token()
    exp = datetime.now(UTC) + timedelta(days=body.expires_days) if body.expires_days else None
    t = ApiToken(user_id=user.id, name=body.name, token_hash=hashed, prefix=prefix, expires_at=exp)
    db.add(t)
    audit(db, user.id, "token.created", name=body.name)
    db.commit()
    return {"id": t.id, "token": raw, "note": "Bewaar dit token nu; het wordt niet opnieuw getoond."}


@router.delete("/tokens/{token_id}")
def revoke_token(token_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    t = db.get(ApiToken, token_id)
    if not t or t.user_id != user.id:
        raise HTTPException(404, "Token niet gevonden")
    t.revoked = True
    db.commit()
    return {"ok": True}
