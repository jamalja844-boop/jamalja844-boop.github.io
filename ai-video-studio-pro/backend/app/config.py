"""Application settings, loaded from environment variables (never from source code)."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AVS_", env_file=".env", extra="ignore", env_ignore_empty=True)

    # Core
    environment: str = "development"
    database_url: str = "postgresql+psycopg://avs:avs@localhost:5432/avs"
    # Used to sign JWTs and to derive the key that encrypts API keys at rest. REQUIRED in production.
    secret_key: str = Field(default="", min_length=0)
    access_token_minutes: int = 60 * 12
    # Comma separated in the environment: AVS_CORS_ORIGINS=https://a.example,https://b.example
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173", "http://localhost:8080"]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, v):
        if isinstance(v, str):
            v = v.strip()
            if v.startswith("["):
                import json

                return json.loads(v)
            return [o.strip().rstrip("/") for o in v.split(",") if o.strip()]
        return v

    # Storage
    data_dir: Path = Path("./data")

    # First admin account (only used when the users table is empty)
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None

    # Worker
    worker_poll_seconds: float = 2.0
    worker_stale_seconds: int = 300  # a running job without heartbeat for this long is re-queued

    # Updates
    update_repo: str = "jamalja844-boop/ai-video-studio-pro"
    github_token: str | None = None  # optional, for private release checks

    # Tools
    ffmpeg_bin: str = "ffmpeg"
    ffprobe_bin: str = "ffprobe"

    @property
    def projects_dir(self) -> Path:
        return self.data_dir / "projects"

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.secret_key:
        if s.is_production:
            raise RuntimeError("AVS_SECRET_KEY must be set in production")
        s.secret_key = "dev-insecure-secret-key-change-me-0123456789"
    s.data_dir.mkdir(parents=True, exist_ok=True)
    s.projects_dir.mkdir(parents=True, exist_ok=True)
    s.uploads_dir.mkdir(parents=True, exist_ok=True)
    return s
