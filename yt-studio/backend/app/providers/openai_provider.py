"""OpenAI REST API: chat completions (tekst), images (thumbnails/scènes) en audio/speech (voice-over)."""
from __future__ import annotations

import base64
from pathlib import Path

from .base import (
    ImageProvider,
    LLMProvider,
    LLMResult,
    MediaResult,
    ModelInfo,
    ProviderNotConfigured,
    TTSProvider,
    http_client,
    raise_for_status,
    wrap_transport_errors,
)
from .credentials import get_secret

API = "https://api.openai.com/v1"


class OpenAIProvider(LLMProvider, ImageProvider, TTSProvider):
    name = "openai"
    label = "OpenAI"
    kinds = ("llm", "image", "tts")
    docs_url = "https://platform.openai.com/docs/api-reference"
    credential_names = ("openai_api_key",)

    def is_configured(self) -> bool:
        return bool(get_secret("openai_api_key"))

    def models(self) -> list[ModelInfo]:
        # Prijzen indicatief — controleer https://openai.com/api/pricing
        return [
            ModelInfo("gpt-5", "GPT-5", "llm", 1.25, 10.0, default=True),
            ModelInfo("gpt-5-mini", "GPT-5 mini", "llm", 0.25, 2.0),
            ModelInfo("gpt-4.1", "GPT-4.1", "llm", 2.0, 8.0),
            ModelInfo("gpt-image-1", "GPT Image 1 (medium)", "image", unit_price=0.063, unit="afbeelding", default=True),
            ModelInfo("gpt-4o-mini-tts", "GPT-4o mini TTS", "tts", unit_price=0.015, unit="1000 tekens", default=True),
            ModelInfo("tts-1-hd", "TTS-1 HD", "tts", unit_price=0.030, unit="1000 tekens"),
        ]

    def _headers(self) -> dict:
        key = get_secret("openai_api_key")
        if not key:
            raise ProviderNotConfigured("OPENAI_API_KEY is niet ingesteld")
        return {"Authorization": f"Bearer {key}"}

    @wrap_transport_errors("openai")
    def complete(self, system, prompt, model=None, max_tokens=8000, json_mode=False) -> LLMResult:
        info = self.model(model, "llm")
        body = {"model": info.id, "max_completion_tokens": max_tokens,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}]}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        with http_client(300) as c:
            r = c.post(f"{API}/chat/completions", headers=self._headers(), json=body)
        raise_for_status(r, "openai")
        data = r.json()
        usage = data.get("usage", {})
        it, ot = usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0)
        return LLMResult(text=data["choices"][0]["message"].get("content") or "", input_tokens=it,
                         output_tokens=ot, cost_usd=self.estimate(info.id, it, ot), model=data.get("model", info.id),
                         raw_stop_reason=data["choices"][0].get("finish_reason"))

    @wrap_transport_errors("openai")
    def generate_image(self, prompt, out_path: Path, width, height, model=None, text_overlay=None, language="nl"):
        info = self.model(model, "image")
        size = "1024x1536" if height > width else ("1536x1024" if width > height else "1024x1024")
        with http_client(300) as c:
            r = c.post(f"{API}/images/generations", headers=self._headers(),
                       json={"model": info.id, "prompt": prompt, "size": size, "quality": "medium", "n": 1})
        raise_for_status(r, "openai")
        b64 = r.json()["data"][0]["b64_json"]
        out_path.parent.mkdir(parents=True, exist_ok=True)
        raw = out_path.with_suffix(".src.png")
        raw.write_bytes(base64.b64decode(b64))
        from .local import fit_image  # schaal/crop naar exacte videomaat
        fit_image(raw, out_path, width, height, text_overlay, language)
        raw.unlink(missing_ok=True)
        return MediaResult(out_path, cost_usd=info.unit_price, units={"images": 1}, meta={"model": info.id})

    @wrap_transport_errors("openai")
    def synthesize(self, text, language, out_path: Path, model=None, voice=None):
        info = self.model(model, "tts")
        with http_client(300) as c:
            r = c.post(f"{API}/audio/speech", headers=self._headers(),
                       json={"model": info.id, "voice": voice or "alloy", "input": text, "response_format": "mp3"})
        raise_for_status(r, "openai")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(r.content)
        return MediaResult(out_path, cost_usd=self.estimate_tts(info.id, len(text)), units={"characters": len(text)})

    @wrap_transport_errors("openai")
    def check(self) -> dict:
        try:
            with http_client(20) as c:
                r = c.get(f"{API}/models", headers=self._headers())
            raise_for_status(r, "openai")
            return {"ok": True, "detail": f"{len(r.json().get('data', []))} modellen beschikbaar"}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "detail": str(exc)[:300]}
