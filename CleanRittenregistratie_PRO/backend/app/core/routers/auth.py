# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Inloggen (wachtwoord + 2FA), snel inloggen met pincode/biometrie op een vertrouwd apparaat, sessiebeheer."""
import io
import secrets
from datetime import timedelta

import qrcode
import qrcode.image.svg
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ...config import APP, settings
from ..audit import get_setting, log
from ..crypto import encrypt_str, token_hash
from ..db import get_db, now
from ..models import DeviceToken, User, UserSession
from ..security import (LOCK_MINUTES, MAX_FAILED, aware, client_ip, create_session, current_user, hash_password,
                        new_totp_secret, password_problems, perms_of, totp_uri, verify_password, verify_totp)

router = APIRouter(prefix="/api/auth", tags=["auth"])
MAX_PIN_FAILURES = 5


class LoginIn(BaseModel):
    email: str
    password: str
    totp: str | None = None
    trust_device: bool = False
    device_name: str = ""


def _user_payload(db: Session, user: User) -> dict:
    sec = get_setting(db, "beveiliging", {"verplicht_2fa_rollen": ["eigenaar", "administrator"]})
    return {**user.public(), "perms": sorted(perms_of(user.role)),
            "moet_2fa_instellen": user.role in sec.get("verplicht_2fa_rollen", []) and not user.totp_enabled}


def _issue_device(db: Session, user: User, name: str) -> str:
    raw = "dev_" + secrets.token_urlsafe(32)
    db.add(DeviceToken(user_id=user.id, token_hash=token_hash(raw), name=name[:200] or "Apparaat",
                       expires_at=now() + timedelta(days=settings.device_token_days)))
    db.commit()
    return raw


@router.post("/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email.strip().lower()).first()
    ip = client_ip(request)
    if user and user.locked_until and aware(user.locked_until) > now():
        raise HTTPException(423, f"Account tijdelijk geblokkeerd na {MAX_FAILED} mislukte pogingen. Probeer het later opnieuw.")
    if not user or not user.active or not verify_password(body.password, user.password_hash):
        if user:
            user.failed_logins += 1
            if user.failed_logins >= MAX_FAILED:
                user.locked_until = now() + timedelta(minutes=LOCK_MINUTES)
                user.failed_logins = 0
            log(db, body.email, "inloggen_mislukt", "user", user.id, ip=ip, level="waarschuwing")
        raise HTTPException(401, "Onjuist e-mailadres of wachtwoord")
    if user.totp_enabled:
        if not body.totp:
            return {"needs_2fa": True}
        if not verify_totp(user, body.totp):
            user.failed_logins += 1
            db.commit()
            raise HTTPException(401, "Onjuiste verificatiecode")
    token = create_session(db, user, request, "wachtwoord", trusted=body.trust_device)
    out = {"token": token, "user": _user_payload(db, user)}
    if body.trust_device:
        out["device_token"] = _issue_device(db, user, body.device_name)
    log(db, user.email, "ingelogd", "user", user.id, ip=ip)
    return out


class PinIn(BaseModel):
    device_token: str
    pin: str | None = None
    method: str = "pin"  # pin | biometrie


@router.post("/quick")
def quick_login(body: PinIn, request: Request, db: Session = Depends(get_db)):
    """Snel inloggen. Bij 'biometrie' geeft het toestel het apparaattoken pas vrij na een geslaagde
    vingerafdruk/gezichtsherkenning (dat gebeurt op het toestel zelf, niet op de server)."""
    dev = db.query(DeviceToken).filter_by(token_hash=token_hash(body.device_token)).first()
    if not dev or dev.revoked or aware(dev.expires_at) < now():
        raise HTTPException(401, "Apparaat niet (meer) vertrouwd. Log in met e-mail en wachtwoord.")
    user = db.get(User, dev.user_id)
    if not user or not user.active:
        raise HTTPException(401, "Gebruiker niet actief")
    if body.method == "pin":
        if not user.pin_hash:
            raise HTTPException(400, "Nog geen pincode ingesteld")
        if not body.pin or not verify_password(body.pin, user.pin_hash):
            dev.pin_failures += 1
            if dev.pin_failures >= MAX_PIN_FAILURES:
                dev.revoked = True
                db.commit()
                log(db, user.email, "apparaat_ingetrokken_pin", "device", dev.id, ip=client_ip(request), level="waarschuwing")
                raise HTTPException(401, "Te vaak een onjuiste pincode. Log opnieuw in met wachtwoord.")
            db.commit()
            raise HTTPException(401, f"Onjuiste pincode ({MAX_PIN_FAILURES - dev.pin_failures} pogingen over)")
    elif body.method != "biometrie":
        raise HTTPException(400, "Onbekende methode")
    dev.pin_failures = 0
    dev.last_used = now()
    token = create_session(db, user, request, body.method, trusted=True)
    return {"token": token, "user": _user_payload(db, user)}


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _user_payload(db, user)


class PinSet(BaseModel):
    pin: str = Field(pattern=r"^\d{4,6}$")
    password: str


@router.post("/pin")
def set_pin(body: PinSet, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Wachtwoord onjuist")
    if len(set(body.pin)) == 1 or body.pin in "0123456789" or body.pin in "9876543210":
        raise HTTPException(400, "Kies een minder voorspelbare pincode")
    user.pin_hash = hash_password(body.pin)
    db.commit()
    log(db, user.email, "pincode_ingesteld", "user", user.id)
    return {"ok": True}


class PwChange(BaseModel):
    old_password: str
    new_password: str


@router.post("/password")
def change_password(body: PwChange, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.old_password, user.password_hash):
        raise HTTPException(401, "Huidig wachtwoord onjuist")
    probs = password_problems(body.new_password)
    if probs:
        raise HTTPException(400, "Wachtwoord te zwak: " + ", ".join(probs))
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    # alle andere sessies beëindigen
    for s in db.query(UserSession).filter(UserSession.user_id == user.id, UserSession.id != getattr(user, "_sid", "")):
        s.revoked = True
    db.commit()
    log(db, user.email, "wachtwoord_gewijzigd", "user", user.id)
    return {"ok": True}


class LangIn(BaseModel):
    language: str


@router.put("/language")
def set_language(body: LangIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    from ..config import LANGUAGES
    if body.language not in LANGUAGES:
        raise HTTPException(400, "Onbekende taal")
    user.language = body.language
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ 2FA
@router.post("/2fa/setup")
def twofa_setup(user: User = Depends(current_user), db: Session = Depends(get_db)):
    secret = new_totp_secret()
    user.totp_secret = encrypt_str(secret)
    user.totp_enabled = False
    db.commit()
    uri = totp_uri(user, secret)
    img = qrcode.make(uri, image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    return {"secret": secret, "uri": uri, "qr_svg": buf.getvalue().decode()}


class CodeIn(BaseModel):
    code: str
    password: str | None = None


@router.post("/2fa/enable")
def twofa_enable(body: CodeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_totp(user, body.code):
        raise HTTPException(400, "Code klopt niet. Controleer de tijd op uw telefoon.")
    user.totp_enabled = True
    db.commit()
    log(db, user.email, "2fa_aan", "user", user.id)
    return {"ok": True}


@router.post("/2fa/disable")
def twofa_disable(body: CodeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not body.password or not verify_password(body.password, user.password_hash) or not verify_totp(user, body.code):
        raise HTTPException(401, "Wachtwoord of code onjuist")
    sec = get_setting(db, "beveiliging", {"verplicht_2fa_rollen": ["eigenaar", "administrator"]})
    if user.role in sec.get("verplicht_2fa_rollen", []):
        raise HTTPException(400, "Voor uw rol is tweestapsverificatie verplicht")
    user.totp_enabled = False
    user.totp_secret = None
    db.commit()
    log(db, user.email, "2fa_uit", "user", user.id, level="waarschuwing")
    return {"ok": True}


# ------------------------------------------------------------------ sessies en apparaten
@router.get("/sessions")
def sessions(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.query(UserSession).filter(UserSession.user_id == user.id, UserSession.revoked.is_(False),
                                        UserSession.expires_at > now()).order_by(UserSession.last_seen.desc()).all()
    devs = db.query(DeviceToken).filter_by(user_id=user.id, revoked=False).all()
    return {"sessies": [{**s.to_dict(), "huidig": s.id == getattr(user, "_sid", None)} for s in rows],
            "apparaten": [d.to_dict(exclude=("token_hash",)) for d in devs]}


@router.delete("/sessions/{sid}")
def end_session(sid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.get(UserSession, sid)
    if not s or s.user_id != user.id:
        raise HTTPException(404, "Sessie niet gevonden")
    s.revoked = True
    db.commit()
    return {"ok": True}


@router.delete("/devices/{did}")
def revoke_device(did: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    d = db.get(DeviceToken, did)
    if not d or d.user_id != user.id:
        raise HTTPException(404, "Apparaat niet gevonden")
    d.revoked = True
    db.commit()
    return {"ok": True}


@router.post("/logout")
def logout(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.get(UserSession, getattr(user, "_sid", ""))
    if s:
        s.revoked = True
        db.commit()
    return {"ok": True}


@router.get("/info")
def info():
    from ..config import LANGUAGES
    return {"app": APP, "talen": LANGUAGES}
