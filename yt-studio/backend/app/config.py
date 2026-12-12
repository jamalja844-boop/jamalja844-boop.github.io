"""Centrale configuratie. Alle geheimen komen uit omgevingsvariabelen (.env), nooit uit code."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    app_name: str = "AI YouTube Automation Studio"
    database_url: str = "postgresql+psycopg://studio:studio@localhost:5432/studio"
    redis_url: str = "redis://localhost:6379/0"

    # Beveiliging
    jwt_secret: str = Field(default="", description="Minimaal 32 tekens, willekeurig")
    jwt_expire_minutes: int = 60 * 12
    encryption_key: str = Field(default="", description="Fernet-sleutel voor versleutelde opslag")
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    cookie_secure: bool = False
    login_max_attempts: int = 5
    login_window_seconds: int = 900

    # Bootstrap-beheerder (alleen gebruikt als er nog geen gebruikers zijn)
    admin_email: str | None = None
    admin_password: str | None = None

    # Opslag
    media_dir: Path = BASE_DIR / "data" / "media"
    skills_dir: Path = BASE_DIR.parent / "skills"

    # Kosten & betrouwbaarheid
    monthly_budget_usd: float = 50.0
    default_project_budget_usd: float = 5.0
    max_retries: int = 3
    retry_base_delay_seconds: float = 2.0
    run_jobs_inline: bool = False  # True = geen Redis-worker nodig (dev/tests)

    # Officiële provider-sleutels (leeg = provider niet beschikbaar)
    anthropic_api_key: str | None = None
    openai_api_key: str | None = None
    gemini_api_key: str | None = None
    elevenlabs_api_key: str | None = None
    elevenlabs_voice_id: str | None = None
    ollama_base_url: str | None = None  # bv. http://localhost:11434
    youtube_api_key: str | None = None  # YouTube Data API v3 (openbare data)
    google_client_id: str | None = None  # OAuth voor uploaden/analytics
    google_client_secret: str | None = None
    google_redirect_uri: str = "http://localhost:8000/api/youtube/oauth/callback"
    frontend_url: str = "http://localhost:3000"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split(cls, v):
        if isinstance(v, str):
            return [s.strip() for s in v.split(",") if s.strip()]
        return v

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    def validate_secrets(self) -> None:
        if len(self.jwt_secret) < 32:
            raise RuntimeError("JWT_SECRET ontbreekt of is korter dan 32 tekens. Zie .env.example.")
        if not self.encryption_key:
            raise RuntimeError("ENCRYPTION_KEY ontbreekt. Genereer met: python -m app.cli gen-key")


@lru_cache
def get_settings() -> Settings:
    return Settings()
