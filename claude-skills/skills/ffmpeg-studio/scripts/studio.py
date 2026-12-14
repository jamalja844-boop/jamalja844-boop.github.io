#!/usr/bin/env python3
"""
studio.py - FFmpeg Studio CLI (alleen Python-standaardbibliotheek + ffmpeg/ffprobe).

Subcommando's:
  probe        Technische info van een mediabestand (JSON)
  photo2video  Eén foto -> bewegende video (zoom, pan, ken-burns) - lokale camerabeweging
  parallax     2.5D-parallax: achtergrond + vrijstaande voorgrond-PNG op verschillende snelheden
  slideshow    Meerdere foto's -> één reclamefilm met overgangen (+ optioneel muziek/voice-over/titels)
  mix          Voice-over + achtergrondmuziek mixen (ducking + loudness-normalisatie)
  voiceclean   Voice-over opschonen (ruisonderdrukking, highpass, loudnorm)
  reframe      Beeldverhouding wijzigen: 16:9 / 9:16 / 1:1 (crop, blur-fill of pad)
  export       Exporteren naar Full HD / 4K / ProRes-master / web / live-loop
  compress     Comprimeren naar een doelgrootte in MB (two-pass)
  loop         Naadloze loop maken + optioneel lange versie voor YouTube Live / OBS
  concat       Clips achter elkaar plakken (genormaliseerd)
  burnsubs     Ondertitels (SRT/ASS) inbranden via libass (ondersteunt Arabisch/RTL)
  title        Titel/CTA-tekst als ASS-overlay toevoegen
  thumbnail    Stilstaand beeld exporteren
  gif          Geoptimaliseerde GIF maken

Elk commando: --help voor opties. Exitcodes: 0 = ok, 1 = gebruikersfout, 2 = ffmpeg-fout.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SIZES = {
    ("16:9", 1080): (1920, 1080), ("16:9", 2160): (3840, 2160), ("16:9", 720): (1280, 720),
    ("9:16", 1080): (1080, 1920), ("9:16", 2160): (2160, 3840), ("9:16", 720): (720, 1280),
    ("1:1", 1080): (1080, 1080), ("1:1", 2160): (2160, 2160), ("1:1", 720): (720, 720),
    ("4:5", 1080): (1080, 1350), ("4:5", 2160): (2160, 2700), ("4:5", 720): (720, 900),
}
MOTIONS = ["zoom-in", "zoom-out", "pan-left", "pan-right", "pan-up", "pan-down", "ken-burns", "static"]
TRANSITIONS = ["fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "slideup",
               "slidedown", "circleopen", "circleclose", "radial", "smoothleft", "smoothright",
               "fadeblack", "fadewhite", "zoomin", "hblur", "pixelize", "distance"]


VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi"}
LOGO_POS = {"tr": "W-w-{m}:{m}", "tl": "{m}:{m}", "br": "W-w-{m}:H-h-{m}", "bl": "{m}:H-h-{m}", "center": "(W-w)/2:(H-h)/2"}
# Richtwaarden per platform (stand eind 2026; controleer actuele regels van het platform).
PLATFORMS = {
    "youtube":   {"aspect": "16:9", "res": 1080, "max": None, "label": "YouTube (horizontaal, 4K mogelijk)"},
    "shorts":    {"aspect": "9:16", "res": 1080, "max": 180,  "label": "YouTube Shorts"},
    "tiktok":    {"aspect": "9:16", "res": 1080, "max": 600,  "label": "TikTok"},
    "reels":     {"aspect": "9:16", "res": 1080, "max": 180,  "label": "Instagram Reels"},
    "instagram": {"aspect": "4:5",  "res": 1080, "max": 60,   "label": "Instagram feed"},
    "facebook":  {"aspect": "1:1",  "res": 1080, "max": 240,  "label": "Facebook feed"},
    "linkedin":  {"aspect": "1:1",  "res": 1080, "max": 600,  "label": "LinkedIn"},
    "web":       {"aspect": "16:9", "res": 1080, "max": None, "label": "Website (klein bestand, faststart)"},
}


class StudioError(Exception):
    pass


# ----------------------------------------------------------------------------- helpers
def need(tool: str) -> str:
    path = shutil.which(tool)
    if not path:
        raise StudioError(f"'{tool}' niet gevonden. Installeer FFmpeg: https://ffmpeg.org/download.html "
                          f"(macOS: brew install ffmpeg, Windows: winget install Gyan.FFmpeg, Linux: apt install ffmpeg)")
    return path


def exists(p: str | Path) -> Path:
    path = Path(p)
    if not path.is_file():
        raise StudioError(f"Bestand niet gevonden: {p}")
    return path


def run(cmd: list[str], quiet: bool = True) -> str:
    """Voer ffmpeg/ffprobe uit zonder shell (geen injectie mogelijk)."""
    if os.environ.get("STUDIO_DEBUG"):
        print("+", " ".join(cmd), file=sys.stderr)
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        tail = "\n".join(proc.stderr.strip().splitlines()[-15:])
        raise subprocess.CalledProcessError(proc.returncode, cmd[0], output=proc.stdout, stderr=tail)
    if not quiet:
        print(proc.stderr[-2000:], file=sys.stderr)
    return proc.stdout + proc.stderr


def ff(*args: str) -> list[str]:
    return [need("ffmpeg"), "-hide_banner", "-y", "-loglevel", "error", *args]


def size_for(aspect: str, res: int) -> tuple[int, int]:
    if (aspect, res) not in SIZES:
        raise StudioError(f"Onbekende combinatie aspect={aspect} res={res}. Kies uit 16:9, 9:16, 1:1, 4:5 en 720/1080/2160.")
    return SIZES[(aspect, res)]


def probe(path: str | Path) -> dict:
    out = subprocess.run([need("ffprobe"), "-v", "error", "-print_format", "json", "-show_format",
                          "-show_streams", str(path)], capture_output=True, text=True)
    if out.returncode != 0:
        raise StudioError(f"ffprobe kan '{path}' niet lezen: {out.stderr.strip()[:300]}")
    data = json.loads(out.stdout)
    v = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    fps = None
    if v and v.get("avg_frame_rate", "0/0") != "0/0":
        n, d = v["avg_frame_rate"].split("/")
        fps = round(float(n) / float(d), 3) if float(d) else None
    return {
        "file": str(path),
        "duration": float(data.get("format", {}).get("duration", 0) or 0),
        "size_bytes": int(data.get("format", {}).get("size", 0) or 0),
        "video": None if not v else {"codec": v.get("codec_name"), "width": v.get("width"),
                                     "height": v.get("height"), "fps": fps, "pix_fmt": v.get("pix_fmt")},
        "audio": None if not a else {"codec": a.get("codec_name"), "sample_rate": int(a.get("sample_rate", 0)),
                                     "channels": a.get("channels")},
    }


def enc_args(crf: int = 18, preset: str = "medium", fps: int | None = None) -> list[str]:
    args = ["-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p",
            "-profile:v", "high", "-movflags", "+faststart"]
    if fps:
        args += ["-r", str(fps)]
    return args


def ease(p: str, kind: str = "smooth") -> str:
    if kind == "linear":
        return p
    return f"({p}*{p}*(3-2*{p}))"  # smoothstep: zachte start en landing


def esc_filter_path(p: str | Path) -> str:
    # pad veilig maken voor gebruik binnen een filtergraph (subtitles=...)
    s = str(Path(p).resolve()).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")
    return s


# ----------------------------------------------------------------------------- core ops
def photo_clip(image: str, out: str, dur: float, w: int, h: int, fps: int, motion: str,
               zoom: float = 1.18, crf: int = 18, preset: str = "medium", easing: str = "smooth") -> None:
    exists(image)
    if motion not in MOTIONS:
        raise StudioError(f"Onbekende beweging '{motion}'. Kies uit: {', '.join(MOTIONS)}")
    n = max(2, round(dur * fps))
    k = 4 if w * h <= 1920 * 1080 else 2  # oversampling tegen trillende zoompan
    W, H = w * k, h * k
    p = f"(on/{n - 1})"
    e = ease(p, easing)
    zc = f"{zoom:.4f}"
    cx, cy = "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"
    if motion == "zoom-in":
        z, x, y = f"1+{zoom - 1:.4f}*{e}", cx, cy
    elif motion == "zoom-out":
        z, x, y = f"{zc}-{zoom - 1:.4f}*{e}", cx, cy
    elif motion == "pan-right":
        z, x, y = zc, f"(iw-iw/zoom)*{e}", cy
    elif motion == "pan-left":
        z, x, y = zc, f"(iw-iw/zoom)*(1-{e})", cy
    elif motion == "pan-down":
        z, x, y = zc, cx, f"(ih-ih/zoom)*{e}"
    elif motion == "pan-up":
        z, x, y = zc, cx, f"(ih-ih/zoom)*(1-{e})"
    elif motion == "ken-burns":
        z = f"1+{zoom - 1:.4f}*{e}"
        x, y = f"(iw-iw/zoom)*(0.5+0.3*{e})", f"(ih-ih/zoom)*(0.5-0.2*{e})"
    else:  # static
        z, x, y = "1", "0", "0"
    vf = (f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},setsar=1,"
          f"zoompan=z='{z}':x='{x}':y='{y}':d={n}:s={w}x{h}:fps={fps},format=yuv420p")
    run(ff("-i", image, "-vf", vf, "-frames:v", str(n), "-an", *enc_args(crf, preset), out))


def video_clip(src: str, out: str, dur: float, w: int, h: int, fps: int, start: float = 0.0,
               crf: int = 14, preset: str = "veryfast") -> None:
    """Eigen videofragment: beeldvullend schalen/croppen, vaste fps, exact `dur` lang (laatste frame vastgehouden indien korter)."""
    exists(src)
    vf = (f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1,fps={fps},"
          f"tpad=stop_mode=clone:stop_duration={dur:.3f},format=yuv420p")
    run(ff("-ss", f"{start:.3f}", "-i", src, "-t", f"{dur:.3f}", "-vf", vf, "-an", *enc_args(crf, preset), out))


def is_video(path: str) -> bool:
    return Path(path).suffix.lower() in VIDEO_EXT


def overlay_logo(video: str, logo: str, out: str, pos: str = "tr", size: float = 0.12, opacity: float = 0.9,
                 crf: int = 18) -> None:
    """Logo (PNG/SVG-render met transparantie) als huisstijl-watermerk over de hele video."""
    exists(logo)
    info = probe(video)
    w, h = info["video"]["width"], info["video"]["height"]
    lw = max(16, int(min(w, h) * size * (1.6 if w > h else 1.0)))
    m = int(min(w, h) * 0.04)
    xy = LOGO_POS[pos].format(m=m)
    flt = (f"[1:v]scale={lw}:-1:flags=lanczos,format=rgba,colorchannelmixer=aa={opacity}[lg];"
           f"[0:v][lg]overlay={xy}:format=auto:shortest=1,format=yuv420p[v]")
    has_audio = info["audio"] is not None
    run(ff("-i", video, "-loop", "1", "-i", logo, "-filter_complex", flt, "-map", "[v]",
           *(["-map", "0:a", "-c:a", "copy"] if has_audio else []), "-shortest", *enc_args(crf), out))


def parallax_clip(bg: str, fg: str, out: str, dur: float, w: int, h: int, fps: int,
                  fg_scale: float = 0.85, strength: float = 0.06, crf: int = 18) -> None:
    exists(bg); exists(fg)
    with tempfile.TemporaryDirectory() as td:
        bgclip = str(Path(td) / "bg.mp4")
        photo_clip(bg, bgclip, dur, w, h, fps, "pan-left", zoom=1.12, crf=12, preset="veryfast")
        amp = w * strength
        fh = int(h * fg_scale) // 2 * 2
        flt = (f"[1:v]scale=-2:{fh}:flags=lanczos,format=rgba[fg];"
               f"[0:v][fg]overlay=x='(W-w)/2+{amp:.1f}*(t/{dur})-{amp / 2:.1f}':y='H-h':shortest=1,format=yuv420p[v]")
        run(ff("-i", bgclip, "-loop", "1", "-framerate", str(fps), "-i", fg, "-filter_complex", flt,
               "-map", "[v]", "-t", f"{dur}", *enc_args(crf), out))


def xfade_chain(clips: list[str], durs: list[float], out: str, transition: str, tdur: float,
                fps: int, crf: int = 18) -> float:
    if transition not in TRANSITIONS:
        raise StudioError(f"Onbekende overgang '{transition}'. Kies uit: {', '.join(TRANSITIONS)}")
    if len(clips) == 1:
        shutil.copyfile(clips[0], out)
        return durs[0]
    inputs: list[str] = []
    for c in clips:
        inputs += ["-i", c]
    parts, prev, offset = [], "[0:v]", 0.0
    for i in range(1, len(clips)):
        offset += durs[i - 1] - tdur
        lbl = f"[x{i}]" if i < len(clips) - 1 else "[v]"
        parts.append(f"{prev}[{i}:v]xfade=transition={transition}:duration={tdur}:offset={offset:.3f}{lbl}")
        prev = lbl
    run(ff(*inputs, "-filter_complex", ";".join(parts), "-map", "[v]", *enc_args(crf, fps=fps), out))
    return sum(durs) - tdur * (len(clips) - 1)


def mix_audio(video: str, out: str, voice: str | None, music: str | None, music_db: float = -18.0,
              lufs: float = -14.0, duck: bool = True, fade_out: float = 2.0) -> None:
    exists(video)
    info = probe(video)
    dur = info["duration"]
    if not voice and not music:
        raise StudioError("Geef minstens --voice of --music op.")
    args = ["-i", video]
    idx = 1
    chains, mixins = [], []
    vi = mi = None
    if voice:
        exists(voice); args += ["-i", voice]; vi = idx; idx += 1
    if music:
        exists(music); args += ["-stream_loop", "-1", "-i", music]; mi = idx; idx += 1
    if vi is not None:
        chains.append(f"[{vi}:a]aresample=48000,aformat=channel_layouts=stereo,highpass=f=70,"
                      f"loudnorm=I=-16:TP=-1.5:LRA=11[vo]")
        if mi is not None and duck:
            chains.append("[vo]asplit=2[vo1][vosc]")
            mixins.append("[vo1]")
        else:
            mixins.append("[vo]")
    if mi is not None:
        fo_start = max(0.0, dur - fade_out)
        chains.append(f"[{mi}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{dur:.3f},"
                      f"volume={music_db}dB,afade=t=in:d=1,afade=t=out:st={fo_start:.3f}:d={fade_out}[mu]")
        if vi is not None and duck:
            chains.append("[mu][vosc]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[mud]")
            mixins.append("[mud]")
        else:
            mixins.append("[mu]")
    if len(mixins) > 1:
        chains.append(f"{''.join(mixins)}amix=inputs={len(mixins)}:duration=first:normalize=0[pre]")
    else:
        chains.append(f"{mixins[0]}anull[pre]")
    chains.append(f"[pre]loudnorm=I={lufs}:TP=-1.5:LRA=11,aresample=48000[a]")
    run(ff(*args, "-filter_complex", ";".join(chains), "-map", "0:v", "-map", "[a]", "-c:v", "copy",
           "-c:a", "aac", "-b:a", "192k", "-t", f"{dur:.3f}", "-movflags", "+faststart", out))


def ass_header(w: int, h: int, font: str = "Noto Sans", size: int | None = None) -> str:
    size = size or max(24, int(h * 0.055))
    return f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Title,{font},{int(size * 1.6)},&H00FFFFFF,&H000000FF,&H64000000,&H00000000,1,0,0,0,100,100,0,0,1,3,2,5,60,60,60,1
Style: CTA,{font},{size},&H00FFFFFF,&H000000FF,&H00000000,&HB4000000,1,0,0,0,100,100,0,0,3,18,0,2,60,60,{int(h * 0.08)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def ts_ass(t: float) -> str:
    hh = int(t // 3600); mm = int(t % 3600 // 60); ss = t % 60
    return f"{hh}:{mm:02d}:{ss:05.2f}"


def burn_ass(video: str, ass: str, out: str, crf: int = 18) -> None:
    run(ff("-i", video, "-vf", f"subtitles='{esc_filter_path(ass)}'", *enc_args(crf), "-c:a", "copy", out))


# ----------------------------------------------------------------------------- commands
def cmd_probe(a):
    print(json.dumps(probe(exists(a.input)), indent=2, ensure_ascii=False))


def cmd_photo2video(a):
    w, h = size_for(a.aspect, a.res)
    photo_clip(a.image, a.out, a.duration, w, h, a.fps, a.motion, a.zoom, a.crf, a.preset, a.easing)
    print(f"OK {a.out} ({w}x{h}, {a.duration}s, {a.motion})")


def cmd_parallax(a):
    w, h = size_for(a.aspect, a.res)
    parallax_clip(a.bg, a.fg, a.out, a.duration, w, h, a.fps, a.fg_scale, a.strength, a.crf)
    print(f"OK {a.out}")


def cmd_slideshow(a):
    w, h = size_for(a.aspect, a.res)
    if getattr(a, "platform", None):
        pf = PLATFORMS[a.platform]
        a.aspect, a.res = pf["aspect"], a.res if a.res != 1080 else pf["res"]
        w, h = size_for(a.aspect, a.res)
        if pf["max"] and a.total and a.total > pf["max"]:
            print(f"  ! {pf['label']}: {a.total:.0f}s is langer dan de richtwaarde {pf['max']}s", file=sys.stderr)
    imgs = [str(exists(i)) for i in a.images]
    n = len(imgs)
    if a.total:
        per = (a.total + a.tdur * (n - 1)) / n
    else:
        per = a.per
    if per <= a.tdur:
        raise StudioError(f"Duur per foto ({per:.2f}s) moet groter zijn dan de overgang ({a.tdur}s).")
    motions = a.motions.split(",") if a.motions else ["zoom-in", "pan-right", "zoom-out", "pan-left", "ken-burns", "pan-up"]
    with tempfile.TemporaryDirectory() as td:
        clips = []
        for i, img in enumerate(imgs):
            c = str(Path(td) / f"c{i:03d}.mp4")
            if is_video(img):
                video_clip(img, c, per, w, h, a.fps)
            else:
                photo_clip(img, c, per, w, h, a.fps, motions[i % len(motions)], a.zoom, crf=14, preset="veryfast")
            clips.append(c)
            print(f"  clip {i + 1}/{n} klaar", file=sys.stderr)
        base = str(Path(td) / "base.mp4")
        total = xfade_chain(clips, [per] * n, base, a.transition, a.tdur, a.fps, a.crf)
        cur = base
        if a.title or a.cta:
            ass = Path(td) / "titles.ass"
            body = ass_header(w, h, a.font)
            if a.title:
                body += (f"Dialogue: 0,{ts_ass(0.3)},{ts_ass(min(3.5, total))},Title,,0,0,0,,"
                         f"{{\\fad(400,400)}}{a.title}\n")
            if a.cta:
                body += (f"Dialogue: 0,{ts_ass(max(0, total - 3.5))},{ts_ass(total)},CTA,,0,0,0,,"
                         f"{{\\fad(300,0)}}{a.cta}\n")
            ass.write_text(body, encoding="utf-8")
            titled = str(Path(td) / "titled.mp4")
            burn_ass(cur, str(ass), titled, a.crf)
            cur = titled
        if a.logo:
            logod = str(Path(td) / "logo.mp4")
            overlay_logo(cur, a.logo, logod, a.logo_pos, a.logo_size, crf=a.crf)
            cur = logod
        if a.voice or a.music:
            mix_audio(cur, a.out, a.voice, a.music, a.music_db, a.lufs)
        else:
            shutil.copyfile(cur, a.out)
    nv = sum(is_video(i) for i in imgs)
    print(f"OK {a.out} ({w}x{h}, {total:.2f}s, {n - nv} foto's + {nv} videoclips, overgang={a.transition})")


def cmd_mix(a):
    mix_audio(a.video, a.out, a.voice, a.music, a.music_db, a.lufs, not a.no_duck, a.fade_out)
    print(f"OK {a.out}")


def cmd_voiceclean(a):
    exists(a.input)
    af = "highpass=f=80,lowpass=f=14000,afftdn=nf=-25,acompressor=threshold=-20dB:ratio=3:attack=5:release=120,loudnorm=I=-16:TP=-1.5:LRA=11"
    run(ff("-i", a.input, "-vn", "-af", af, "-ar", "48000", a.out))
    print(f"OK {a.out}")


def cmd_reframe(a):
    exists(a.input)
    w, h = size_for(a.aspect, a.res)
    if a.mode == "crop":
        flt = f"[0:v]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1[v]"
    elif a.mode == "pad":
        flt = (f"[0:v]scale={w}:{h}:force_original_aspect_ratio=decrease,"
               f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[v]")
    else:
        flt = (f"[0:v]split=2[a][b];[a]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
               f"boxblur=24:4,eq=brightness=-0.06[bg];[b]scale={w}:{h}:force_original_aspect_ratio=decrease[fg];"
               f"[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]")
    has_audio = probe(a.input)["audio"] is not None
    run(ff("-i", a.input, "-filter_complex", flt, "-map", "[v]", *(["-map", "0:a", "-c:a", "copy"] if has_audio else []),
           *enc_args(a.crf), a.out))
    print(f"OK {a.out} ({w}x{h}, mode={a.mode})")


def cmd_export(a):
    exists(a.input)
    info = probe(a.input)
    fps = a.fps or (round(info["video"]["fps"]) if info["video"] and info["video"]["fps"] else 30)
    if a.platform:
        pf = PLATFORMS[a.platform]
        a.aspect = pf["aspect"]
        if a.platform == "web":
            a.preset = "web"
        if pf["max"] and info["duration"] > pf["max"]:
            print(f"  ! {pf['label']}: video ({info['duration']:.0f}s) is langer dan de richtwaarde {pf['max']}s", file=sys.stderr)
    w, h = size_for(a.aspect, a.res)
    scale = (f"scale={w}:{h}:force_original_aspect_ratio=decrease:flags=lanczos,"
             f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1")
    has_audio = info["audio"] is not None
    aud = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"] if has_audio else ["-an"]
    if a.preset == "master":
        out_args = ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le",
                    *(["-c:a", "pcm_s16le"] if has_audio else ["-an"])]
    elif a.preset == "web":
        out_args = enc_args(26, "slow", fps) + aud
    elif a.preset == "live-loop":
        kbps = 13000 if h >= 2160 or w >= 2160 else 6000
        out_args = ["-c:v", "libx264", "-preset", "medium", "-b:v", f"{kbps}k", "-maxrate", f"{kbps}k",
                    "-bufsize", f"{kbps * 2}k", "-g", str(fps * 2), "-keyint_min", str(fps * 2), "-sc_threshold", "0",
                    "-pix_fmt", "yuv420p", "-r", str(fps), "-movflags", "+faststart"] + aud
    elif a.preset == "hevc":
        out_args = ["-c:v", "libx265", "-crf", "20", "-preset", "medium", "-tag:v", "hvc1",
                    "-pix_fmt", "yuv420p", "-r", str(fps), "-movflags", "+faststart"] + aud
    else:  # social / youtube: hoge kwaliteit H.264
        out_args = enc_args(a.crf, "slow" if a.slow else "medium", fps) + aud
    run(ff("-i", a.input, "-vf", scale, *out_args, a.out))
    print(f"OK {a.out} ({w}x{h}@{fps}, preset={a.preset})")


def cmd_compress(a):
    exists(a.input)
    info = probe(a.input)
    dur = info["duration"]
    if dur <= 0:
        raise StudioError("Kan duur niet bepalen.")
    audio_k = 128 if info["audio"] else 0
    total_k = a.target_mb * 8192 / dur
    video_k = int(total_k - audio_k - 30)
    if video_k < 150:
        raise StudioError(f"Doelgrootte {a.target_mb} MB is te klein voor {dur:.0f}s video (zou {video_k} kbps geven).")
    with tempfile.TemporaryDirectory() as td:
        log = str(Path(td) / "pass")
        run(ff("-i", a.input, "-c:v", "libx264", "-b:v", f"{video_k}k", "-preset", "slow", "-pass", "1",
               "-passlogfile", log, "-an", "-f", "mp4", os.devnull))
        run(ff("-i", a.input, "-c:v", "libx264", "-b:v", f"{video_k}k", "-preset", "slow", "-pass", "2",
               "-passlogfile", log, "-pix_fmt", "yuv420p", *(["-c:a", "aac", "-b:a", "128k"] if audio_k else ["-an"]),
               "-movflags", "+faststart", a.out))
    mb = Path(a.out).stat().st_size / 1048576
    print(f"OK {a.out} ({mb:.2f} MB, doel {a.target_mb} MB, video {video_k} kbps)")


def cmd_loop(a):
    exists(a.input)
    info = probe(a.input)
    d, t = info["duration"], a.crossfade
    if d <= 2 * t:
        raise StudioError(f"Video ({d:.2f}s) moet langer zijn dan 2x crossfade ({2 * t}s).")
    fps = round(info["video"]["fps"] or 30)
    has_audio = info["audio"] is not None
    flt = (f"[0:v]split=2[va][vb];[va]trim=0:{t},setpts=PTS-STARTPTS[head];"
           f"[vb]trim={t}:{d},setpts=PTS-STARTPTS[body];"
           f"[body][head]xfade=transition=fade:duration={t}:offset={d - 2 * t:.3f},format=yuv420p[v]")
    maps = ["-map", "[v]"]
    if has_audio:
        flt += (f";[0:a]asplit=2[aa][ab];[aa]atrim=0:{t},asetpts=PTS-STARTPTS[ahead];"
                f"[ab]atrim={t}:{d},asetpts=PTS-STARTPTS[abody];[abody][ahead]acrossfade=d={t}:c1=tri:c2=tri[a]")
        maps += ["-map", "[a]", "-c:a", "aac", "-b:a", "192k"]
    single = a.out if not (a.repeat or a.hours) else str(Path(a.out).with_suffix(".loop1.mp4"))
    run(ff("-i", a.input, "-filter_complex", flt, *maps, "-c:v", "libx264", "-crf", str(a.crf), "-preset", "medium",
           "-g", str(fps * 2), "-keyint_min", str(fps * 2), "-sc_threshold", "0", "-pix_fmt", "yuv420p",
           "-movflags", "+faststart", single))
    if a.repeat or a.hours:
        loop_d = probe(single)["duration"]
        reps = a.repeat or max(1, math.ceil(a.hours * 3600 / loop_d))
        run(ff("-stream_loop", str(reps - 1), "-i", single, "-c", "copy", "-movflags", "+faststart", a.out))
        print(f"OK {a.out} ({reps}x herhaald, ~{reps * loop_d / 60:.1f} min) + losse loop: {single}")
    else:
        print(f"OK {a.out} (naadloze loop, {d - t:.2f}s). Tip: in OBS 'Media Source' -> 'Loop' aanvinken.")


def cmd_concat(a):
    files = [str(exists(f)) for f in a.inputs]
    w, h = size_for(a.aspect, a.res)
    inputs, parts = [], []
    all_audio = all(probe(f)["audio"] for f in files)
    for i, f in enumerate(files):
        inputs += ["-i", f]
        parts.append(f"[{i}:v]scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,"
                     f"setsar=1,fps={a.fps},format=yuv420p[v{i}]")
        if all_audio:
            parts.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo[a{i}]")
    seq = "".join(f"[v{i}]" + (f"[a{i}]" if all_audio else "") for i in range(len(files)))
    parts.append(f"{seq}concat=n={len(files)}:v=1:a={1 if all_audio else 0}[v]" + ("[a]" if all_audio else ""))
    maps = ["-map", "[v]"] + (["-map", "[a]", "-c:a", "aac", "-b:a", "192k"] if all_audio else [])
    run(ff(*inputs, "-filter_complex", ";".join(parts), *maps, *enc_args(a.crf), a.out))
    print(f"OK {a.out}")


def srt_to_ass(srt: str, ass: str, w: int, h: int, font: str, size: int | None = None) -> None:
    """SRT -> ASS met PlayRes = videoresolutie, zodat maten in echte pixels kloppen (ook 9:16)."""
    import re
    vertical = h > w
    fs = size or int((w * 0.062) if vertical else (h * 0.048))
    margin = int(h * (0.20 if vertical else 0.06))
    text = Path(srt).read_text(encoding="utf-8-sig")
    rtl_font = "Noto Naskh Arabic" if re.search(r"[\u0600-\u06FF]", text) else font
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{rtl_font},{fs},&H00FFFFFF,&H000000FF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,{max(2, fs // 14)},{max(1, fs // 28)},2,{int(w * 0.06)},{int(w * 0.06)},{margin},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ts = re.compile(r"(\d+):(\d\d):(\d\d)[,.](\d{3})")
    events = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = block.splitlines()
        ti = next((i for i, l in enumerate(lines) if "-->" in l), None)
        if ti is None:
            continue
        t = ts.findall(lines[ti])
        if len(t) < 2:
            continue
        st, en = [int(a) * 3600 + int(b) * 60 + int(c) + int(d) / 1000 for a, b, c, d in t[:2]]
        body = "\\N".join(l.strip().replace("{", "(").replace("}", ")") for l in lines[ti + 1:] if l.strip())
        body = re.sub(r"</?[a-z][^>]*>", "", body)
        events.append(f"Dialogue: 0,{ts_ass(st)},{ts_ass(en)},Default,,0,0,0,,{body}")
    Path(ass).write_text(head + "\n".join(events) + "\n", encoding="utf-8")


def cmd_burnsubs(a):
    exists(a.input); exists(a.subs)
    info = probe(a.input)
    w, h = info["video"]["width"], info["video"]["height"]
    has_audio = info["audio"] is not None
    with tempfile.TemporaryDirectory() as td:
        subs = a.subs
        if not a.subs.lower().endswith(".ass"):
            subs = str(Path(td) / "subs.ass")
            srt_to_ass(a.subs, subs, w, h, a.font, a.size)
        # Controleer vooraf of er cues binnen de videoduur vallen
        import re
        cues = []
        for m in re.finditer(r"Dialogue: \d+,(\d+):(\d\d):(\d\d\.\d+),(\d+):(\d\d):(\d\d\.\d+)", Path(subs).read_text(encoding="utf-8")):
            t0 = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]); t1 = int(m[4]) * 3600 + int(m[5]) * 60 + float(m[6])
            if t0 < info["duration"] - 0.05:
                cues.append((t0, min(t1, info["duration"])))
        if not cues:
            raise StudioError(f"geen enkele ondertitel valt binnen de videoduur ({info['duration']:.1f} s). "
                              "Controleer de tijdcodes (verschuiven: srt_tools.py shift).")
        vf = f"subtitles='{esc_filter_path(subs)}'"
        run(ff("-i", a.input, "-vf", vf, *enc_args(a.crf), *(["-c:a", "copy"] if has_audio else []), a.out))
        # Zelfcontrole: is er op het midden van de eerste cue echt tekst in beeld gekomen?
        t0, t1 = cues[0]
        mid = (t0 + t1) / 2
        r = subprocess.run([need("ffmpeg"), "-hide_banner", "-ss", f"{mid:.2f}", "-i", a.input, "-ss", f"{mid:.2f}", "-i", a.out,
                            "-frames:v", "1", "-lavfi", "[0:v][1:v]psnr", "-f", "null", "-"], capture_output=True, text=True)
        pm = re.search(r"average:(inf|[\d.]+)", r.stderr)
        if pm and (pm[1] == "inf" or float(pm[1]) > 60):
            raise StudioError("ondertitels lijken niet zichtbaar in de video (frame ongewijzigd na inbranden). "
                              "Controleer font, marges en tijdcodes.")
    print(f"OK {a.out}")


def cmd_title(a):
    exists(a.input)
    info = probe(a.input)
    w, h, d = info["video"]["width"], info["video"]["height"], info["duration"]
    with tempfile.TemporaryDirectory() as td:
        ass = Path(td) / "t.ass"
        end = min(d, a.start + a.duration)
        style = "CTA" if a.style == "cta" else "Title"
        ass.write_text(ass_header(w, h, a.font) +
                       f"Dialogue: 0,{ts_ass(a.start)},{ts_ass(end)},{style},,0,0,0,,{{\\fad(400,400)}}{a.text}\n",
                       encoding="utf-8")
        burn_ass(a.input, str(ass), a.out, a.crf)
    print(f"OK {a.out}")


def cmd_logo(a):
    exists(a.input)
    overlay_logo(a.input, a.logo, a.out, a.pos, a.size, a.opacity, a.crf)
    print(f"OK {a.out} (logo {a.pos}, {a.size:.0%})")


def cmd_trim(a):
    exists(a.input)
    if a.end is not None and a.end <= a.start:
        raise StudioError("--end moet na --start liggen")
    dur = ["-t", f"{a.end - a.start:.3f}"] if a.end is not None else []
    has_audio = probe(a.input)["audio"] is not None
    run(ff("-ss", f"{a.start:.3f}", "-i", a.input, *dur, *enc_args(a.crf),
           *(["-c:a", "aac", "-b:a", "192k"] if has_audio else ["-an"]), a.out))
    print(f"OK {a.out}")


def cmd_preview(a):
    """Snelle, kleine voorbeeldversie (480p, ultrafast) om lokaal te bekijken voordat de definitieve export loopt."""
    exists(a.input)
    has_audio = probe(a.input)["audio"] is not None
    run(ff("-i", a.input, "-vf", "scale=-2:480:flags=bilinear", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30",
           "-pix_fmt", "yuv420p", *(["-c:a", "aac", "-b:a", "96k"] if has_audio else ["-an"]), "-movflags", "+faststart", a.out))
    print(f"OK {a.out} (preview 480p) — open lokaal, bijv. met: ffplay {a.out}")


def cmd_platforms(a):
    for k, v in PLATFORMS.items():
        mx = f"max ~{v['max']}s" if v["max"] else "geen vaste limiet"
        print(f"{k:10} {v['aspect']:5} {v['res']}p  {mx:18} {v['label']}")


def cmd_thumbnail(a):
    exists(a.input)
    run(ff("-ss", str(a.at), "-i", a.input, "-frames:v", "1", "-q:v", "2", a.out))
    print(f"OK {a.out}")


def cmd_gif(a):
    exists(a.input)
    flt = (f"fps={a.fps},scale={a.width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];"
           f"[s1][p]paletteuse=dither=bayer:bayer_scale=4")
    run(ff("-i", a.input, "-filter_complex", flt, "-loop", "0", a.out))
    print(f"OK {a.out}")


# ----------------------------------------------------------------------------- CLI
def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="studio.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp, aspect=True):
        if aspect:
            sp.add_argument("--aspect", default="16:9", choices=["16:9", "9:16", "1:1", "4:5"])
            sp.add_argument("--res", type=int, default=1080, choices=[720, 1080, 2160], help="1080 = Full HD, 2160 = 4K")
        sp.add_argument("--crf", type=int, default=18, help="kwaliteit (lager = beter, 16-23 aanbevolen)")

    s = sub.add_parser("probe"); s.add_argument("input"); s.set_defaults(fn=cmd_probe)

    s = sub.add_parser("photo2video", help="foto -> video met camerabeweging")
    s.add_argument("image"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--duration", type=float, default=6); s.add_argument("--fps", type=int, default=30)
    s.add_argument("--motion", default="ken-burns", choices=MOTIONS); s.add_argument("--zoom", type=float, default=1.18)
    s.add_argument("--easing", default="smooth", choices=["smooth", "linear"]); s.add_argument("--preset", default="medium")
    common(s); s.set_defaults(fn=cmd_photo2video)

    s = sub.add_parser("parallax", help="achtergrond + voorgrond-PNG parallax")
    s.add_argument("--bg", required=True); s.add_argument("--fg", required=True); s.add_argument("-o", "--out", required=True)
    s.add_argument("--duration", type=float, default=6); s.add_argument("--fps", type=int, default=30)
    s.add_argument("--fg-scale", type=float, default=0.85); s.add_argument("--strength", type=float, default=0.06)
    common(s); s.set_defaults(fn=cmd_parallax)

    s = sub.add_parser("slideshow", help="meerdere foto's -> reclamefilm")
    s.add_argument("images", nargs="+"); s.add_argument("-o", "--out", required=True)
    g = s.add_mutually_exclusive_group(); g.add_argument("--per", type=float, default=4.0, help="seconden per foto")
    g.add_argument("--total", type=float, help="totale duur in seconden (bijv. 15, 30, 60)")
    s.add_argument("--transition", default="fade", choices=TRANSITIONS); s.add_argument("--tdur", type=float, default=0.8)
    s.add_argument("--motions", help="komma-lijst bewegingen, cyclisch toegepast"); s.add_argument("--zoom", type=float, default=1.15)
    s.add_argument("--fps", type=int, default=30); s.add_argument("--title"); s.add_argument("--cta")
    s.add_argument("--font", default="Noto Sans"); s.add_argument("--voice"); s.add_argument("--music")
    s.add_argument("--music-db", type=float, default=-18); s.add_argument("--lufs", type=float, default=-14)
    s.add_argument("--logo", help="logo (PNG met transparantie) als huisstijl-watermerk")
    s.add_argument("--logo-pos", default="tr", choices=list(LOGO_POS)); s.add_argument("--logo-size", type=float, default=0.12)
    s.add_argument("--platform", choices=list(PLATFORMS), help="zet formaat volgens platform (zie: studio.py platforms)")
    common(s); s.set_defaults(fn=cmd_slideshow)

    s = sub.add_parser("mix", help="voice-over + muziek met ducking")
    s.add_argument("video"); s.add_argument("-o", "--out", required=True); s.add_argument("--voice"); s.add_argument("--music")
    s.add_argument("--music-db", type=float, default=-18); s.add_argument("--lufs", type=float, default=-14)
    s.add_argument("--no-duck", action="store_true"); s.add_argument("--fade-out", type=float, default=2.0)
    s.set_defaults(fn=cmd_mix)

    s = sub.add_parser("voiceclean"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.set_defaults(fn=cmd_voiceclean)

    s = sub.add_parser("reframe"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--mode", default="blur", choices=["blur", "crop", "pad"]); common(s); s.set_defaults(fn=cmd_reframe)

    s = sub.add_parser("export"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--preset", default="social", choices=["social", "web", "master", "live-loop", "hevc"])
    s.add_argument("--fps", type=int); s.add_argument("--slow", action="store_true")
    s.add_argument("--platform", choices=list(PLATFORMS)); common(s); s.set_defaults(fn=cmd_export)

    s = sub.add_parser("logo", help="logo/huisstijl-watermerk over een video")
    s.add_argument("input"); s.add_argument("--logo", required=True); s.add_argument("-o", "--out", required=True)
    s.add_argument("--pos", default="tr", choices=list(LOGO_POS)); s.add_argument("--size", type=float, default=0.12)
    s.add_argument("--opacity", type=float, default=0.9); common(s, aspect=False); s.set_defaults(fn=cmd_logo)

    s = sub.add_parser("trim", help="fragment uitknippen"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--start", type=float, default=0.0); s.add_argument("--end", type=float)
    common(s, aspect=False); s.set_defaults(fn=cmd_trim)

    s = sub.add_parser("preview", help="snelle 480p-voorbeeldversie"); s.add_argument("input")
    s.add_argument("-o", "--out", required=True); s.set_defaults(fn=cmd_preview)

    s = sub.add_parser("platforms", help="platformpresets tonen"); s.set_defaults(fn=cmd_platforms)

    s = sub.add_parser("compress"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--target-mb", type=float, required=True); s.set_defaults(fn=cmd_compress)

    s = sub.add_parser("loop"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--crossfade", type=float, default=1.0); s.add_argument("--repeat", type=int)
    s.add_argument("--hours", type=float, help="lange versie van ~N uur maken (stream-copy, snel)")
    common(s, aspect=False); s.set_defaults(fn=cmd_loop)

    s = sub.add_parser("concat"); s.add_argument("inputs", nargs="+"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--fps", type=int, default=30); common(s); s.set_defaults(fn=cmd_concat)

    s = sub.add_parser("burnsubs"); s.add_argument("input"); s.add_argument("--subs", required=True)
    s.add_argument("-o", "--out", required=True); s.add_argument("--font", default="Noto Sans"); s.add_argument("--size", type=int)
    common(s, aspect=False); s.set_defaults(fn=cmd_burnsubs)

    s = sub.add_parser("title"); s.add_argument("input"); s.add_argument("--text", required=True)
    s.add_argument("-o", "--out", required=True); s.add_argument("--start", type=float, default=0.3)
    s.add_argument("--duration", type=float, default=3.0); s.add_argument("--style", default="title", choices=["title", "cta"])
    s.add_argument("--font", default="Noto Sans"); common(s, aspect=False); s.set_defaults(fn=cmd_title)

    s = sub.add_parser("thumbnail"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--at", type=float, default=1.0); s.set_defaults(fn=cmd_thumbnail)

    s = sub.add_parser("gif"); s.add_argument("input"); s.add_argument("-o", "--out", required=True)
    s.add_argument("--fps", type=int, default=15); s.add_argument("--width", type=int, default=640); s.set_defaults(fn=cmd_gif)
    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    out = getattr(args, "out", None)
    if out:
        Path(out).parent.mkdir(parents=True, exist_ok=True)
    try:
        args.fn(args)
        return 0
    except StudioError as e:
        print(f"FOUT: {e}", file=sys.stderr)
        return 1
    except subprocess.CalledProcessError as e:
        print(f"FFMPEG-FOUT (exit {e.returncode}):\n{e.stderr}", file=sys.stderr)
        print("Tip: herhaal met STUDIO_DEBUG=1 om het volledige commando te zien.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
