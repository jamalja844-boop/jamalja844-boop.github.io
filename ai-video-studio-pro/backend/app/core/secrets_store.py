"""Read/write encrypted secrets. Plaintext never leaves the backend except to the provider it is for."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decrypt_secret, encrypt_secret
from app.models import Secret


def put_secret(db: Session, name: str, value: str, description: str = "") -> Secret:
    s = db.scalar(select(Secret).where(Secret.name == name))
    if s is None:
        s = Secret(name=name, description=description, ciphertext="")
        db.add(s)
    s.ciphertext = encrypt_secret(value)
    s.last4 = value[-4:] if len(value) >= 8 else ""
    if description:
        s.description = description
    db.flush()
    return s


def get_secret_value(db: Session, secret_id: str | None) -> str | None:
    if not secret_id:
        return None
    s = db.get(Secret, secret_id)
    return decrypt_secret(s.ciphertext) if s else None


def get_secret_by_name(db: Session, name: str) -> str | None:
    s = db.scalar(select(Secret).where(Secret.name == name))
    return decrypt_secret(s.ciphertext) if s else None


def resolve_refs(db: Session, mapping: dict[str, str]) -> dict[str, str]:
    """Replace values of the form "secret:<name>" with the decrypted secret."""
    out = {}
    for k, v in (mapping or {}).items():
        if isinstance(v, str) and v.startswith("secret:"):
            val = get_secret_by_name(db, v[len("secret:"):])
            if val is None:
                raise ValueError(f"Secret '{v[7:]}' not found")
            out[k] = val
        else:
            out[k] = str(v)
    return out
