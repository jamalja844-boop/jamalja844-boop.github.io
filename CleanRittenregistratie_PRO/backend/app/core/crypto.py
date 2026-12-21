# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Versleuteling van gevoelige gegevens (wachtwoorden van koppelingen, 2FA-geheimen, documenten en foto's).

De sleutel staat in data/secret.key (alleen leesbaar voor de eigenaar van het proces). Neem dit bestand op
in uw back-up: zonder sleutel zijn versleutelde documenten niet meer te openen.
"""
import hashlib
import os
import secrets
import uuid
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from ..config import settings


def data_dir() -> Path:
    d = Path(settings.data_dir)
    d.mkdir(parents=True, exist_ok=True)
    return d


def _secret_file(name: str, generator) -> bytes:
    p = data_dir() / name
    if not p.exists():
        p.write_bytes(generator())
        try:
            os.chmod(p, 0o600)
        except OSError:
            pass
    return p.read_bytes().strip()


def fernet() -> Fernet:
    return Fernet(_secret_file("secret.key", Fernet.generate_key))


def jwt_secret() -> str:
    return _secret_file("jwt.secret", lambda: secrets.token_urlsafe(48).encode()).decode()


def encrypt_str(value: str | None) -> str | None:
    if value in (None, ""):
        return None
    return fernet().encrypt(value.encode()).decode()


def decrypt_str(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return fernet().decrypt(value.encode()).decode()
    except InvalidToken:
        return None


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def files_dir() -> Path:
    d = data_dir() / "files"
    d.mkdir(parents=True, exist_ok=True)
    return d


def store_bytes(data: bytes) -> str:
    """Versleutelt en bewaart; geeft relatief pad terug."""
    name = f"{uuid.uuid4().hex}.bin"
    (files_dir() / name).write_bytes(fernet().encrypt(data))
    return name


def load_bytes(rel: str) -> bytes:
    p = (files_dir() / rel).resolve()
    if files_dir().resolve() not in p.parents:
        raise ValueError("Ongeldig pad")
    return fernet().decrypt(p.read_bytes())


def delete_bytes(rel: str) -> None:
    p = (files_dir() / rel).resolve()
    if files_dir().resolve() in p.parents:
        p.unlink(missing_ok=True)
