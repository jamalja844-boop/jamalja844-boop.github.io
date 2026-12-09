"""Database models (PostgreSQL)."""

from __future__ import annotations

import enum
import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def now() -> datetime:
    return datetime.now(UTC)


def uid() -> str:
    return uuid.uuid4().hex


class Role(enum.StrEnum):
    admin = "admin"
    editor = "editor"
    viewer = "viewer"


class JobStatus(enum.StrEnum):
    queued = "queued"
    running = "running"
    succeeded = "succeeded"
    failed = "failed"
    cancelled = "cancelled"
    awaiting_approval = "awaiting_approval"


class Timestamped:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class User(Base, Timestamped):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(255), default="")
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(Enum(Role, name="role"), default=Role.editor)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    permissions: Mapped[list] = mapped_column(JSON, default=list)  # extra fine-grained permissions
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ApiToken(Base, Timestamped):
    """Personal access tokens (e.g. for MCP clients such as Claude Code or Codex)."""

    __tablename__ = "api_tokens"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    prefix: Mapped[str] = mapped_column(String(16))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class Secret(Base, Timestamped):
    """API keys and credentials, encrypted at rest (Fernet, key derived from AVS_SECRET_KEY)."""

    __tablename__ = "secrets"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    description: Mapped[str] = mapped_column(String(500), default="")
    ciphertext: Mapped[str] = mapped_column(Text)
    last4: Mapped[str] = mapped_column(String(8), default="")


class Setting(Base, Timestamped):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    value: Mapped[dict | list | str | int | float | bool | None] = mapped_column(JSON, nullable=True)


class Provider(Base, Timestamped):
    """A configured AI provider instance (Ollama, ComfyUI, OpenAI-compatible, Replicate, ...)."""

    __tablename__ = "providers"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    kind: Mapped[str] = mapped_column(String(60))  # registry key, see app/providers/registry.py
    base_url: Mapped[str] = mapped_column(String(500), default="")
    secret_id: Mapped[str | None] = mapped_column(ForeignKey("secrets.id", ondelete="SET NULL"), nullable=True)
    gpu_target_id: Mapped[str | None] = mapped_column(
        ForeignKey("gpu_targets.id", ondelete="SET NULL"), nullable=True
    )
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    is_paid: Mapped[bool] = mapped_column(Boolean, default=False)
    last_check: Mapped[dict] = mapped_column(JSON, default=dict)

    models: Mapped[list[AIModel]] = relationship(back_populates="provider", cascade="all, delete-orphan")


class AIModel(Base, Timestamped):
    __tablename__ = "ai_models"
    __table_args__ = (UniqueConstraint("provider_id", "name", name="uq_model_provider_name"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    provider_id: Mapped[str] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    capability: Mapped[str] = mapped_column(String(40))  # see app/providers/base.py Capability
    model_ref: Mapped[str] = mapped_column(String(300), default="")  # e.g. "llama3.2", "flux1-dev.safetensors"
    version: Mapped[str] = mapped_column(String(60), default="")
    params: Mapped[dict] = mapped_column(JSON, default=dict)  # defaults, workflow JSON, etc.
    min_vram_gb: Mapped[float] = mapped_column(Float, default=0)
    cost_per_unit: Mapped[float] = mapped_column(Float, default=0)  # in USD
    cost_unit: Mapped[str] = mapped_column(String(30), default="call")  # call|second|image|1k_chars|minute
    max_clip_seconds: Mapped[float] = mapped_column(Float, default=5)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    install_state: Mapped[str] = mapped_column(String(30), default="external")  # external|not_installed|installed|installing|failed

    provider: Mapped[Provider] = relationship(back_populates="models")


class GPUTarget(Base, Timestamped):
    __tablename__ = "gpu_targets"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    kind: Mapped[str] = mapped_column(String(30))  # local|lan_server|runpod|vastai|custom|api
    endpoint: Mapped[str] = mapped_column(String(500), default="")
    secret_id: Mapped[str | None] = mapped_column(ForeignKey("secrets.id", ondelete="SET NULL"), nullable=True)
    hourly_cost: Mapped[float] = mapped_column(Float, default=0)
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    detected: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(30), default="unknown")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class Project(Base, Timestamped):
    __tablename__ = "projects"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(300))
    topic: Mapped[str] = mapped_column(Text, default="")
    script: Mapped[str] = mapped_column(Text, default="")  # optional user-provided script
    language: Mapped[str] = mapped_column(String(20), default="nl")
    style: Mapped[str] = mapped_column(String(200), default="cinematic")
    duration_seconds: Mapped[int] = mapped_column(Integer, default=30)
    resolution: Mapped[str] = mapped_column(String(10), default="1080p")  # 720p|1080p|4k
    aspect_ratio: Mapped[str] = mapped_column(String(10), default="16:9")  # 16:9|9:16|1:1
    fps: Mapped[int] = mapped_column(Integer, default=24)
    status: Mapped[str] = mapped_column(String(30), default="draft")
    # Which model id to use per pipeline step: {"script": id, "image": id, "video": id, "tts": id, ...}
    pipeline: Mapped[dict] = mapped_column(JSON, default=dict)
    options: Mapped[dict] = mapped_column(JSON, default=dict)  # subtitles, music, voice, burn_subtitles...
    character: Mapped[dict] = mapped_column(JSON, default=dict)  # consistency: name, description, reference, seed
    storyboard: Mapped[dict] = mapped_column(JSON, default=dict)
    budget_limit: Mapped[float] = mapped_column(Float, default=0)  # USD, approved by user
    cost_estimate: Mapped[float] = mapped_column(Float, default=0)
    cost_actual: Mapped[float] = mapped_column(Float, default=0)
    output_file: Mapped[str | None] = mapped_column(String(500), nullable=True)

    scenes: Mapped[list[Scene]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="Scene.index"
    )


class Scene(Base, Timestamped):
    __tablename__ = "scenes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    index: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(300), default="")
    narration: Mapped[str] = mapped_column(Text, default="")
    visual_prompt: Mapped[str] = mapped_column(Text, default="")
    camera: Mapped[str] = mapped_column(String(200), default="")
    duration_seconds: Mapped[float] = mapped_column(Float, default=5)
    seed: Mapped[int] = mapped_column(Integer, default=0)
    source_image: Mapped[str | None] = mapped_column(String(500), nullable=True)  # user upload for i2v
    source_video: Mapped[str | None] = mapped_column(String(500), nullable=True)  # user upload for v2v
    image_file: Mapped[str | None] = mapped_column(String(500), nullable=True)
    video_file: Mapped[str | None] = mapped_column(String(500), nullable=True)
    audio_file: Mapped[str | None] = mapped_column(String(500), nullable=True)
    clip_file: Mapped[str | None] = mapped_column(String(500), nullable=True)  # final normalized scene clip
    audio_seconds: Mapped[float] = mapped_column(Float, default=0)
    status: Mapped[str] = mapped_column(String(30), default="pending")
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    locked: Mapped[bool] = mapped_column(Boolean, default=False)  # don't regenerate on re-run

    project: Mapped[Project] = relationship(back_populates="scenes")


class Job(Base, Timestamped):
    """Durable job; state lives in PostgreSQL so jobs survive restarts and can be resumed."""

    __tablename__ = "jobs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    project_id: Mapped[str | None] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    kind: Mapped[str] = mapped_column(String(40))  # produce|scene|export|model_install|...
    status: Mapped[JobStatus] = mapped_column(Enum(JobStatus, name="job_status"), default=JobStatus.queued, index=True)
    priority: Mapped[int] = mapped_column(Integer, default=100)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    checkpoint: Mapped[dict] = mapped_column(JSON, default=dict)  # completed steps; enables resume
    step: Mapped[str] = mapped_column(String(60), default="")
    progress: Mapped[float] = mapped_column(Float, default=0)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, default=3)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    worker_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False)
    run_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cost_estimate: Mapped[float] = mapped_column(Float, default=0)
    cost_actual: Mapped[float] = mapped_column(Float, default=0)


class JobLog(Base):
    __tablename__ = "job_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    level: Mapped[str] = mapped_column(String(10), default="info")
    message: Mapped[str] = mapped_column(Text)


class MCPServerConfig(Base, Timestamped):
    """External MCP servers this app connects to as a client."""

    __tablename__ = "mcp_servers"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    transport: Mapped[str] = mapped_column(String(20))  # http|stdio
    url: Mapped[str] = mapped_column(String(500), default="")
    command: Mapped[str] = mapped_column(String(500), default="")
    args: Mapped[list] = mapped_column(JSON, default=list)
    env: Mapped[dict] = mapped_column(JSON, default=dict)  # values may be "secret:<name>" references
    headers: Mapped[dict] = mapped_column(JSON, default=dict)  # values may be "secret:<name>" references
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    tools: Mapped[list] = mapped_column(JSON, default=list)
    disabled_tools: Mapped[list] = mapped_column(JSON, default=list)
    last_status: Mapped[dict] = mapped_column(JSON, default=dict)


class License(Base, Timestamped):
    __tablename__ = "licenses"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    customer: Mapped[str] = mapped_column(String(255))
    plan: Mapped[str] = mapped_column(String(60), default="standard")
    seats: Mapped[int] = mapped_column(Integer, default=1)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    key: Mapped[str] = mapped_column(Text)  # signed license token
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    user_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    action: Mapped[str] = mapped_column(String(120))
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
