"""Ollama: lokale open-source modellen (gratis, draait op eigen hardware)."""
from __future__ import annotations

from .base import (
    LLMProvider,
    LLMResult,
    ModelInfo,
    ProviderNotConfigured,
    http_client,
    raise_for_status,
    wrap_transport_errors,
)
from .credentials import get_secret


class OllamaProvider(LLMProvider):
    name = "ollama"
    label = "Ollama (lokaal)"
    kinds = ("llm",)
    paid = False
    docs_url = "https://github.com/ollama/ollama/blob/main/docs/api.md"
    credential_names = ("ollama_base_url",)

    def is_configured(self) -> bool:
        return bool(get_secret("ollama_base_url"))

    def models(self) -> list[ModelInfo]:
        return [ModelInfo("llama3.1:8b", "Llama 3.1 8B", "llm", default=True),
                ModelInfo("qwen2.5:14b", "Qwen 2.5 14B", "llm")]

    def _base(self) -> str:
        base = get_secret("ollama_base_url")
        if not base:
            raise ProviderNotConfigured("OLLAMA_BASE_URL is niet ingesteld")
        return base.rstrip("/")

    def estimate(self, model, input_tokens, output_tokens) -> float:
        return 0.0

    @wrap_transport_errors("ollama")
    def complete(self, system, prompt, model=None, max_tokens=8000, json_mode=False) -> LLMResult:
        info = self.model(model, "llm")
        body = {"model": info.id, "stream": False, "options": {"num_predict": max_tokens},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}]}
        if json_mode:
            body["format"] = "json"
        with http_client(900) as c:
            r = c.post(f"{self._base()}/api/chat", json=body)
        raise_for_status(r, "ollama")
        d = r.json()
        return LLMResult(text=d["message"]["content"], input_tokens=d.get("prompt_eval_count", 0),
                         output_tokens=d.get("eval_count", 0), cost_usd=0.0, model=info.id)

    @wrap_transport_errors("ollama")
    def check(self) -> dict:
        try:
            with http_client(10) as c:
                r = c.get(f"{self._base()}/api/tags")
            raise_for_status(r, "ollama")
            return {"ok": True, "detail": "lokale modellen: " + ", ".join(m["name"] for m in r.json().get("models", []))}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "detail": str(exc)[:300]}
