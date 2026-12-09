"""Generic HTTP/JSON provider: connect any REST model API without writing code.

Configure per model: url, method, headers, body template with {{placeholders}}, optional polling and the
JSON path where the output URL/base64/text is found.
"""

from __future__ import annotations

import asyncio
import base64
import time

import httpx

from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError
from app.providers.hosted import save_output, template_values
from app.providers.templating import fill, json_path


class HttpJsonProvider(BaseProvider):
    kind = "http_json"
    label = "Eigen HTTP/JSON-API"
    description = "Koppel elke REST-API van een AI-model via een configureerbaar JSON-sjabloon."
    capabilities = set(Capability)
    model_fields = [
        {"key": "path", "label": "Pad (achter basis-URL)", "type": "text"},
        {"key": "method", "label": "HTTP-methode", "type": "text"},
        {"key": "body_template", "label": "Body-sjabloon (JSON)", "type": "json"},
        {"key": "auth_header", "label": "Auth-header naam (bv. Authorization)", "type": "text"},
        {"key": "auth_prefix", "label": "Auth-prefix (bv. 'Bearer ')", "type": "text"},
        {"key": "poll_url_path", "label": "JSON-pad naar status-URL (async API's)", "type": "text"},
        {"key": "done_path", "label": "JSON-pad naar status", "type": "text"},
        {"key": "done_value", "label": "Waarde wanneer klaar", "type": "text"},
        {"key": "output_path", "label": "JSON-pad naar output (URL/base64/tekst)", "type": "text"},
        {"key": "output_kind", "label": "url | base64 | text | binary", "type": "text"},
    ]

    def _headers(self) -> dict:
        p = self.ctx.model_params
        h = dict(self.ctx.config.get("headers") or {})
        if self.ctx.api_key:
            h[p.get("auth_header", "Authorization")] = p.get("auth_prefix", "Bearer ") + self.ctx.api_key
        return h

    async def health(self):
        try:
            async with httpx.AsyncClient(timeout=8) as c:
                r = await c.get(self.base_url + self.ctx.config.get("health_path", ""), headers=self._headers())
            return {"ok": r.status_code < 500, "detail": f"HTTP {r.status_code}"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "detail": str(e)}

    async def generate(self, req: GenRequest) -> GenResult:
        p = self.ctx.model_params
        body = fill(p.get("body_template") or {"prompt": "{{prompt}}"}, template_values(req))
        method = p.get("method", "POST").upper()
        async with httpx.AsyncClient(timeout=float(self.ctx.config.get("timeout", 600))) as c:
            r = await c.request(method, self.base_url + p.get("path", ""), json=body, headers=self._headers())
            if r.status_code >= 400:
                raise ProviderError(f"{self.ctx.name} {r.status_code}: {r.text[:300]}", retryable=r.status_code >= 500)
            kind = p.get("output_kind", "url")
            if kind == "binary":
                out = req.out_dir / f"output{p.get('extension', '.bin')}"
                out.write_bytes(r.content)
                return GenResult(file=out)
            data = r.json()
            if p.get("poll_url_path"):
                poll = json_path(data, p["poll_url_path"])
                deadline = time.monotonic() + float(self.ctx.config.get("timeout", 3600))
                while str(json_path(data, p.get("done_path", "status"))) != str(p.get("done_value", "succeeded")):
                    if time.monotonic() > deadline:
                        raise ProviderError("timeout")
                    await asyncio.sleep(3)
                    data = (await c.get(poll, headers=self._headers())).json()
        value = json_path(data, p.get("output_path", "output"))
        if kind == "text" or req.capability == Capability.text:
            return GenResult(text=str(value))
        if kind == "base64":
            out = req.out_dir / f"output{p.get('extension', '.png')}"
            out.write_bytes(base64.b64decode(value))
            return GenResult(file=out)
        return await save_output(str(value), req, "http_output")
