"""Provider-register. Nieuwe provider toevoegen = klasse schrijven + hier één regel toevoegen."""
from __future__ import annotations

from .anthropic_provider import AnthropicProvider
from .base import Provider, ProviderNotConfigured
from .elevenlabs_provider import ElevenLabsProvider
from .gemini_provider import GeminiProvider
from .local import EspeakProvider, LocalDesignProvider
from .ollama_provider import OllamaProvider
from .openai_provider import OpenAIProvider

PROVIDERS: dict[str, Provider] = {p.name: p for p in [
    AnthropicProvider(), OpenAIProvider(), GeminiProvider(), OllamaProvider(), ElevenLabsProvider(),
    LocalDesignProvider(), EspeakProvider(),
]}

# Voorkeursvolgorde als de gebruiker niets kiest (eerste geconfigureerde wint).
PREFERENCE = {
    "llm": ["anthropic", "openai", "gemini", "ollama"],
    "image": ["local_design", "openai"],  # betaald alleen bij expliciete keuze
    "tts": ["espeak", "elevenlabs", "openai"],
}


def parse_selection(value: str | None) -> tuple[str | None, str | None]:
    if not value:
        return None, None
    provider, _, model = value.partition(":")
    return provider or None, model or None


def resolve(kind: str, selection: str | None) -> tuple[Provider, str | None]:
    """Geeft (provider, model) voor een capability. Gooit ProviderNotConfigured als niets beschikbaar is."""
    name, model = parse_selection(selection)
    if name:
        p = PROVIDERS.get(name)
        if not p or kind not in p.kinds:
            raise ProviderNotConfigured(f"Provider '{name}' ondersteunt '{kind}' niet")
        if not p.is_configured():
            raise ProviderNotConfigured(f"Provider '{name}' is niet geconfigureerd (API-sleutel ontbreekt)")
        return p, model
    for n in PREFERENCE.get(kind, []):
        p = PROVIDERS[n]
        if p.is_configured():
            return p, None
    raise ProviderNotConfigured(f"Geen provider beschikbaar voor '{kind}'. Stel een API-sleutel in.")


def available(kind: str) -> bool:
    try:
        resolve(kind, None)
        return True
    except ProviderNotConfigured:
        return False
