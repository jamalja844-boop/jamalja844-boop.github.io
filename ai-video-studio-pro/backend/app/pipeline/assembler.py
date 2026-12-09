"""Video editing with FFmpeg: normalize scene clips, concatenate, mix music, subtitles, export."""

from __future__ import annotations

import math
import re
from pathlib import Path

from app.pipeline import media


def srt_time(t: float) -> str:
    t = max(0.0, t)
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    ms = int(round((s - int(s)) * 1000))
    if ms == 1000:
        s, ms = s + 1, 0
    return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{ms:03d}"


def chunk_text(text: str, max_words: int = 8) -> list[str]:
    words = text.split()
    if not words:
        return []
    chunks, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) >= max_words or re.search(r"[.!?;:]$", w) and len(cur) >= 3:
            chunks.append(" ".join(cur))
            cur = []
    if cur:
        chunks.append(" ".join(cur))
    return chunks


def _speech_clock(segments: list[dict]):
    """Map a fraction (0..1) of the spoken text to a time, walking only through Whisper's speech segments."""
    spans = [(float(s["start"]), float(s["end"])) for s in segments if float(s["end"]) > float(s["start"])]
    total = sum(e - b for b, e in spans)

    def at(frac: float) -> float:
        left = max(0.0, min(1.0, frac)) * total
        for b, e in spans:
            if left <= e - b:
                return b + left
            left -= e - b
        return spans[-1][1]

    return at if total > 0 else None


def subtitle_cues(scenes: list[dict]) -> list[tuple[float, float, str]]:
    """scenes: [{start, speech_seconds, narration, segments?}] -> cues.

    The text always comes from the known narration when there is one; Whisper segments, when available,
    only supply the timing (when speech starts, pauses, when it ends). Whisper's own text is used only for
    scenes without narration (for example a source video with its own speech). Without segments the text
    is spread over the measured length of the narration audio.
    """
    cues = []
    for sc in scenes:
        start = sc["start"]
        chunks = chunk_text(sc.get("narration", ""))
        segments = sc.get("segments") or []
        if segments and not chunks:
            for seg in segments:
                parts = chunk_text(seg["text"], 10)
                if not parts:
                    continue
                span = (seg["end"] - seg["start"]) / len(parts)
                for i, sub in enumerate(parts):
                    cues.append((start + seg["start"] + i * span, start + seg["start"] + (i + 1) * span, sub))
            continue
        if not chunks:
            continue
        total_chars = sum(len(c) for c in chunks)
        clock = _speech_clock(segments) if segments else None
        if clock is None:
            speech = sc.get("speech_seconds") or 0
            if speech <= 0:
                continue
            clock = lambda f, speech=speech: 0.15 + f * speech  # noqa: E731
        done = 0
        for c in chunks:
            a, b = clock(done / total_chars), clock((done + len(c)) / total_chars)
            cues.append((start + a, start + max(b, a + 0.3), c))
            done += len(c)
    return cues


def write_srt(cues: list[tuple[float, float, str]], path: Path) -> Path:
    lines = []
    for i, (a, b, text) in enumerate(cues, 1):
        lines += [str(i), f"{srt_time(a)} --> {srt_time(b)}", text, ""]
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


async def normalize_clip(video: Path, audio: Path | None, seconds: float, width: int, height: int, fps: int,
                         out: Path) -> Path:
    """Scale/pad to output size, conform fps, fit exactly ``seconds`` (freeze last frame if short),
    attach narration (or silence). Output: H.264 + AAC 48 kHz stereo."""
    vdur = await media.duration(video)
    pad = max(0.0, seconds - vdur + 0.1)
    vf = (f"scale={width}:{height}:force_original_aspect_ratio=decrease:flags=lanczos,"
          f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps={fps},"
          f"tpad=stop_mode=clone:stop_duration={pad:.3f},format=yuv420p")
    args = ["-i", str(video)]
    if audio:
        args += ["-i", str(audio)]
    else:
        args += ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"]
    args += ["-filter_complex", f"[0:v]{vf}[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,apad[a]",
             "-map", "[v]", "-map", "[a]", "-t", f"{seconds:.3f}",
             "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", str(fps),
             "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(out)]
    await media.ffmpeg(*args)
    return out


async def concat_clips(clips: list[Path], out: Path) -> Path:
    lst = out.with_suffix(".txt")
    lst.write_text("".join(f"file '{c.resolve().as_posix()}'\n" for c in clips))
    await media.ffmpeg("-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", "-movflags", "+faststart",
                       str(out))
    return out


async def chain_clips(clips: list[Path], out: Path) -> Path:
    """Concatenate raw generated clips of one scene (possibly different codecs) by re-encoding."""
    if len(clips) == 1:
        return clips[0]
    inputs: list[str] = []
    for c in clips:
        inputs += ["-i", str(c)]
    streams = "".join(f"[{i}:v]setsar=1[v{i}];" for i in range(len(clips)))
    concat = "".join(f"[v{i}]" for i in range(len(clips))) + f"concat=n={len(clips)}:v=1:a=0[v]"
    await media.ffmpeg(*inputs, "-filter_complex", streams + concat, "-map", "[v]", "-c:v", "libx264",
                       "-crf", "16", "-preset", "veryfast", "-an", str(out))
    return out


async def last_frame(video: Path, out: Path) -> Path:
    await media.ffmpeg("-sseof", "-0.1", "-i", str(video), "-frames:v", "1", "-update", "1", str(out))
    return out


async def final_mix(video: Path, out: Path, *, music: Path | None, music_volume: float, srt: Path | None,
                    burn_subtitles: bool, target_size: tuple[int, int] | None, total_seconds: float) -> Path:
    """Add music (ducked under narration), subtitles, optional final scale (e.g. 4K), loudness normalize."""
    args = ["-i", str(video)]
    filters = []
    vchain = "[0:v]"
    vf_parts = []
    if target_size:
        vf_parts.append(f"scale={target_size[0]}:{target_size[1]}:flags=lanczos")
    if srt and burn_subtitles:
        style = "FontName=DejaVu Sans,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=1,Outline=2,Shadow=0,MarginV=40"
        path = srt.resolve().as_posix().replace(":", "\\:").replace("'", "\\'")
        vf_parts.append(f"subtitles='{path}':force_style='{style}'")
    if vf_parts:
        filters.append(f"{vchain}{','.join(vf_parts)}[v]")
        vmap = "[v]"
    else:
        vmap = "0:v"
    if music:
        args += ["-stream_loop", "-1", "-i", str(music)]
        fade_start = max(0.0, total_seconds - 3)
        filters.append(
            f"[1:a]aresample=48000,aformat=channel_layouts=stereo,volume={music_volume},"
            f"atrim=0:{total_seconds:.3f},afade=t=out:st={fade_start:.3f}:d=3[m];"
            "[0:a]asplit=2[voice][sc];"
            "[m][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[duck];"
            "[voice][duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[a]"
        )
    else:
        filters.append("[0:a]loudnorm=I=-16:TP=-1.5:LRA=11[a]")
    soft_subs = bool(srt and not burn_subtitles)
    if soft_subs:
        args += ["-i", str(srt)]
    args += ["-filter_complex", ";".join(filters), "-map", vmap, "-map", "[a]"]
    if soft_subs:
        args += ["-map", f"{2 if music else 1}:s", "-c:s", "mov_text"]
    vcodec = ["-c:v", "copy"] if vmap == "0:v" else ["-c:v", "libx264", "-preset", "medium", "-crf", "18"]
    args += [*vcodec, "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart",
             "-t", f"{total_seconds:.3f}", str(out)]
    await media.ffmpeg(*args, timeout=6 * 3600)
    return out


def clips_needed(seconds: float, max_clip: float) -> int:
    return max(1, math.ceil(seconds / max(1.0, max_clip)))
