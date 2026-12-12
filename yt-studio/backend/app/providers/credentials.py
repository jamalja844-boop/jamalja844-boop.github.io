"""Zoekt API-sleutels op: eerst omgevingsvariabelen (.env), daarna versleuteld in de database."""
from __future__ import annotations

from ..config import get_settings
from ..db import SessionLocal
from ..models import ProviderCredential
from ..security import decrypt

ALLOWED_CREDENTIALS = (
    "anthropic_api_key", "openai_api_key", "gemini_api_key", "elevenlabs_api_key", "elevenlabs_voice_id",
    "ollama_base_url", "youtube_api_key", "google_client_id", "google_client_secret",
)


def get_secret(name: str) -> str | None:
    if name not in ALLOWED_CREDENTIALS:
        raise KeyError(name)
    value = getattr(get_settings(), name, None)
    if value:
        return value
    try:
        with SessionLocal() as db:
            row = db.query(ProviderCredential).filter_by(name=name).first()
            return decrypt(row.secret_enc) if row else None
    except Exception:  # DB (nog) niet beschikbaar -> behandel als niet geconfigureerd
        return None


def secret_source(name: str) -> str | None:
    if getattr(get_settings(), name, None):
        return "env"
    try:
        with SessionLocal() as db:
            return "dashboard" if db.query(ProviderCredential).filter_by(name=name).first() else None
    except Exception:
        return None
