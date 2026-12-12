from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import LANGUAGES, ROLES, User
from ..security import (
    COOKIE_NAME,
    audit,
    create_token,
    get_current_user,
    hash_password,
    require_admin,
    validate_password_strength,
    verify_password,
)

router = APIRouter(prefix="/api", tags=["auth"])
_memory_attempts: dict[str, list[float]] = {}


def _rate_limit(key: str) -> None:
    """Max N mislukte pogingen per venster. Redis indien beschikbaar, anders in-memory."""
    s = get_settings()
    try:
        from redis import Redis
        r = Redis.from_url(s.redis_url, socket_connect_timeout=1)
        n = int(r.get(f"login:{key}") or 0)
        if n >= s.login_max_attempts:
            raise HTTPException(429, "Te veel inlogpogingen. Probeer het later opnieuw.")
        return
    except HTTPException:
        raise
    except Exception:
        now = time.time()
        attempts = [t for t in _memory_attempts.get(key, []) if now - t < s.login_window_seconds]
        _memory_attempts[key] = attempts
        if len(attempts) >= s.login_max_attempts:
            raise HTTPException(429, "Te veel inlogpogingen. Probeer het later opnieuw.")


def _register_failure(key: str) -> None:
    s = get_settings()
    try:
        from redis import Redis
        r = Redis.from_url(s.redis_url, socket_connect_timeout=1)
        r.incr(f"login:{key}")
        r.expire(f"login:{key}", s.login_window_seconds)
    except Exception:
        _memory_attempts.setdefault(key, []).append(time.time())


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    language: str
    is_active: bool

    model_config = {"from_attributes": True}


@router.post("/auth/login", response_model=UserOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    key = f"{body.email.lower()}|{request.client.host if request.client else '-'}"
    _rate_limit(key)
    user = db.query(User).filter(User.email == body.email.lower()).first()
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        _register_failure(key)
        audit(db, None, "login_failed", "user", None, email=body.email.lower())
        db.commit()
        raise HTTPException(401, "Onjuist e-mailadres of wachtwoord")
    s = get_settings()
    response.set_cookie(COOKIE_NAME, create_token(user), httponly=True, secure=s.cookie_secure, samesite="strict",
                        max_age=s.jwt_expire_minutes * 60, path="/")
    audit(db, user, "login", "user", user.id)
    db.commit()
    return user


@router.post("/auth/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


class MeUpdate(BaseModel):
    full_name: str | None = None
    language: str | None = None
    current_password: str | None = None
    new_password: str | None = None


@router.patch("/auth/me", response_model=UserOut)
def update_me(body: MeUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.language:
        if body.language not in LANGUAGES:
            raise HTTPException(400, "Ongeldige taal")
        user.language = body.language
    if body.full_name is not None:
        user.full_name = body.full_name[:255]
    if body.new_password:
        if not body.current_password or not verify_password(body.current_password, user.password_hash):
            raise HTTPException(400, "Huidig wachtwoord onjuist")
        validate_password_strength(body.new_password)
        user.password_hash = hash_password(body.new_password)
        audit(db, user, "password_changed", "user", user.id)
    db.commit()
    return user


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = ""
    password: str
    role: str = "editor"
    language: str = "nl"


class UserUpdate(BaseModel):
    role: str | None = None
    is_active: bool | None = None


@router.get("/users", response_model=list[UserOut])
def list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return db.query(User).order_by(User.id).all()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(body: UserCreate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    if body.role not in ROLES or body.language not in LANGUAGES:
        raise HTTPException(400, "Ongeldige rol of taal")
    if db.query(User).filter(User.email == body.email.lower()).first():
        raise HTTPException(409, "E-mailadres bestaat al")
    validate_password_strength(body.password)
    u = User(email=body.email.lower(), full_name=body.full_name, password_hash=hash_password(body.password),
             role=body.role, language=body.language)
    db.add(u)
    db.flush()
    audit(db, admin, "user_created", "user", u.id, role=u.role)
    db.commit()
    return u


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: int, body: UserUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "Gebruiker niet gevonden")
    if u.id == admin.id and (body.role not in (None, "admin") or body.is_active is False):
        raise HTTPException(400, "Je kunt je eigen beheerrechten niet intrekken")
    if body.role:
        if body.role not in ROLES:
            raise HTTPException(400, "Ongeldige rol")
        u.role = body.role
    if body.is_active is not None:
        u.is_active = body.is_active
    audit(db, admin, "user_updated", "user", u.id, role=u.role, is_active=u.is_active)
    db.commit()
    return u
