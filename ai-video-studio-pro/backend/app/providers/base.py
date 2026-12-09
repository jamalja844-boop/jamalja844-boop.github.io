"""Provider plugin interface.

A provider is a backend that can perform one or more *capabilities* (text, text_to_image, ...).
Each configured Provider row (DB) is instantiated through the registry by its ``kind``.
New providers can be added without changing core code: drop a module into ``backend/plugins/``
that calls :func:`app.providers.registry.register`.
"""

from __future__ import annotations

import enum
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, ClassVar


class Capability(enum.StrEnum):
    text = "text"  # script / storyboard LLM
    text_to_image = "text_to_image"
    text_to_video = "text_to_video"
    image_to_video = "image_to_video"
    video_to_video = "video_to_video"
    tts = "tts"
    music = "music"
    transcribe = "transcribe"
    upscale = "upscale"


class ProviderError(RuntimeError):
    """A provider failed. ``retryable`` tells the job runner whether to retry."""

    def __init__(self, message: str, retryable: bool = True):
        super().__init__(message)
        self.retryable = retryable


@dataclass
class GenRequest:
    capability: Capability
    out_dir: Path
    prompt: str = ""
    negative_prompt: str = ""
    system: str = ""
    json_output: bool = False
    width: int = 1280
    height: int = 720
    seconds: float = 5.0
    fps: int = 24
    seed: int = 0
    input_image: Path | None = None
    input_video: Path | None = None
    input_audio: Path | None = None
    voice: str = ""
    language: str = "nl"
    scale: int = 2
    extra: dict[str, Any] = field(default_factory=dict)


@dataclass
class GenResult:
    text: str | None = None
    file: Path | None = None
    segments: list[dict] | None = None  # for transcription: [{start, end, text}]
    cost: float = 0.0
    meta: dict[str, Any] = field(default_factory=dict)


@dataclass
class ProviderContext:
    """Everything a provider instance needs; built from the DB rows."""

    name: str
    base_url: str = ""
    api_key: str | None = None
    config: dict[str, Any] = field(default_factory=dict)
    model_ref: str = ""
    model_params: dict[str, Any] = field(default_factory=dict)


class BaseProvider:
    kind: ClassVar[str] = ""
    label: ClassVar[str] = ""
    description: ClassVar[str] = ""
    capabilities: ClassVar[set[Capability]] = set()
    is_ai: ClassVar[bool] = True  # False for deterministic fallbacks (FFmpeg, espeak) - shown in UI
    needs_api_key: ClassVar[bool] = False
    default_base_url: ClassVar[str] = ""
    # JSON-schema-like hints rendered by the UI for provider.config / model.params
    config_fields: ClassVar[list[dict]] = []
    model_fields: ClassVar[list[dict]] = []

    def __init__(self, ctx: ProviderContext):
        self.ctx = ctx
        self.base_url = (ctx.base_url or self.default_base_url).rstrip("/")

    async def health(self) -> dict[str, Any]:
        """Return {"ok": bool, "detail": str, ...}. Must not spend money."""
        return {"ok": True, "detail": "no health check implemented"}

    async def list_models(self) -> list[dict[str, Any]]:
        """Models available on the remote side (installed in Ollama, files in ComfyUI, ...)."""
        return []

    async def install_model(self, model_ref: str) -> dict[str, Any]:
        raise ProviderError(f"{self.kind} does not support installing models", retryable=False)

    async def generate(self, req: GenRequest) -> GenResult:
        raise NotImplementedError

    def require_key(self) -> str:
        if not self.ctx.api_key:
            raise ProviderError(f"Provider '{self.ctx.name}' has no API key configured", retryable=False)
        return self.ctx.api_key

    def check_capability(self, req: GenRequest) -> None:
        if req.capability not in self.capabilities:
            raise ProviderError(f"{self.kind} cannot do {req.capability}", retryable=False)

    @classmethod
    def describe(cls) -> dict[str, Any]:
        return {
            "kind": cls.kind,
            "label": cls.label,
            "description": cls.description,
            "capabilities": sorted(c.value for c in cls.capabilities),
            "is_ai": cls.is_ai,
            "needs_api_key": cls.needs_api_key,
            "default_base_url": cls.default_base_url,
            "config_fields": cls.config_fields,
            "model_fields": cls.model_fields,
        }
