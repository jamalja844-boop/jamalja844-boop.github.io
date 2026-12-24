"""Authenticatie, tweestapsverificatie, rollen en versleutelde opslag van API-sleutels."""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from datetime import datetime, timedelta, timezone

import bcrypt
from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException, status
from fastapi.requests import HTTPConnection
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .core import get_setting
from .models import Secret, User

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)

ROLE_SCOPES = {
    "directeur": {"*"},
    "planner": {"planning", "klanten", "personeel:basis", "kwaliteit", "taken"},
    "hr": {"hr", "personeel:basis", "planning", "taken"},
    "administratie": {"financieel", "administratie", "klanten", "taken", "personeel:basis"},
    "kantoor": {"klanten", "service", "taken"},
    "boekhouder": set(),  # extern: alleen het boekhoudersportaal, per onderdeel vrijgegeven
    "medewerker": set(),  # alleen het eigen medewerkersportaal
}
# Deze rollen kunnen uitsluitend deze paden aanroepen; al het andere is standaard dicht.
ROLE_PATHS = {"boekhouder": ("/api/auth/", "/api/accountant/"), "medewerker": ("/api/auth/", "/api/mijn/")}


def _secret_file(name: str) -> str:
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    p = settings.data_dir / name
    if not p.exists():
        p.write_text(Fernet.generate_key().decode() if name == "secret.key" else secrets.token_urlsafe(48))
        try:
            p.chmod(0o600)
        except OSError:
            pass
    return p.read_text().strip()


def jwt_secret() -> str:
    return settings.jwt_secret or _secret_file("jwt.secret")


def fernet() -> Fernet:
    return Fernet(_secret_file("secret.key").encode())


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except ValueError:
        return False


def create_token(user: User, mfa: bool = False) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    return jwt.encode({"sub": str(user.id), "role": user.role, "mfa": mfa, "exp": exp}, jwt_secret(), algorithm="HS256")


# ------------------------------------------------------------ tweestapsverificatie (TOTP, RFC 6238)

def totp_code(secret: str, step: int) -> str:
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    pos = digest[-1] & 15
    return f"{(struct.unpack('>I', digest[pos:pos + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def encrypt(value: str) -> str:
    return fernet().encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    return fernet().decrypt(value.encode()).decode()


def check_otp(db: Session, user: User, code: str) -> bool:
    """Controleert een app-code (elke code werkt één keer) of een herstelcode (idem)."""
    code = code.replace(" ", "").replace("-", "").strip().lower()
    if not user.totp_secret or not code:
        return False
    if code.isdigit() and len(code) == 6:
        secret, now_step = decrypt(user.totp_secret), int(time.time()) // 30
        for step in (now_step - 1, now_step, now_step + 1):
            if step > (user.totp_last_step or 0) and hmac.compare_digest(totp_code(secret, step), code):
                user.totp_last_step = step
                db.commit()
                return True
        return False
    h = hashlib.sha256(code.encode()).hexdigest()
    if h in (user.recovery_codes or []):
        user.recovery_codes = [c for c in user.recovery_codes if c != h]
        db.commit()
        return True
    return False


def new_recovery_codes(user: User) -> list[str]:
    codes = [secrets.token_hex(5) for _ in range(8)]
    user.recovery_codes = [hashlib.sha256(c.encode()).hexdigest() for c in codes]
    return [f"{c[:5]}-{c[5:]}" for c in codes]


def mfa_required(db: Session, user: User) -> bool:
    return user.role == "boekhouder" or user.role in get_setting(db, "beveiliging").get("tweestaps_rollen", [])


def current_user(conn: HTTPConnection, token: str | None = Depends(oauth2), db: Session = Depends(get_db)) -> User:
    return user_from_token(db, token, conn.url.path)


def user_from_token(db: Session, token: str | None, path: str) -> User:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Niet ingelogd")
    try:
        data = jwt.decode(token, jwt_secret(), algorithms=["HS256"])
    except JWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessie verlopen, log opnieuw in")
    user = db.get(User, int(data["sub"]))
    if not user or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Gebruiker niet actief")
    if user.totp_enabled and not data.get("mfa"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Log opnieuw in met uw beveiligingscode")
    if not user.totp_enabled and not path.startswith("/api/auth/") and mfa_required(db, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Stel eerst tweestapsverificatie in")
    if user.must_change_password and not path.startswith("/api/auth/"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Kies eerst een eigen wachtwoord")
    if user.role in ROLE_PATHS and not path.startswith(ROLE_PATHS[user.role]):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Geen toegang")
    return user


def has_scope(user: User, scope: str) -> bool:
    scopes = ROLE_SCOPES.get(user.role, set())
    return "*" in scopes or scope in scopes


def require(scope: str):
    def dep(user: User = Depends(current_user)) -> User:
        if not has_scope(user, scope):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Geen toegang (vereist: {scope})")
        return user
    return dep


def require_director(user: User = Depends(current_user)) -> User:
    if user.role != "directeur":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Alleen de directeur mag dit goedkeuren")
    return user


def require_director_mfa(user: User = Depends(require_director)) -> User:
    """Voor onderdelen waarmee programma's op de server draaien: altijd tweestapsverificatie."""
    if not user.totp_enabled:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Stel eerst tweestapsverificatie in bij Instellingen > Beveiliging")
    return user


# ------------------------------------------------------------ versleutelde sleutels

def set_secret(db: Session, name: str, value: str) -> None:
    enc = encrypt(value)
    row = db.get(Secret, name)
    if row:
        row.encrypted_value = enc
    else:
        db.add(Secret(name=name, encrypted_value=enc))
    db.commit()


def get_secret(db: Session, name: str) -> str | None:
    row = db.get(Secret, name)
    if not row:
        return None
    try:
        return decrypt(row.encrypted_value)
    except Exception:
        return None


def delete_secret(db: Session, name: str) -> None:
    row = db.get(Secret, name)
    if row:
        db.delete(row)
        db.commit()


def mask(value: str | None) -> str | None:
    if not value:
        return None
    return value[:3] + "…" + value[-3:] if len(value) > 10 else "•••"
