"""Hosted model APIs: Replicate, fal.ai, ElevenLabs.

These are paid services: every model row carries cost_per_unit/cost_unit so the budget guard can
estimate costs before a job starts.
"""

from __future__ import annotations

import asyncio
import base64
import time
from typing import Any

import httpx

from app.pipeline.media import download, ext_from_content_type
from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError
from app.providers.templating import fill, json_path

ALL_MEDIA = {Capability.text_to_image, Capability.text_to_video, Capability.image_to_video,
             Capability.video_to_video, Capability.tts, Capability.music, Capability.upscale, Capability.text}

DEFAULT_INPUT = {
    Capability.text_to_image: {"prompt": "{{prompt}}", "width": "{{width}}", "height": "{{height}}", "seed": "{{seed}}"},
    Capability.text_to_video: {"prompt": "{{prompt}}", "seed": "{{seed}}"},
    Capability.image_to_video: {"prompt": "{{prompt}}", "image": "{{input_image_url}}", "seed": "{{seed}}"},
    Capability.video_to_video: {"prompt": "{{prompt}}", "video": "{{input_video_url}}"},
    Capability.tts: {"text": "{{prompt}}"},
    Capability.music: {"prompt": "{{prompt}}", "duration": "{{seconds}}"},
    Capability.upscale: {"image": "{{input_image_url}}", "scale": "{{scale}}"},
    Capability.text: {"prompt": "{{prompt}}"},
}


def data_uri(path) -> str:
    import mimetypes

    mt = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    return f"data:{mt};base64,{base64.b64encode(path.read_bytes()).decode()}"


def template_values(req: GenRequest) -> dict[str, Any]:
    v = {"prompt": req.prompt, "negative_prompt": req.negative_prompt, "width": req.width, "height": req.height,
         "seed": req.seed, "seconds": req.seconds, "fps": req.fps, "voice": req.voice, "language": req.language,
         "scale": req.scale, "duration": req.seconds}
    if req.input_image:
        v["input_image_url"] = data_uri(req.input_image)
    if req.input_video:
        v["input_video_url"] = data_uri(req.input_video)
    if req.input_audio:
        v["input_audio_url"] = data_uri(req.input_audio)
    v.update(req.extra.get("overrides") or {})
    return v


def first_url(output: Any) -> str | None:
    if isinstance(output, str) and output.startswith(("http", "data:")):
        return output
    if isinstance(output, list):
        for o in output:
            u = first_url(o)
            if u:
                return u
    if isinstance(output, dict):
        for key in ("url", "video", "image", "audio", "audio_file", "output", "images", "videos"):
            if key in output:
                u = first_url(output[key])
                if u:
                    return u
    return None


async def save_output(url: str, req: GenRequest, stem: str) -> GenResult:
    if url.startswith("data:"):
        header, b64 = url.split(",", 1)
        ext = ext_from_content_type(header[5:].split(";")[0])
        out = req.out_dir / f"{stem}{ext}"
        out.write_bytes(base64.b64decode(b64))
        return GenResult(file=out)
    ext = "." + url.split("?")[0].rsplit(".", 1)[-1] if "." in url.split("/")[-1] else ".bin"
    out = await download(url, req.out_dir / f"{stem}{ext[:6]}")
    return GenResult(file=out)


class ReplicateProvider(BaseProvider):
    kind = "replicate"
    label = "Replicate"
    description = "Duizenden gehoste modellen (Wan, LTX, FLUX, MusicGen, Real-ESRGAN...). Betaald per gebruik."
    capabilities = ALL_MEDIA
    needs_api_key = True
    default_base_url = "https://api.replicate.com/v1"
    model_fields = [
        {"key": "input_template", "label": "Input-template (JSON met {{placeholders}})", "type": "json"},
        {"key": "version", "label": "Modelversie (optioneel)", "type": "text"},
        {"key": "output_path", "label": "Pad naar output-URL (optioneel)", "type": "text"},
    ]

    def _headers(self):
        return {"Authorization": f"Bearer {self.require_key()}", "Content-Type": "application/json"}

    async def health(self):
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.get(f"{self.base_url}/account", headers=self._headers())
            return {"ok": r.status_code == 200, "detail": r.json().get("username", f"HTTP {r.status_code}")
                    if r.status_code == 200 else f"HTTP {r.status_code}"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "detail": str(e)}

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        p = self.ctx.model_params
        inp = fill(p.get("input_template") or DEFAULT_INPUT[req.capability], template_values(req))
        if p.get("version"):
            url, body = f"{self.base_url}/predictions", {"version": p["version"], "input": inp}
        else:
            url, body = f"{self.base_url}/models/{self.ctx.model_ref}/predictions", {"input": inp}
        async with httpx.AsyncClient(timeout=120) as c:
            r = await c.post(url, headers={**self._headers(), "Prefer": "wait=60"}, json=body)
            if r.status_code >= 400:
                raise ProviderError(f"Replicate {r.status_code}: {r.text[:400]}",
                                    retryable=r.status_code == 429 or r.status_code >= 500)
            pred = r.json()
            deadline = time.monotonic() + float(self.ctx.config.get("timeout", 3600))
            while pred.get("status") not in ("succeeded", "failed", "canceled"):
                if time.monotonic() > deadline:
                    raise ProviderError("Replicate timeout")
                await asyncio.sleep(3)
                pred = (await c.get(pred["urls"]["get"], headers=self._headers())).json()
        if pred["status"] != "succeeded":
            raise ProviderError(f"Replicate {pred['status']}: {pred.get('error')}", retryable=False)
        output = pred.get("output")
        if req.capability == Capability.text:
            return GenResult(text="".join(output) if isinstance(output, list) else str(output))
        target = json_path(output, p["output_path"]) if p.get("output_path") else first_url(output)
        if not target:
            raise ProviderError(f"Replicate output not understood: {str(output)[:300]}", retryable=False)
        res = await save_output(target, req, f"replicate_{pred['id'][:8]}")
        res.meta = {"prediction_id": pred["id"], "metrics": pred.get("metrics", {})}
        return res


class FalProvider(BaseProvider):
    kind = "fal"
    label = "fal.ai"
    description = "Gehoste video- en beeldmodellen via de fal queue-API. Betaald per gebruik."
    capabilities = ALL_MEDIA - {Capability.text}
    needs_api_key = True
    default_base_url = "https://queue.fal.run"
    model_fields = ReplicateProvider.model_fields[:1] + ReplicateProvider.model_fields[2:]

    def _headers(self):
        return {"Authorization": f"Key {self.require_key()}", "Content-Type": "application/json"}

    async def health(self):
        return {"ok": bool(self.ctx.api_key), "detail": "API-sleutel ingesteld" if self.ctx.api_key else "Geen sleutel"}

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        p = self.ctx.model_params
        inp = fill(p.get("input_template") or DEFAULT_INPUT[req.capability], template_values(req))
        async with httpx.AsyncClient(timeout=120) as c:
            r = await c.post(f"{self.base_url}/{self.ctx.model_ref}", headers=self._headers(), json=inp)
            if r.status_code >= 400:
                raise ProviderError(f"fal {r.status_code}: {r.text[:400]}", retryable=r.status_code >= 500)
            q = r.json()
            deadline = time.monotonic() + float(self.ctx.config.get("timeout", 3600))
            while True:
                s = (await c.get(q["status_url"], headers=self._headers())).json()
                if s.get("status") == "COMPLETED":
                    break
                if s.get("status") in ("FAILED", "ERROR") or time.monotonic() > deadline:
                    raise ProviderError(f"fal job failed: {s}")
                await asyncio.sleep(3)
            result = (await c.get(q["response_url"], headers=self._headers())).json()
        target = json_path(result, p["output_path"]) if p.get("output_path") else first_url(result)
        if not target:
            raise ProviderError(f"fal output not understood: {str(result)[:300]}", retryable=False)
        res = await save_output(target, req, f"fal_{q['request_id'][:8]}")
        res.meta = {"request_id": q["request_id"]}
        return res


class ElevenLabsProvider(BaseProvider):
    kind = "elevenlabs"
    label = "ElevenLabs"
    description = "Natuurlijke AI-stemmen (meertalig, ook Nederlands) en AI-muziek."
    capabilities = {Capability.tts, Capability.music}
    needs_api_key = True
    default_base_url = "https://api.elevenlabs.io"

    def _headers(self):
        return {"xi-api-key": self.require_key()}

    async def health(self):
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.get(f"{self.base_url}/v1/user/subscription", headers=self._headers())
            if r.status_code == 200:
                d = r.json()
                return {"ok": True, "detail": f"{d.get('tier')} - {d.get('character_count')}/{d.get('character_limit')} tekens"}
            return {"ok": False, "detail": f"HTTP {r.status_code}"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "detail": str(e)}

    async def list_models(self):
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get(f"{self.base_url}/v1/voices", headers=self._headers())
            r.raise_for_status()
        return [{"name": v["voice_id"], "label": v.get("name"), "capability": "tts"} for v in r.json().get("voices", [])]

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        p = self.ctx.model_params
        async with httpx.AsyncClient(timeout=600) as c:
            if req.capability == Capability.tts:
                voice = req.voice or p.get("voice_id") or self.ctx.model_ref
                if not voice:
                    raise ProviderError("Geen ElevenLabs voice_id ingesteld", retryable=False)
                r = await c.post(f"{self.base_url}/v1/text-to-speech/{voice}",
                                 params={"output_format": "mp3_44100_128"}, headers=self._headers(),
                                 json={"text": req.prompt, "model_id": p.get("model_id", "eleven_multilingual_v2")})
                name = "voice.mp3"
            else:
                r = await c.post(f"{self.base_url}/v1/music", headers=self._headers(),
                                 json={"prompt": req.prompt, "music_length_ms": int(req.seconds * 1000),
                                       "model_id": p.get("model_id", "music_v1")})
                name = "music.mp3"
        if r.status_code >= 400:
            raise ProviderError(f"ElevenLabs {r.status_code}: {r.text[:300]}",
                                retryable=r.status_code == 429 or r.status_code >= 500)
        out = req.out_dir / name
        out.write_bytes(r.content)
        return GenResult(file=out, cost=0.0)
