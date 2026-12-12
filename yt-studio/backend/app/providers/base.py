"""Gemeenschappelijke provider-interfaces. Nieuwe AI-providers implementeren één van deze klassen
en registreren zich in providers/registry.py — de rest van het platform hoeft niet te wijzigen."""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from pathlib import Path

import httpx


class ProviderError(Exception):
    """Fout bij een provider. retryable=True betekent dat de orchestrator het opnieuw mag proberen."""

    def __init__(self, message: str, retryable: bool = False, status_code: int | None = None):
        super().__init__(message)
        self.retryable = retryable
        self.status_code = status_code


class ProviderNotConfigured(ProviderError):
    def __init__(self, message: str):
        super().__init__(message, retryable=False)


@dataclass
class ModelInfo:
    id: str
    label: str
    kind: str  # llm | image | tts | video
    # Prijzen in USD. Indicatief: controleer altijd de actuele prijspagina van de provider.
    input_per_mtok: float = 0.0
    output_per_mtok: float = 0.0
    unit_price: float = 0.0  # per afbeelding / per 1000 tekens / per seconde video
    unit: str = ""
    default: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class LLMResult:
    text: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    model: str = ""
    raw_stop_reason: str | None = None


@dataclass
class MediaResult:
    path: Path
    cost_usd: float = 0.0
    units: dict = field(default_factory=dict)
    meta: dict = field(default_factory=dict)


class Provider:
    name: str = ""
    label: str = ""
    kinds: tuple[str, ...] = ()
    paid: bool = True
    docs_url: str = ""
    credential_names: tuple[str, ...] = ()

    def is_configured(self) -> bool:
        raise NotImplementedError

    def models(self) -> list[ModelInfo]:
        return []

    def model(self, model_id: str | None, kind: str) -> ModelInfo:
        candidates = [m for m in self.models() if m.kind == kind]
        if model_id:
            for m in candidates:
                if m.id == model_id:
                    return m
            # Onbekend model-id is toegestaan (nieuw model) maar zonder prijsinformatie -> conservatief schatten
            base = next((m for m in candidates if m.default), candidates[0] if candidates else None)
            if base is None:
                raise ProviderError(f"{self.name} ondersteunt geen {kind}")
            return ModelInfo(id=model_id, label=model_id, kind=kind, input_per_mtok=base.input_per_mtok * 2,
                             output_per_mtok=base.output_per_mtok * 2, unit_price=base.unit_price * 2, unit=base.unit)
        for m in candidates:
            if m.default:
                return m
        if not candidates:
            raise ProviderError(f"{self.name} ondersteunt geen {kind}")
        return candidates[0]

    def check(self) -> dict:
        """Live verbindingstest (goedkope call, bv. modellen opvragen). Wordt alleen op verzoek uitgevoerd."""
        return {"ok": self.is_configured(), "detail": "geen live-test beschikbaar"}

    def info(self) -> dict:
        return {"name": self.name, "label": self.label, "kinds": list(self.kinds), "paid": self.paid,
                "configured": self.is_configured(), "docs_url": self.docs_url,
                "models": [m.to_dict() for m in self.models()]}


class LLMProvider(Provider):
    def complete(self, system: str, prompt: str, model: str | None = None, max_tokens: int = 4000,
                 json_mode: bool = False) -> LLMResult:
        raise NotImplementedError

    def estimate(self, model: str | None, input_tokens: int, output_tokens: int) -> float:
        m = self.model(model, "llm")
        return round(input_tokens / 1e6 * m.input_per_mtok + output_tokens / 1e6 * m.output_per_mtok, 6)


class ImageProvider(Provider):
    def generate_image(self, prompt: str, out_path: Path, width: int, height: int, model: str | None = None,
                       text_overlay: str | None = None, language: str = "nl") -> MediaResult:
        raise NotImplementedError

    def estimate_image(self, model: str | None, count: int) -> float:
        return round(self.model(model, "image").unit_price * count, 6)


class TTSProvider(Provider):
    def synthesize(self, text: str, language: str, out_path: Path, model: str | None = None,
                   voice: str | None = None) -> MediaResult:
        raise NotImplementedError

    def estimate_tts(self, model: str | None, characters: int) -> float:
        return round(self.model(model, "tts").unit_price * characters / 1000, 6)


def raise_for_status(resp: httpx.Response, provider: str) -> None:
    """Zet HTTP-fouten om naar ProviderError met correcte retry-classificatie. Logt nooit sleutels."""
    if resp.status_code < 400:
        return
    retryable = resp.status_code in (408, 409, 425, 429) or resp.status_code >= 500
    try:
        detail = resp.json()
    except ValueError:
        detail = resp.text[:300]
    raise ProviderError(f"{provider} HTTP {resp.status_code}: {str(detail)[:400]}", retryable=retryable,
                        status_code=resp.status_code)


def http_client(timeout: float = 120.0) -> httpx.Client:
    return httpx.Client(timeout=httpx.Timeout(timeout, connect=15.0))


def wrap_transport_errors(provider: str):
    """Decorator: netwerkfouten/time-outs zijn altijd herstelbaar."""
    def deco(fn):
        def inner(*a, **kw):
            try:
                return fn(*a, **kw)
            except httpx.TransportError as exc:
                raise ProviderError(f"{provider}: netwerkfout {type(exc).__name__}", retryable=True) from exc
        inner.__name__ = fn.__name__
        inner.__doc__ = fn.__doc__
        return inner
    return deco
