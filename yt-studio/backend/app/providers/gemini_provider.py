"""Google Gemini API (generativelanguage.googleapis.com) voor tekstgeneratie."""
from __future__ import annotations

from .base import (
    LLMProvider,
    LLMResult,
    ModelInfo,
    ProviderError,
    ProviderNotConfigured,
    http_client,
    raise_for_status,
    wrap_transport_errors,
)
from .credentials import get_secret

API = "https://generativelanguage.googleapis.com/v1beta"


class GeminiProvider(LLMProvider):
    name = "gemini"
    label = "Google Gemini"
    kinds = ("llm",)
    docs_url = "https://ai.google.dev/api"
    credential_names = ("gemini_api_key",)

    def is_configured(self) -> bool:
        return bool(get_secret("gemini_api_key"))

    def models(self) -> list[ModelInfo]:
        # Prijzen indicatief — controleer https://ai.google.dev/pricing
        return [
            ModelInfo("gemini-2.5-pro", "Gemini 2.5 Pro", "llm", 1.25, 10.0),
            ModelInfo("gemini-2.5-flash", "Gemini 2.5 Flash", "llm", 0.30, 2.50, default=True),
        ]

    def _key(self) -> str:
        key = get_secret("gemini_api_key")
        if not key:
            raise ProviderNotConfigured("GEMINI_API_KEY is niet ingesteld")
        return key

    @wrap_transport_errors("gemini")
    def complete(self, system, prompt, model=None, max_tokens=8000, json_mode=False) -> LLMResult:
        info = self.model(model, "llm")
        body = {"systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"maxOutputTokens": max_tokens}}
        if json_mode:
            body["generationConfig"]["responseMimeType"] = "application/json"
        with http_client(300) as c:
            r = c.post(f"{API}/models/{info.id}:generateContent", headers={"x-goog-api-key": self._key()}, json=body)
        raise_for_status(r, "gemini")
        data = r.json()
        cands = data.get("candidates") or []
        if not cands:
            raise ProviderError(f"Gemini: geen antwoord ({data.get('promptFeedback', {})})", retryable=False)
        text = "".join(p.get("text", "") for p in cands[0].get("content", {}).get("parts", []))
        um = data.get("usageMetadata", {})
        it, ot = um.get("promptTokenCount", 0), um.get("candidatesTokenCount", 0) + um.get("thoughtsTokenCount", 0)
        return LLMResult(text=text, input_tokens=it, output_tokens=ot, cost_usd=self.estimate(info.id, it, ot),
                         model=info.id, raw_stop_reason=cands[0].get("finishReason"))

    @wrap_transport_errors("gemini")
    def check(self) -> dict:
        try:
            with http_client(20) as c:
                r = c.get(f"{API}/models", headers={"x-goog-api-key": self._key()})
            raise_for_status(r, "gemini")
            return {"ok": True, "detail": f"{len(r.json().get('models', []))} modellen beschikbaar"}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "detail": str(exc)[:300]}
