"""FFmpeg/FFprobe-hulpfuncties: bewegende scènes, montage, ondertitels en technische controle."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

from .providers.base import ProviderError

FONT_DIRS = [Path("/usr/share/fonts/truetype/noto"), Path("/usr/share/fonts/truetype/dejavu")]


def require_binary(name: str) -> str:
    path = shutil.which(name)
    if not path:
        raise ProviderError(f"{name} is niet geïnstalleerd op de server", retryable=False)
    return path


def run(cmd: list[str], timeout: int = 900) -> subprocess.CompletedProcess:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired as exc:
        raise ProviderError(f"{Path(cmd[0]).name} time-out na {timeout}s", retryable=True) from exc
    if proc.returncode != 0:
        raise ProviderError(f"{Path(cmd[0]).name} mislukt: {proc.stderr[-600:]}", retryable=False)
    return proc


def probe(path: Path) -> dict:
    out = run([require_binary("ffprobe"), "-v", "error", "-print_format", "json", "-show_format", "-show_streams",
               str(path)], timeout=60).stdout
    data = json.loads(out)
    video = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    audio = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    return {
        "duration": float(data.get("format", {}).get("duration", 0) or 0),
        "size_bytes": int(data.get("format", {}).get("size", 0) or 0),
        "width": int(video["width"]) if video else None,
        "height": int(video["height"]) if video else None,
        "video_codec": video.get("codec_name") if video else None,
        "audio_codec": audio.get("codec_name") if audio else None,
        "has_audio": audio is not None,
    }


def to_mp3(src: Path, dst: Path) -> Path:
    run([require_binary("ffmpeg"), "-y", "-loglevel", "error", "-i", str(src), "-codec:a", "libmp3lame", "-q:a", "3",
         str(dst)])
    return dst


def motion_clip(image: Path, out: Path, duration: float, width: int, height: int, fps: int = 30,
                zoom_in: bool = True) -> Path:
    """Langzame zoom (Ken Burns) over een stilstaand beeld -> mp4-clip zonder audio."""
    frames = max(1, round(duration * fps))
    z = "min(zoom+0.0009,1.12)" if zoom_in else "if(eq(on,0),1.12,max(zoom-0.0009,1.0))"
    vf = (f"scale={width * 2}:{height * 2},zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
          f"d={frames}:s={width}x{height}:fps={fps},format=yuv420p")
    run([require_binary("ffmpeg"), "-y", "-loglevel", "error", "-i", str(image), "-vf", vf, "-frames:v", str(frames),
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-an", str(out)])
    return out


def concat(clips: list[Path], out: Path) -> Path:
    lst = out.with_suffix(".txt")
    lst.write_text("".join(f"file '{c.resolve()}'\n" for c in clips), encoding="utf-8")
    run([require_binary("ffmpeg"), "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-c", "copy", str(out)])
    lst.unlink(missing_ok=True)
    return out


def concat_audio(parts: list[Path], out: Path) -> Path:
    lst = out.with_suffix(".txt")
    lst.write_text("".join(f"file '{p.resolve()}'\n" for p in parts), encoding="utf-8")
    run([require_binary("ffmpeg"), "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-codec:a", "libmp3lame", "-q:a", "3", str(out)])
    lst.unlink(missing_ok=True)
    return out


def _font_name(language: str) -> str:
    return "Noto Sans Arabic" if language == "ar" else "Noto Sans"


def final_mix(video: Path, audio: Path | None, subtitles: Path | None, out: Path, language: str,
              width: int, height: int) -> Path:
    """Combineert beeld + voice-over + (ingebrande) ondertitels tot een YouTube-klare H.264/AAC mp4."""
    cmd = [require_binary("ffmpeg"), "-y", "-loglevel", "error", "-i", str(video)]
    if audio:
        cmd += ["-i", str(audio)]
    vf = "format=yuv420p"
    if subtitles:
        size = 13 if height > width else 18
        margin = 70 if height > width else 40
        style = (f"FontName={_font_name(language)},FontSize={size},PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,"
                 f"BorderStyle=3,Outline=2,Shadow=0,MarginV={margin},Alignment=2")
        esc = str(subtitles.resolve()).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
        vf = f"subtitles='{esc}':force_style='{style}',format=yuv420p"
    cmd += ["-vf", vf, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-r", "30", "-movflags", "+faststart"]
    if audio:
        cmd += ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-map", "0:v:0", "-map", "1:a:0", "-shortest"]
    cmd += [str(out)]
    run(cmd, timeout=1800)
    return out


def srt_timestamp(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_srt(segments: list[str], durations: list[float], out: Path, max_chars: int = 42) -> Path:
    """Schrijft een SRT: elke scène krijgt exact haar audioduur, verdeeld over regels naar tekstlengte."""
    lines, t, idx = [], 0.0, 1
    for seg, seg_dur in zip(segments, durations):
        chunks, line = [], ""
        for w in seg.split():
            if len(line) + len(w) + 1 > max_chars and line:
                chunks.append(line)
                line = w
            else:
                line = f"{line} {w}".strip()
        if line:
            chunks.append(line)
        total_chars = sum(len(c) for c in chunks) or 1
        start = t
        for c in chunks:
            d = seg_dur * len(c) / total_chars
            lines.append(f"{idx}\n{srt_timestamp(start)} --> {srt_timestamp(start + d)}\n{c}\n")
            start += d
            idx += 1
        t += seg_dur
    out.write_text("\n".join(lines), encoding="utf-8")
    return out
