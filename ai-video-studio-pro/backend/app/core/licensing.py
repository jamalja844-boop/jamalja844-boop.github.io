"""Software licenses for commercial distribution: Ed25519-signed license tokens, verifiable offline."""

from __future__ import annotations

import base64
import json
from datetime import UTC, datetime

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from sqlalchemy.orm import Session

from app.core.secrets_store import get_secret_by_name, put_secret

KEY_NAME = "license-signing-key"


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def signing_key(db: Session) -> Ed25519PrivateKey:
    pem = get_secret_by_name(db, KEY_NAME)
    if pem is None:
        key = Ed25519PrivateKey.generate()
        pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                serialization.NoEncryption()).decode()
        put_secret(db, KEY_NAME, pem, "Ed25519 key for signing software licenses")
        db.commit()
    return serialization.load_pem_private_key(pem.encode(), password=None)


def public_key_pem(db: Session) -> str:
    return signing_key(db).public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()


def issue(db: Session, *, license_id: str, customer: str, plan: str, seats: int, expires_at: datetime | None) -> str:
    payload = {"lid": license_id, "cus": customer, "plan": plan, "seats": seats,
               "iat": int(datetime.now(UTC).timestamp()),
               "exp": int(expires_at.timestamp()) if expires_at else None, "prod": "ai-video-studio-pro"}
    body = _b64(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode())
    sig = _b64(signing_key(db).sign(body.encode()))
    return f"AVS1.{body}.{sig}"


def verify(token: str, public_pem: str) -> dict:
    try:
        prefix, body, sig = token.strip().split(".")
    except ValueError as e:
        raise ValueError("Ongeldig licentieformaat") from e
    if prefix != "AVS1":
        raise ValueError("Onbekende licentieversie")
    pub = serialization.load_pem_public_key(public_pem.encode())
    assert isinstance(pub, Ed25519PublicKey)
    try:
        pub.verify(_unb64(sig), body.encode())
    except InvalidSignature as e:
        raise ValueError("Handtekening ongeldig") from e
    payload = json.loads(_unb64(body))
    if payload.get("exp") and payload["exp"] < datetime.now(UTC).timestamp():
        raise ValueError("Licentie verlopen")
    return payload
