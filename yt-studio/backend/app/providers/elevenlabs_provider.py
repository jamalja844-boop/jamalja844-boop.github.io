"""ElevenLabs text-to-speech (meertalig, incl. Nederlands en Arabisch)."""
from __future__ import annotations

from pathlib import Path

from .base import (
    MediaResult,
    ModelInfo,
    ProviderNotConfigured,
    TTSProvider,
    http_client,
    raise_for_status,
    wrap_transport_errors,
)
from .credentials import get_secret

API = "https://api.elevenlabs.io/v1"
DEFAULT_VOICE = "21m00Tcm4TlvDq8ikWAM"  # ElevenLabs premade voice "Rachel"; overschrijf met ELEVENLABS_VOICE_ID


class ElevenLabsProvider(TTSProvider):
    name = "elevenlabs"
    label = "ElevenLabs"
    kinds = ("tts",)
    docs_url = "https://elevenlabs.io/docs/api-reference/text-to-speech"
    credential_names = ("elevenlabs_api_key", "elevenlabs_voice_id")

    def is_configured(self) -> bool:
        return bool(get_secret("elevenlabs_api_key"))

    def models(self) -> list[ModelInfo]:
        # Kosten hangen af van je abonnement; dit is een conservatieve schatting per 1000 tekens.
        return [
            ModelInfo("eleven_multilingual_v2", "Multilingual v2", "tts", unit_price=0.30, unit="1000 tekens", default=True),
            ModelInfo("eleven_flash_v2_5", "Flash v2.5", "tts", unit_price=0.15, unit="1000 tekens"),
        ]

    def _headers(self) -> dict:
        key = get_secret("elevenlabs_api_key")
        if not key:
            raise ProviderNotConfigured("ELEVENLABS_API_KEY is niet ingesteld")
        return {"xi-api-key": key, "accept": "audio/mpeg"}

    @wrap_transport_errors("elevenlabs")
    def synthesize(self, text, language, out_path: Path, model=None, voice=None):
        info = self.model(model, "tts")
        voice_id = voice or get_secret("elevenlabs_voice_id") or DEFAULT_VOICE
        body = {"text": text, "model_id": info.id}
        if info.id == "eleven_flash_v2_5":
            body["language_code"] = language
        with http_client(300) as c:
            r = c.post(f"{API}/text-to-speech/{voice_id}", params={"output_format": "mp3_44100_128"},
                       headers=self._headers(), json=body)
        raise_for_status(r, "elevenlabs")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(r.content)
        return MediaResult(out_path, cost_usd=self.estimate_tts(info.id, len(text)), units={"characters": len(text)})

    @wrap_transport_errors("elevenlabs")
    def check(self) -> dict:
        try:
            with http_client(20) as c:
                r = c.get(f"{API}/user/subscription", headers=self._headers())
            raise_for_status(r, "elevenlabs")
            d = r.json()
            return {"ok": True, "detail": f"tekens gebruikt {d.get('character_count')}/{d.get('character_limit')}"}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "detail": str(exc)[:300]}
