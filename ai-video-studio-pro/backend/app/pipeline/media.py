"""FFmpeg/ffprobe helpers. All media processing goes through real FFmpeg invocations."""

from __future__ import annotations

import asyncio
import json
import shlex
import shutil
from pathlib import Path

import httpx

from app.config import get_settings


class MediaError(RuntimeError):
    pass


async def run_cmd(args: list[str], timeout: float = 3600, stdin: bytes | None = None) -> str:
    proc = await asyncio.create_subprocess_exec(
        *args,
        stdin=asyncio.subprocess.PIPE if stdin is not None else asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(stdin), timeout=timeout)
    except TimeoutError:
        proc.kill()
        raise MediaError(f"Command timed out: {args[0]}") from None
    if proc.returncode != 0:
        tail = err.decode(errors="replace")[-2000:]
        raise MediaError(f"{Path(args[0]).name} failed ({proc.returncode}): {tail}\ncmd: {shlex.join(args)[:500]}")
    return out.decode(errors="replace")


async def ffmpeg(*args: str, timeout: float = 3600) -> None:
    s = get_settings()
    await run_cmd([s.ffmpeg_bin, "-hide_banner", "-loglevel", "error", "-y", *args], timeout=timeout)


async def probe(path: Path) -> dict:
    s = get_settings()
    out = await run_cmd(
        [s.ffprobe_bin, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)], timeout=60
    )
    return json.loads(out)


async def duration(path: Path) -> float:
    info = await probe(path)
    return float(info.get("format", {}).get("duration") or 0)


def tool_versions() -> dict[str, str | None]:
    s = get_settings()
    out: dict[str, str | None] = {}
    for name, binary in (("ffmpeg", s.ffmpeg_bin), ("ffprobe", s.ffprobe_bin)):
        out[name] = shutil.which(binary)
    return out


RESOLUTIONS = {
    # (16:9, 9:16, 1:1)
    "720p": {"16:9": (1280, 720), "9:16": (720, 1280), "1:1": (720, 720)},
    "1080p": {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080)},
    "4k": {"16:9": (3840, 2160), "9:16": (2160, 3840), "1:1": (2160, 2160)},
}


def output_size(resolution: str, aspect: str) -> tuple[int, int]:
    return RESOLUTIONS.get(resolution, RESOLUTIONS["1080p"]).get(aspect, RESOLUTIONS["1080p"]["16:9"])


def generation_size(aspect: str, base: int = 832) -> tuple[int, int]:
    """Size used for AI generation (models work at lower res; we upscale at export). Multiples of 16."""
    if aspect == "9:16":
        w, h = base * 9 // 16, base
    elif aspect == "1:1":
        w, h = base * 3 // 4, base * 3 // 4
    else:
        w, h = base, base * 9 // 16
    return (w // 16) * 16, (h // 16) * 16


async def download(url: str, dest: Path, headers: dict | None = None, timeout: float = 600) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        async with client.stream("GET", url, headers=headers) as r:
            if r.status_code >= 400:
                raise MediaError(f"Download failed {r.status_code}: {url[:200]}")
            with dest.open("wb") as f:
                async for chunk in r.aiter_bytes():
                    f.write(chunk)
    return dest


def ext_from_content_type(ct: str, default: str = ".bin") -> str:
    ct = (ct or "").split(";")[0].strip().lower()
    return {
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/webp": ".webp",
        "video/mp4": ".mp4",
        "video/webm": ".webm",
        "audio/mpeg": ".mp3",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/ogg": ".ogg",
        "audio/flac": ".flac",
    }.get(ct, default)
