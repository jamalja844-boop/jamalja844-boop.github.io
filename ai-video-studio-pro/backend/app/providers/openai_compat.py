"""OpenAI-compatible APIs (OpenAI, LM Studio, vLLM, LocalAI, OpenRouter, ...).

Endpoints used: /v1/chat/completions, /v1/images/generations, /v1/audio/speech, /v1/audio/transcriptions.
"""

from __future__ import annotations

import base64

import httpx

from app.pipeline.media import download
from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError


class OpenAICompatibleProvider(BaseProvider):
    kind = "openai_compatible"
    label = "OpenAI-compatibele API"
    description = "OpenAI of elke server met dezelfde API (LM Studio, vLLM, LocalAI, OpenRouter)."
    capabilities = {Capability.text, Capability.text_to_image, Capability.tts, Capability.transcribe}
    needs_api_key = True
    default_base_url = "https://api.openai.com/v1"

    def _headers(self) -> dict:
        h = {}
        if self.ctx.api_key:
            h["Authorization"] = f"Bearer {self.ctx.api_key}"
        return h

    async def health(self):
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.get(f"{self.base_url}/models", headers=self._headers())
            return {"ok": r.status_code < 400, "detail": f"HTTP {r.status_code}"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "detail": str(e)}

    async def list_models(self):
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(f"{self.base_url}/models", headers=self._headers())
            r.raise_for_status()
        return [{"name": m["id"]} for m in r.json().get("data", [])]

    async def _post(self, path: str, **kw) -> httpx.Response:
        try:
            async with httpx.AsyncClient(timeout=self.ctx.config.get("timeout", 600)) as c:
                r = await c.post(f"{self.base_url}{path}", headers=self._headers(), **kw)
        except httpx.HTTPError as e:
            raise ProviderError(f"{self.ctx.name}: {e}") from e
        if r.status_code >= 400:
            raise ProviderError(f"{self.ctx.name} {path} {r.status_code}: {r.text[:400]}",
                                retryable=r.status_code in (408, 409, 429) or r.status_code >= 500)
        return r

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        model = self.ctx.model_ref
        p = self.ctx.model_params
        if req.capability == Capability.text:
            msgs = ([{"role": "system", "content": req.system}] if req.system else []) + [
                {"role": "user", "content": req.prompt}]
            body = {"model": model, "messages": msgs}
            if req.json_output:
                body["response_format"] = {"type": "json_object"}
            r = await self._post("/chat/completions", json=body)
            return GenResult(text=r.json()["choices"][0]["message"]["content"])
        if req.capability == Capability.text_to_image:
            body = {"model": model, "prompt": req.prompt, "n": 1, "size": p.get("size") or f"{req.width}x{req.height}"}
            r = await self._post("/images/generations", json=body)
            item = r.json()["data"][0]
            out = req.out_dir / "image.png"
            if item.get("b64_json"):
                out.write_bytes(base64.b64decode(item["b64_json"]))
            else:
                await download(item["url"], out)
            return GenResult(file=out)
        if req.capability == Capability.tts:
            body = {"model": model or "gpt-4o-mini-tts", "input": req.prompt, "voice": req.voice or p.get("voice", "alloy"),
                    "response_format": "mp3"}
            r = await self._post("/audio/speech", json=body)
            out = req.out_dir / "voice.mp3"
            out.write_bytes(r.content)
            return GenResult(file=out)
        if req.capability == Capability.transcribe:
            assert req.input_audio
            with req.input_audio.open("rb") as f:
                r = await self._post("/audio/transcriptions",
                                     data={"model": model or "whisper-1", "response_format": "verbose_json",
                                           "language": req.language},
                                     files={"file": (req.input_audio.name, f)})
            data = r.json()
            segs = [{"start": s["start"], "end": s["end"], "text": s["text"].strip()} for s in data.get("segments", [])]
            return GenResult(text=data.get("text"), segments=segs)
        raise ProviderError("unsupported", retryable=False)
