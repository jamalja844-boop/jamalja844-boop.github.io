"""Providers that run on this machine without a GPU server.

Some of these are AI (Piper neural TTS, faster-whisper). Others are deterministic FFmpeg/espeak tools
(``is_ai = False``); the UI labels them clearly as non-AI fallbacks so the pipeline still produces a
real MP4 when no AI video model is available.
"""

from __future__ import annotations

import asyncio
import shutil
import textwrap
from pathlib import Path

from app.pipeline import media
from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
]


def find_font() -> str | None:
    return next((f for f in FONT_CANDIDATES if Path(f).exists()), None)


def esc_drawtext(text: str) -> str:
    return text.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\u2019").replace("%", "\\%")


class FFmpegProvider(BaseProvider):
    kind = "ffmpeg_local"
    label = "FFmpeg (lokaal, geen AI)"
    description = ("Titelkaarten, Ken Burns-animatie van stilstaande beelden en lanczos-upscaling. "
                   "Werkt altijd, maar is geen generatieve AI.")
    capabilities = {Capability.text_to_image, Capability.image_to_video, Capability.upscale}
    is_ai = False

    async def health(self):
        v = media.tool_versions()
        return {"ok": bool(v["ffmpeg"] and v["ffprobe"]), "detail": f"ffmpeg: {v['ffmpeg']}"}

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        if req.capability == Capability.text_to_image:
            return await self._title_card(req)
        if req.capability == Capability.image_to_video:
            return await self._ken_burns(req)
        return await self._upscale(req)

    async def _title_card(self, req: GenRequest) -> GenResult:
        out = req.out_dir / "card.png"
        font = find_font()
        palette = ["0x1e293b", "0x312e81", "0x134e4a", "0x7c2d12", "0x3f3f46", "0x4c1d95"]
        c1 = palette[req.seed % len(palette)]
        text = req.extra.get("card_text") or req.prompt
        if req.height > req.width:
            # Portrait (TikTok, Reels, Shorts): fewer, bigger words so the title reads on a phone.
            lines = textwrap.wrap(text, width=14)[:5]
            fs = max(24, int(req.width * 0.85 / (14 * 0.58)))
        else:
            lines = textwrap.wrap(text, width=max(18, req.width // 48))[:6]
            fs = max(24, req.width // 28)
        filters = []
        for i, line in enumerate(lines):
            y = f"(h-{len(lines)}*{int(fs * 1.4)})/2+{i}*{int(fs * 1.4)}"
            fontopt = f"fontfile='{font}':" if font else ""
            filters.append(f"drawtext={fontopt}text='{esc_drawtext(line)}':fontcolor=white:fontsize={fs}:"
                           f"x=(w-text_w)/2:y={y}:shadowcolor=black@0.6:shadowx=2:shadowy=2")
        vf = ",".join(["vignette=PI/5", *filters]) if filters else "vignette=PI/5"
        await media.ffmpeg("-f", "lavfi", "-i",
                           f"gradients=s={req.width}x{req.height}:c0={c1}:c1=0x0f172a:x0=0:y0=0:x1={req.width}:y1={req.height}:d=1",
                           "-vf", vf, "-frames:v", "1", str(out))
        return GenResult(file=out, meta={"non_ai": True})

    async def _ken_burns(self, req: GenRequest) -> GenResult:
        if not req.input_image:
            raise ProviderError("image_to_video needs an input image", retryable=False)
        out = req.out_dir / "kenburns.mp4"
        frames = max(1, int(req.seconds * req.fps))
        w, h = req.width, req.height
        direction = req.seed % 4
        zoom = "min(zoom+0.0009,1.25)" if direction % 2 == 0 else "if(eq(on,1),1.25,max(zoom-0.0009,1.0))"
        x = ["iw/2-(iw/zoom/2)", "0", "iw-iw/zoom", "iw/2-(iw/zoom/2)"][direction]
        y = ["ih/2-(ih/zoom/2)", "ih/2-(ih/zoom/2)", "0", "ih-ih/zoom"][direction]
        vf = (f"scale={w * 2}:{h * 2}:force_original_aspect_ratio=increase,crop={w * 2}:{h * 2},"
              f"zoompan=z='{zoom}':x='{x}':y='{y}':d={frames}:s={w}x{h}:fps={req.fps},format=yuv420p")
        await media.ffmpeg("-loop", "1", "-i", str(req.input_image), "-vf", vf, "-frames:v", str(frames),
                           "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-an", str(out))
        return GenResult(file=out, meta={"non_ai": True})

    async def _upscale(self, req: GenRequest) -> GenResult:
        src = req.input_video or req.input_image
        if not src:
            raise ProviderError("upscale needs input", retryable=False)
        out = req.out_dir / f"upscaled{src.suffix}"
        args = ["-i", str(src), "-vf", f"scale={req.width}:{req.height}:flags=lanczos"]
        if req.input_video:
            args += ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "copy"]
        await media.ffmpeg(*args, str(out))
        return GenResult(file=out, meta={"non_ai": True})


PIPER_VOICES_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main"


class PiperTTSProvider(BaseProvider):
    kind = "piper"
    label = "Piper TTS (lokaal, neuraal)"
    description = "Snelle neurale tekst-naar-spraak op de CPU. Vereist het piper-programma en een .onnx-stem."
    capabilities = {Capability.tts}
    config_fields = [{"key": "binary", "label": "Pad naar piper", "type": "text"},
                     {"key": "voices_dir", "label": "Map met .onnx-stemmen", "type": "text"}]

    def _binary(self) -> str | None:
        return self.ctx.config.get("binary") or shutil.which("piper")

    def _voices_dir(self) -> Path:
        from app.config import get_settings

        return Path(self.ctx.config.get("voices_dir") or get_settings().data_dir / "piper")

    async def health(self):
        b = self._binary()
        return {"ok": bool(b), "detail": b or "piper niet gevonden (pip install piper-tts)"}

    async def install_model(self, model_ref: str):
        """Download a voice from the official Piper collection, e.g. nl_NL-pim-medium."""
        import re

        import httpx

        name = model_ref.removesuffix(".onnx")
        m = re.fullmatch(r"([a-z]{2,3})_([A-Z]{2})-([A-Za-z0-9_]+)-(x_low|low|medium|high)", name)
        if not m:
            raise ProviderError("Stemnaam moet zijn zoals nl_NL-pim-medium (taal_LAND-naam-kwaliteit)", retryable=False)
        lang, region, voice, quality = m.groups()
        base = f"{PIPER_VOICES_URL}/{lang}/{lang}_{region}/{voice}/{quality}/{name}"
        d = self._voices_dir()
        d.mkdir(parents=True, exist_ok=True)
        async with httpx.AsyncClient(timeout=httpx.Timeout(30, read=300), follow_redirects=True) as c:
            for suffix in (".onnx.json", ".onnx"):
                tmp = d / f"{name}{suffix}.part"
                async with c.stream("GET", base + suffix) as r:
                    if r.status_code == 404:
                        raise ProviderError(f"Stem {name} bestaat niet in de Piper-collectie", retryable=False)
                    r.raise_for_status()
                    with tmp.open("wb") as f:
                        async for chunk in r.aiter_bytes(1 << 20):
                            f.write(chunk)
                tmp.replace(d / f"{name}{suffix}")
        return {"installed": name, "path": str(d / f"{name}.onnx")}

    async def list_models(self):
        d = self._voices_dir()
        return [{"name": p.name, "capability": "tts"} for p in d.glob("*.onnx")] if d.exists() else []

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        b = self._binary()
        if not b:
            raise ProviderError("piper niet geinstalleerd", retryable=False)
        voice = req.voice or self.ctx.model_ref
        if not voice.endswith(".onnx"):
            voice += ".onnx"
        vpath = Path(voice)
        if not vpath.is_absolute():
            vpath = self._voices_dir() / voice
        if not vpath.exists():
            raise ProviderError(f"Piper-stem niet gevonden: {vpath}", retryable=False)
        out = req.out_dir / "voice.wav"
        await media.run_cmd([b, "--model", str(vpath), "--output_file", str(out)], stdin=req.prompt.encode())
        return GenResult(file=out)


class EspeakProvider(BaseProvider):
    kind = "espeak"
    label = "eSpeak NG (lokaal, geen AI)"
    description = "Robotachtige maar altijd beschikbare spraaksynthese; nuttig als fallback en voor tests."
    capabilities = {Capability.tts}
    is_ai = False

    async def health(self):
        b = shutil.which("espeak-ng") or shutil.which("espeak")
        return {"ok": bool(b), "detail": b or "espeak-ng niet gevonden"}

    async def generate(self, req: GenRequest) -> GenResult:
        b = shutil.which("espeak-ng") or shutil.which("espeak")
        if not b:
            raise ProviderError("espeak-ng niet geinstalleerd", retryable=False)
        out = req.out_dir / "voice.wav"
        voice = req.voice or self.ctx.model_ref or req.language or "nl"
        await media.run_cmd([b, "-v", voice, "-s", str(self.ctx.model_params.get("speed", 160)), "-w", str(out),
                             req.prompt])
        return GenResult(file=out, meta={"non_ai": True})


_WHISPER_MODELS: dict[tuple, object] = {}


def _decode_audio_16k(path: Path):
    """Decode any audio/video file to 16 kHz mono float32 samples, as Whisper expects."""
    import subprocess

    import numpy as np

    from app.config import get_settings

    r = subprocess.run([get_settings().ffmpeg_bin, "-nostdin", "-v", "error", "-i", str(path), "-f", "f32le",
                        "-ac", "1", "-ar", "16000", "-"], capture_output=True, check=False)
    if r.returncode != 0:
        raise ProviderError(f"Audio kon niet worden gelezen: {r.stderr.decode(errors='replace')[-300:]}",
                            retryable=False)
    return np.frombuffer(r.stdout, dtype=np.float32)


class WhisperLocalProvider(BaseProvider):
    kind = "whisper_local"
    label = "Whisper (faster-whisper, lokaal)"
    description = "Automatische ondertiteling/transcriptie met Whisper op CPU of GPU."
    capabilities = {Capability.transcribe}
    model_fields = [{"key": "device", "label": "Apparaat (cpu/cuda/auto)", "type": "text"},
                    {"key": "compute_type", "label": "Compute type (int8/float16)", "type": "text"}]

    async def health(self):
        try:
            import faster_whisper  # noqa: F401
            return {"ok": True, "detail": "faster-whisper geinstalleerd"}
        except ImportError:
            return {"ok": False, "detail": "pip install faster-whisper"}

    async def generate(self, req: GenRequest) -> GenResult:
        try:
            from faster_whisper import WhisperModel
        except ImportError as e:
            raise ProviderError("faster-whisper niet geinstalleerd", retryable=False) from e
        p = self.ctx.model_params

        def run():
            key = (self.ctx.model_ref or "small", p.get("device", "auto"), p.get("compute_type", "int8"))
            model = _WHISPER_MODELS.get(key)
            if model is None:
                model = _WHISPER_MODELS[key] = WhisperModel(key[0], device=key[1], compute_type=key[2])
            # Decode with FFmpeg rather than faster-whisper's PyAV path: some PyAV releases reject the
            # arguments faster-whisper passes, and FFmpeg is a hard dependency of the app anyway.
            audio = _decode_audio_16k(Path(req.input_audio))
            segs, _info = model.transcribe(audio, language=req.language or None, vad_filter=True)
            return [{"start": s.start, "end": s.end, "text": s.text.strip()} for s in segs]

        segments = await asyncio.to_thread(run)
        return GenResult(segments=segments, text=" ".join(s["text"] for s in segments))
