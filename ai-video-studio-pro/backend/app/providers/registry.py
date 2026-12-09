"""Provider registry + plugin loading."""

from __future__ import annotations

import importlib.util
import logging
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.secrets_store import get_secret_value
from app.models import AIModel, Provider
from app.providers.anthropic import AnthropicProvider
from app.providers.base import BaseProvider, ProviderContext
from app.providers.comfyui import ComfyUIProvider
from app.providers.hosted import ElevenLabsProvider, FalProvider, ReplicateProvider
from app.providers.http_plugin import HttpJsonProvider
from app.providers.local import EspeakProvider, FFmpegProvider, PiperTTSProvider, WhisperLocalProvider
from app.providers.ollama import OllamaProvider
from app.providers.openai_compat import OpenAICompatibleProvider

log = logging.getLogger(__name__)
REGISTRY: dict[str, type[BaseProvider]] = {}


def register(cls: type[BaseProvider]) -> type[BaseProvider]:
    if not cls.kind:
        raise ValueError("provider needs a kind")
    REGISTRY[cls.kind] = cls
    return cls


for _cls in (OllamaProvider, OpenAICompatibleProvider, AnthropicProvider, ComfyUIProvider, ReplicateProvider,
             FalProvider, ElevenLabsProvider, FFmpegProvider, PiperTTSProvider, EspeakProvider,
             WhisperLocalProvider, HttpJsonProvider):
    register(_cls)


def load_plugins(directory: Path) -> list[str]:
    """Import every ``*.py`` in the plugin directory; plugins call ``register()``."""
    loaded = []
    if not directory.exists():
        return loaded
    for path in sorted(directory.glob("*.py")):
        if path.name.startswith("_"):
            continue
        spec = importlib.util.spec_from_file_location(f"avs_plugin_{path.stem}", path)
        if spec and spec.loader:
            try:
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                loaded.append(path.stem)
            except Exception:  # noqa: BLE001
                log.exception("Failed to load plugin %s", path)
    return loaded


def instantiate(db: Session, provider: Provider, model: AIModel | None = None) -> BaseProvider:
    cls = REGISTRY.get(provider.kind)
    if cls is None:
        raise ValueError(f"Unknown provider kind '{provider.kind}' (plugin not loaded?)")
    ctx = ProviderContext(
        name=provider.name,
        base_url=provider.base_url,
        api_key=get_secret_value(db, provider.secret_id),
        config=provider.config or {},
        model_ref=(model.model_ref if model else "") or "",
        model_params=(model.params if model else {}) or {},
    )
    return cls(ctx)
