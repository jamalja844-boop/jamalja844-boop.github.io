# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Inloggen, sessies, tweestapsverificatie (TOTP), pincode/biometrie via vertrouwd apparaat, rollen en API-sleutels."""
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
import pyotp
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from ..config import APP, PERMS, settings
from .crypto import decrypt_str, jwt_secret, token_hash
from .db import get_db, now
from .models import ApiKey, User, UserSession

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)
MAX_FAILED = 5
LOCK_MINUTES = 15


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except ValueError:
        return False


def password_problems(pw: str) -> list[str]:
    out = []
    if len(pw) < 10:
        out.append("minimaal 10 tekens")
    if not any(c.isdigit() for c in pw):
        out.append("minimaal één cijfer")
    if not any(c.isalpha() for c in pw):
        out.append("minimaal één letter")
    return out


def aware(dt: datetime | None) -> datetime | None:
    if dt is not None and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def client_ip(request: Request | None) -> str:
    if not request:
        return ""
    fwd = request.headers.get("x-forwarded-for")
    return (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]


def session_minutes(user: User, trusted: bool) -> int:
    """Normaal jwt_minutes. Een app kan voor rollen met alleen eigen gegevens (APP['lange_sessie_rollen']) op een
    vertrouwd toestel een lange sessie toestaan, zodat dagelijks opnieuw inloggen niet nodig is. Intrekken kan altijd."""
    if trusted and user.role in APP.get("lange_sessie_rollen", ()):
        return settings.device_token_days * 24 * 60
    return settings.jwt_minutes


def create_session(db: Session, user: User, request: Request | None, method: str, trusted: bool = False) -> str:
    sid = uuid.uuid4().hex
    exp = now() + timedelta(minutes=session_minutes(user, trusted))
    db.add(UserSession(id=sid, user_id=user.id, expires_at=exp, ip=client_ip(request), method=method,
                       user_agent=(request.headers.get("user-agent", "") if request else "")[:300]))
    user.last_login = now()
    user.failed_logins = 0
    db.commit()
    return jwt.encode({"sub": str(user.id), "sid": sid, "app": APP["key"], "exp": exp}, jwt_secret(), algorithm="HS256")


def decode_token(token: str) -> dict:
    return jwt.decode(token, jwt_secret(), algorithms=["HS256"])


def user_from_token(db: Session, token: str | None) -> User:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Niet ingelogd")
    try:
        data = decode_token(token)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessie verlopen, log opnieuw in")
    if data.get("app") != APP["key"]:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token hoort bij een andere applicatie")
    sess = db.get(UserSession, data.get("sid"))
    if not sess or sess.revoked or aware(sess.expires_at) < now():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessie beëindigd, log opnieuw in")
    user = db.get(User, int(data["sub"]))
    if not user or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Gebruiker niet actief")
    if now() - aware(sess.last_seen) > timedelta(minutes=1):
        sess.last_seen = now()
        db.commit()
    user._sid = sess.id  # type: ignore[attr-defined]
    return user


def current_user(token: str | None = Depends(oauth2), db: Session = Depends(get_db)) -> User:
    return user_from_token(db, token)


def perms_of(role: str) -> set[str]:
    if role == "eigenaar":
        return {"*"}
    return set(PERMS.get(role, set()))


def has_perm(user: User, perm: str) -> bool:
    p = perms_of(user.role)
    return "*" in p or perm in p or (perm.endswith(":lezen") and perm.split(":")[0] in p)


def require(perm: str):
    def dep(user: User = Depends(current_user)) -> User:
        if not has_perm(user, perm):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Geen toegang (vereist recht: {perm})")
        return user
    return dep


def require_any(*perms_: str):
    def dep(user: User = Depends(current_user)) -> User:
        if not any(has_perm(user, p) for p in perms_):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Geen toegang")
        return user
    return dep


# ------------------------------------------------------------------ tweestapsverificatie
def new_totp_secret() -> str:
    return pyotp.random_base32()


def totp_uri(user: User, secret: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name=APP["name"])


def verify_totp(user: User, code: str | None) -> bool:
    secret = decrypt_str(user.totp_secret)
    if not secret or not code:
        return False
    return pyotp.TOTP(secret).verify(code.replace(" ", ""), valid_window=1)


# ------------------------------------------------------------------ API-sleutels (koppelingen tussen apps)
def new_api_key() -> str:
    return f"csk_{APP['key']}_" + secrets.token_urlsafe(32)


def api_key_user(db: Session, raw: str, scope: str) -> ApiKey:
    k = db.query(ApiKey).filter_by(key_hash=token_hash(raw)).first()
    if not k or k.revoked:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "API-sleutel ongeldig of ingetrokken")
    if scope not in (k.scopes or []) and "*" not in (k.scopes or []):
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"API-sleutel heeft geen recht '{scope}'")
    k.last_used = now()
    db.commit()
    return k


def require_api(scope: str):
    def dep(x_api_key: str | None = Header(None), db: Session = Depends(get_db)) -> ApiKey:
        if not x_api_key:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "X-API-Key ontbreekt")
        return api_key_user(db, x_api_key, scope)
    return dep
