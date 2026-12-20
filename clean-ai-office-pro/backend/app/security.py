"""Authenticatie, rollen en versleutelde opslag van API-sleutels."""
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import Secret, User

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)

ROLE_SCOPES = {
    "directeur": {"*"},
    "planner": {"planning", "klanten", "personeel:basis", "kwaliteit", "taken"},
    "hr": {"hr", "personeel:basis", "planning", "taken"},
    "administratie": {"financieel", "administratie", "klanten", "taken", "personeel:basis"},
    "kantoor": {"klanten", "service", "taken"},
}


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


def create_token(user: User) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    return jwt.encode({"sub": str(user.id), "role": user.role, "exp": exp}, jwt_secret(), algorithm="HS256")


def current_user(token: str | None = Depends(oauth2), db: Session = Depends(get_db)) -> User:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Niet ingelogd")
    try:
        data = jwt.decode(token, jwt_secret(), algorithms=["HS256"])
    except JWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessie verlopen, log opnieuw in")
    user = db.get(User, int(data["sub"]))
    if not user or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Gebruiker niet actief")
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


# ------------------------------------------------------------ versleutelde sleutels

def set_secret(db: Session, name: str, value: str) -> None:
    enc = fernet().encrypt(value.encode()).decode()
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
        return fernet().decrypt(row.encrypted_value.encode()).decode()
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
