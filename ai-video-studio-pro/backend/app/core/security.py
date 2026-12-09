"""Password hashing, JWT access tokens, personal API tokens and at-rest encryption of secrets."""

from __future__ import annotations

import base64
import hashlib
import secrets
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.config import get_settings

_ph = PasswordHasher()
JWT_ALG = "HS256"
TOKEN_PREFIX = "avs_"


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def validate_password_strength(password: str) -> None:
    if len(password) < 10:
        raise ValueError("Password must be at least 10 characters")
    if password.lower() == password or password.upper() == password or not any(c.isdigit() for c in password):
        raise ValueError("Password must contain upper- and lowercase letters and a digit")


def create_access_token(user_id: str, role: str) -> str:
    s = get_settings()
    now = datetime.now(UTC)
    payload = {"sub": user_id, "role": role, "iat": now, "exp": now + timedelta(minutes=s.access_token_minutes),
               "typ": "access"}
    return jwt.encode(payload, s.secret_key, algorithm=JWT_ALG)


def decode_access_token(token: str) -> dict:
    return jwt.decode(token, get_settings().secret_key, algorithms=[JWT_ALG])


def new_api_token() -> tuple[str, str, str]:
    """Return (plaintext token, sha256 hash, display prefix). Plaintext is shown once."""
    raw = TOKEN_PREFIX + secrets.token_urlsafe(32)
    return raw, hash_api_token(raw), raw[:10]


def hash_api_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _fernet() -> Fernet:
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"avs-secrets-v1", info=b"fernet").derive(
        get_settings().secret_key.encode()
    )
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken as e:  # secret key rotated or data corrupted
        raise ValueError("Cannot decrypt secret: AVS_SECRET_KEY changed?") from e


def sign_path(path: str, ttl_seconds: int = 6 * 3600) -> str:
    """Signed, expiring query string for media files (so <video src> works without auth headers)."""
    import hmac
    import time

    exp = int(time.time()) + ttl_seconds
    sig = hmac.new(get_settings().secret_key.encode(), f"{path}|{exp}".encode(), hashlib.sha256).hexdigest()[:32]
    return f"exp={exp}&sig={sig}"


def verify_path_signature(path: str, exp: int, sig: str) -> bool:
    import hmac
    import time

    if exp < time.time():
        return False
    good = hmac.new(get_settings().secret_key.encode(), f"{path}|{exp}".encode(), hashlib.sha256).hexdigest()[:32]
    return hmac.compare_digest(good, sig)
