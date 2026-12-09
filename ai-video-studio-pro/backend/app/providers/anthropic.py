"""Anthropic Claude Messages API (script/storyboard). Docs: https://docs.claude.com/en/api/messages"""

from __future__ import annotations

import httpx

from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError


class AnthropicProvider(BaseProvider):
    kind = "anthropic"
    label = "Anthropic Claude"
    description = "Scripts en storyboards schrijven met Claude-modellen."
    capabilities = {Capability.text}
    needs_api_key = True
    default_base_url = "https://api.anthropic.com"

    def _headers(self):
        return {"x-api-key": self.require_key(), "anthropic-version": "2023-06-01", "content-type": "application/json"}

    async def health(self):
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.get(f"{self.base_url}/v1/models", headers=self._headers())
            return {"ok": r.status_code < 400, "detail": f"HTTP {r.status_code}"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "detail": str(e)}

    async def list_models(self):
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get(f"{self.base_url}/v1/models", headers=self._headers())
            r.raise_for_status()
        return [{"name": m["id"], "capability": "text"} for m in r.json().get("data", [])]

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        body = {
            "model": self.ctx.model_ref or "claude-sonnet-5-5",
            "max_tokens": int(self.ctx.model_params.get("max_tokens", 8000)),
            "messages": [{"role": "user", "content": req.prompt}],
        }
        if req.system:
            body["system"] = req.system
        try:
            async with httpx.AsyncClient(timeout=600) as c:
                r = await c.post(f"{self.base_url}/v1/messages", headers=self._headers(), json=body)
        except httpx.HTTPError as e:
            raise ProviderError(f"Anthropic: {e}") from e
        if r.status_code >= 400:
            raise ProviderError(f"Anthropic {r.status_code}: {r.text[:400]}",
                                retryable=r.status_code in (429, 529) or r.status_code >= 500)
        data = r.json()
        text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
        usage = data.get("usage", {})
        return GenResult(text=text, meta={"usage": usage})
