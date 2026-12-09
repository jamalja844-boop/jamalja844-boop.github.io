"""Ollama (local LLM server). API: https://github.com/ollama/ollama/blob/main/docs/api.md"""

from __future__ import annotations

import httpx

from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError


class OllamaProvider(BaseProvider):
    kind = "ollama"
    label = "Ollama (lokaal LLM)"
    description = "Script- en storyboardgeneratie met lokale modellen (llama3, qwen, mistral, ...)."
    capabilities = {Capability.text}
    default_base_url = "http://localhost:11434"

    async def health(self):
        try:
            async with httpx.AsyncClient(timeout=5) as c:
                r = await c.get(f"{self.base_url}/api/version")
                r.raise_for_status()
                return {"ok": True, "detail": f"Ollama {r.json().get('version', '?')}"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "detail": f"Niet bereikbaar: {e}"}

    async def list_models(self):
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get(f"{self.base_url}/api/tags")
            r.raise_for_status()
        return [
            {"name": m["name"], "size": m.get("size"), "capability": "text", "details": m.get("details", {})}
            for m in r.json().get("models", [])
        ]

    async def install_model(self, model_ref: str):
        # Streaming pull would give progress; non-streaming blocks until done.
        async with httpx.AsyncClient(timeout=None) as c:
            r = await c.post(f"{self.base_url}/api/pull", json={"model": model_ref, "stream": False})
        if r.status_code >= 400:
            raise ProviderError(f"Ollama pull failed: {r.text[:300]}", retryable=False)
        return r.json()

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        model = self.ctx.model_ref or self.ctx.config.get("model") or "llama3.2"
        messages = []
        if req.system:
            messages.append({"role": "system", "content": req.system})
        messages.append({"role": "user", "content": req.prompt})
        options = {"temperature": self.ctx.model_params.get("temperature", 0.7)}
        if req.seed:
            options["seed"] = req.seed
        body = {"model": model, "messages": messages, "stream": False, "options": options}
        if req.json_output:
            body["format"] = req.extra.get("json_schema") or "json"
        try:
            async with httpx.AsyncClient(timeout=self.ctx.config.get("timeout", 600)) as c:
                r = await c.post(f"{self.base_url}/api/chat", json=body)
        except httpx.HTTPError as e:
            raise ProviderError(f"Ollama niet bereikbaar: {e}") from e
        if r.status_code >= 400:
            raise ProviderError(f"Ollama error {r.status_code}: {r.text[:300]}", retryable=r.status_code >= 500)
        return GenResult(text=r.json()["message"]["content"], meta={"model": model})
