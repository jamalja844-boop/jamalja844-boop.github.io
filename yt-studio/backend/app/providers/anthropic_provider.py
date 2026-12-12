"""Anthropic Claude via de officiële Python SDK (Messages API)."""
from __future__ import annotations

import anthropic

from .base import (
    LLMProvider,
    LLMResult,
    ModelInfo,
    ProviderError,
    ProviderNotConfigured,
)
from .credentials import get_secret


class AnthropicProvider(LLMProvider):
    name = "anthropic"
    label = "Anthropic Claude"
    kinds = ("llm",)
    docs_url = "https://platform.claude.com/docs"
    credential_names = ("anthropic_api_key",)

    def is_configured(self) -> bool:
        return bool(get_secret("anthropic_api_key"))

    def models(self) -> list[ModelInfo]:
        return [
            ModelInfo("claude-opus-5-5", "Claude Opus 5.5", "llm", 4.0, 20.0, default=True),
            ModelInfo("claude-sonnet-5-5", "Claude Sonnet 5.5", "llm", 2.0, 10.0),
            ModelInfo("claude-haiku-5-5", "Claude Haiku 5.5", "llm", 0.10, 0.50),
            ModelInfo("claude-fable-5-2", "Claude Fable 5.2", "llm", 8.0, 40.0),
        ]

    def _client(self) -> anthropic.Anthropic:
        key = get_secret("anthropic_api_key")
        if not key:
            raise ProviderNotConfigured("ANTHROPIC_API_KEY is niet ingesteld")
        return anthropic.Anthropic(api_key=key, max_retries=2, timeout=600.0)

    def complete(self, system, prompt, model=None, max_tokens=8000, json_mode=False) -> LLMResult:
        info = self.model(model, "llm")
        if json_mode:
            system = system + "\n\nAntwoord uitsluitend met één geldig JSON-object, zonder uitleg of markdown."
        kwargs = dict(model=info.id, max_tokens=max_tokens, system=system,
                      messages=[{"role": "user", "content": prompt}])
        if info.id in ("claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"):
            kwargs["output_config"] = {"effort": "medium"}
        try:
            client = self._client()
            if info.id in ("claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"):
                # Server-side fallback bij een weigering door veiligheidsclassifiers.
                with client.beta.messages.stream(betas=["server-side-fallback-2026-07-01"], fallbacks="default",
                                                 **kwargs) as stream:
                    msg = stream.get_final_message()
            else:
                with client.messages.stream(**kwargs) as stream:
                    msg = stream.get_final_message()
        except anthropic.AuthenticationError as exc:
            raise ProviderError("Anthropic: ongeldige API-sleutel", retryable=False, status_code=401) from exc
        except anthropic.BadRequestError as exc:
            raise ProviderError(f"Anthropic: ongeldig verzoek: {exc.message}", retryable=False, status_code=400) from exc
        except anthropic.RateLimitError as exc:
            raise ProviderError("Anthropic: rate limit", retryable=True, status_code=429) from exc
        except anthropic.APIStatusError as exc:
            raise ProviderError(f"Anthropic HTTP {exc.status_code}", retryable=exc.status_code >= 500,
                                status_code=exc.status_code) from exc
        except anthropic.APIConnectionError as exc:
            raise ProviderError("Anthropic: verbindingsfout", retryable=True) from exc

        if msg.stop_reason == "refusal":
            raise ProviderError("Anthropic: verzoek geweigerd door veiligheidsfilter", retryable=False)
        text = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text")
        usage = msg.usage
        cost = self.estimate(info.id, usage.input_tokens, usage.output_tokens)
        return LLMResult(text=text, input_tokens=usage.input_tokens, output_tokens=usage.output_tokens,
                         cost_usd=cost, model=msg.model, raw_stop_reason=msg.stop_reason)

    def check(self) -> dict:
        try:
            ids = [m.id for m in self._client().models.list(limit=20)]
            return {"ok": True, "detail": f"{len(ids)} modellen beschikbaar", "models": ids}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "detail": str(exc)[:300]}
