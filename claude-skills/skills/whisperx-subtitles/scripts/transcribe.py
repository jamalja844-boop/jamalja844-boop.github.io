#!/usr/bin/env python3
"""
transcribe.py - spraakherkenning + woord-tijdcodes + ondertitels (SRT, VTT, ASS, JSON, TXT).

Backends (automatisch gekozen, of via --backend):
  whisperx        beste tijdcodes (wav2vec2-uitlijning) + optionele sprekerherkenning (HF_TOKEN nodig)
  faster-whisper  lichter (geen PyTorch), woord-tijdcodes via Whisper zelf, VAD-filter

Talen (getest/ondersteund door Whisper): nl, en, ar, pl, tr (+ ~95 andere). --lang auto = detectie.
Vertalen: Whisper vertaalt alleen naar Engels (--task translate). Voor andere doeltalen: zie srt_tools.py.

Voorbeelden:
  transcribe.py video.mp4 --lang nl --formats srt,vtt,ass --out-dir subs/
  transcribe.py interview.wav --lang ar --model large-v3 --device cuda
  transcribe.py vlog.mp4 --lang auto --max-chars 32 --vertical       # korte regels voor 9:16
  HF_TOKEN=... transcribe.py podcast.mp3 --backend whisperx --diarize

Exitcodes: 0 ok, 1 gebruikersfout, 2 backend/model-fout.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

RTL_LANGS = {"ar", "he", "fa", "ur"}
PUNCT_END = re.compile(r"[.!?…。؟]$")
PUNCT_SOFT = re.compile(r"[,;:،]$")


def die(msg, code=1):
    print(f"FOUT: {msg}", file=sys.stderr)
    sys.exit(code)


def extract_audio(src: Path, td: str) -> str:
    if not shutil.which("ffmpeg"):
        die("ffmpeg niet gevonden (nodig om audio te extraheren)")
    out = str(Path(td) / "audio16k.wav")
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vn", "-ac", "1",
                        "-ar", "16000", "-c:a", "pcm_s16le", out], capture_output=True, text=True)
    if r.returncode:
        die(f"kan audio niet extraheren: {r.stderr[-400:]}")
    return out


def load_pcm(path: str):
    """16 kHz mono WAV -> float32 numpy-array (omzeilt PyAV-versieproblemen in faster-whisper)."""
    import wave
    import numpy as np
    with wave.open(path, "rb") as w:
        raw = w.readframes(w.getnframes())
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def pick_device(req: str) -> tuple[str, str]:
    if req != "auto":
        return req, ("float16" if req == "cuda" else "int8")
    try:
        import ctranslate2  # noqa
        if ctranslate2.get_cuda_device_count() > 0:
            return "cuda", "float16"
    except Exception:
        pass
    return "cpu", "int8"


# ----------------------------------------------------------------------------- backends
def run_faster_whisper(audio, a, device, compute):
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        die("faster-whisper niet geïnstalleerd: pip install faster-whisper", 2)
    model = WhisperModel(a.model, device=device, compute_type=compute)
    segments, info = model.transcribe(load_pcm(audio), language=None if a.lang == "auto" else a.lang, task=a.task,
                                      word_timestamps=True, vad_filter=True, beam_size=a.beam,
                                      initial_prompt=a.prompt, condition_on_previous_text=False)
    words, segs = [], []
    for s in segments:
        segs.append({"start": s.start, "end": s.end, "text": s.text.strip()})
        for w in (s.words or []):
            words.append({"word": w.word.strip(), "start": w.start, "end": w.end, "prob": round(w.probability, 3)})
    return {"backend": "faster-whisper", "language": info.language, "language_probability": round(info.language_probability, 3),
            "segments": segs, "words": words}


def run_whisperx(audio, a, device, compute):
    try:
        import whisperx
    except ImportError:
        die("whisperx niet geïnstalleerd: pip install whisperx (zie README voor GPU/CPU-instructies)", 2)
    model = whisperx.load_model(a.model, device, compute_type=compute, language=None if a.lang == "auto" else a.lang,
                                task=a.task)
    audio_np = whisperx.load_audio(audio)
    result = model.transcribe(audio_np, batch_size=a.batch)
    lang = result.get("language", a.lang)
    try:
        align_model, meta = whisperx.load_align_model(language_code=lang, device=device)
        result = whisperx.align(result["segments"], align_model, meta, audio_np, device, return_char_alignments=False)
    except Exception as e:  # geen uitlijnmodel voor deze taal -> segmenttijden houden
        print(f"Waarschuwing: uitlijning niet beschikbaar voor '{lang}': {e}", file=sys.stderr)
    if a.diarize:
        token = os.environ.get("HF_TOKEN")
        if not token:
            die("--diarize vereist de omgevingsvariabele HF_TOKEN (Hugging Face, accepteer pyannote-voorwaarden)")
        from whisperx.diarize import DiarizationPipeline
        diar = DiarizationPipeline(use_auth_token=token, device=device)
        result = whisperx.assign_word_speakers(diar(audio_np), result)
    words, segs = [], []
    for s in result["segments"]:
        segs.append({"start": s["start"], "end": s["end"], "text": s["text"].strip(), "speaker": s.get("speaker")})
        for w in s.get("words", []):
            if "start" in w:
                words.append({"word": w["word"].strip(), "start": w["start"], "end": w["end"],
                              "prob": round(w.get("score", 1.0), 3), "speaker": w.get("speaker")})
    return {"backend": "whisperx", "language": lang, "segments": segs, "words": words}


# ----------------------------------------------------------------------------- cue building
def build_cues(words, max_chars, max_lines, max_dur, min_dur, gap_split):
    cues, cur = [], []
    limit = max_chars * max_lines

    def flush():
        if cur:
            cues.append({"start": cur[0]["start"], "end": cur[-1]["end"], "words": list(cur)})
            cur.clear()

    for w in words:
        if not w["word"]:
            continue
        if cur:
            text_len = len(" ".join(x["word"] for x in cur + [w]))
            gap = w["start"] - cur[-1]["end"]
            speaker_change = bool(w.get("speaker") and cur[-1].get("speaker") and w["speaker"] != cur[-1]["speaker"])
            too_long = text_len > limit or (w["end"] - cur[0]["start"]) > max_dur
            if too_long and not speaker_change and gap <= gap_split:
                # liever splitsen na het laatste leesteken in de tweede helft (voorkomt losse 1-woord-cues)
                cut = next((i for i in range(len(cur) - 1, 1, -1)
                            if PUNCT_SOFT.search(cur[i]["word"]) or PUNCT_END.search(cur[i]["word"])), None)
                if cut is not None and cut < len(cur) - 1:
                    rest = cur[cut + 1:]
                    del cur[cut + 1:]
                    flush()
                    cur.extend(rest)
                else:
                    flush()
            elif too_long or gap > gap_split or speaker_change:
                flush()
        cur.append(w)
        if PUNCT_END.search(w["word"]) and len(" ".join(x["word"] for x in cur)) > max_chars * 0.5:
            flush()
    flush()
    # minimale duur + geen overlap
    for i, c in enumerate(cues):
        if c["end"] - c["start"] < min_dur:
            nxt = cues[i + 1]["start"] if i + 1 < len(cues) else c["start"] + min_dur
            c["end"] = min(c["start"] + min_dur, max(c["end"], nxt - 0.04))
        if i + 1 < len(cues) and c["end"] > cues[i + 1]["start"]:
            c["end"] = cues[i + 1]["start"] - 0.02
    for c in cues:
        c["lines"] = wrap(" ".join(x["word"] for x in c["words"]), max_chars, max_lines)
    return cues


def wrap(text, max_chars, max_lines):
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= max_chars or max_lines == 1:
        return [text]
    words = text.split(" ")
    best, best_score = None, 1e9
    for i in range(1, len(words)):  # gebalanceerde 2-regel-splitsing, bij voorkeur na leesteken
        l1, l2 = " ".join(words[:i]), " ".join(words[i:])
        if len(l1) > max_chars or len(l2) > max_chars:
            continue
        score = abs(len(l1) - len(l2)) - (8 if PUNCT_SOFT.search(l1) or PUNCT_END.search(l1) else 0)
        if score < best_score:
            best, best_score = [l1, l2], score
    return best or [text[: len(text) // 2].rsplit(" ", 1)[0], text[len(text[: len(text) // 2].rsplit(" ", 1)[0]):].strip()]


def fmt_ts(t, sep=","):
    t = max(0.0, t)
    h, m = int(t // 3600), int(t % 3600 // 60)
    s = t % 60
    return f"{h:02d}:{m:02d}:{int(s):02d}{sep}{int(round((s - int(s)) * 1000)) % 1000:03d}"


def write_outputs(res, cues, base: Path, formats, a):
    rtl = res["language"] in RTL_LANGS
    files = []
    if "srt" in formats:
        p = base.with_suffix(".srt")
        p.write_text("\n".join(f"{i}\n{fmt_ts(c['start'])} --> {fmt_ts(c['end'])}\n" +
                               "\n".join(("‫" + l + "‬") if rtl else l for l in c["lines"]) + "\n"
                               for i, c in enumerate(cues, 1)), encoding="utf-8")
        files.append(p)
    if "vtt" in formats:
        p = base.with_suffix(".vtt")
        p.write_text("WEBVTT\n\n" + "\n".join(f"{fmt_ts(c['start'], '.')} --> {fmt_ts(c['end'], '.')}" +
                                              (" align:right" if rtl else "") + "\n" + "\n".join(c["lines"]) + "\n"
                                              for c in cues), encoding="utf-8")
        files.append(p)
    if "ass" in formats:
        p = base.with_suffix(".ass")
        w, h = (1080, 1920) if a.vertical else (1920, 1080)
        size = 64 if a.vertical else 58
        margin = 380 if a.vertical else 70
        font = a.font or ("Noto Naskh Arabic" if rtl else "Noto Sans")
        head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{font},{size},&H00FFFFFF,&H0000D7FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,4,1,2,60,60,{margin},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
        def ass_t(t):
            return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"
        lines = []
        for c in cues:
            if a.karaoke and not rtl:  # woord-voor-woord highlight (TikTok/Reels-stijl)
                parts = []
                for x in c["words"]:
                    parts.append(f"{{\\k{max(1, int(round((x['end'] - x['start']) * 100)))}}}{x['word']} ")
                txt = "".join(parts).strip()
            else:
                txt = "\\N".join(c["lines"])
            lines.append(f"Dialogue: 0,{ass_t(c['start'])},{ass_t(c['end'])},Default,,0,0,0,,{txt}")
        p.write_text(head + "\n".join(lines) + "\n", encoding="utf-8")
        files.append(p)
    if "json" in formats:
        p = base.with_suffix(".json")
        p.write_text(json.dumps({**res, "cues": [{"start": c["start"], "end": c["end"], "lines": c["lines"]} for c in cues]},
                                ensure_ascii=False, indent=1), encoding="utf-8")
        files.append(p)
    if "txt" in formats:
        p = base.with_suffix(".txt")
        p.write_text("\n".join(s["text"] for s in res["segments"]) + "\n", encoding="utf-8")
        files.append(p)
    return files


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("input")
    p.add_argument("--lang", default="auto", help="nl, en, ar, pl, tr, ... of auto")
    p.add_argument("--task", default="transcribe", choices=["transcribe", "translate"])
    p.add_argument("--model", default=None, help="tiny, base, small, medium, large-v3, large-v3-turbo (standaard: small op CPU, large-v3 op GPU)")
    p.add_argument("--backend", default="auto", choices=["auto", "whisperx", "faster-whisper"])
    p.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda"])
    p.add_argument("--formats", default="srt,vtt,ass,json")
    p.add_argument("--out-dir", default=None)
    p.add_argument("--max-chars", type=int, default=42); p.add_argument("--max-lines", type=int, default=2)
    p.add_argument("--max-dur", type=float, default=6.0); p.add_argument("--min-dur", type=float, default=1.0)
    p.add_argument("--gap-split", type=float, default=0.7)
    p.add_argument("--vertical", action="store_true", help="9:16 opmaak (korte regels, hogere marge)")
    p.add_argument("--karaoke", action="store_true", help="ASS met woord-voor-woord highlight")
    p.add_argument("--font"); p.add_argument("--prompt", help="woordenlijst/context (merknamen) voor betere herkenning")
    p.add_argument("--beam", type=int, default=5); p.add_argument("--batch", type=int, default=8)
    p.add_argument("--diarize", action="store_true", help="sprekerherkenning (alleen whisperx, HF_TOKEN vereist)")
    a = p.parse_args()

    src = Path(a.input)
    if not src.is_file():
        die(f"bestand niet gevonden: {src}")
    if a.vertical and a.max_chars == 42:
        a.max_chars = 28
    device, compute = pick_device(a.device)
    a.model = a.model or ("large-v3" if device == "cuda" else "small")
    backend = a.backend
    if backend == "auto":
        try:
            import whisperx  # noqa
            backend = "whisperx"
        except Exception:
            backend = "faster-whisper"
    if a.diarize and backend != "whisperx":
        die("--diarize vereist de whisperx-backend")
    out_dir = Path(a.out_dir or src.parent); out_dir.mkdir(parents=True, exist_ok=True)
    print(f"Transcriberen met {backend} (model={a.model}, device={device}/{compute}, taal={a.lang})...", file=sys.stderr)
    with tempfile.TemporaryDirectory() as td:
        audio = extract_audio(src, td)
        try:
            res = (run_whisperx if backend == "whisperx" else run_faster_whisper)(audio, a, device, compute)
        except SystemExit:
            raise
        except Exception as e:
            die(f"transcriptie mislukt ({backend}): {e}\nTip: kleiner model (--model base) of --device cpu", 2)
    if not res["words"]:
        die("geen spraak gevonden in de audio", 2)
    cues = build_cues(res["words"], a.max_chars, a.max_lines, a.max_dur, a.min_dur, a.gap_split)
    files = write_outputs(res, cues, out_dir / src.stem, [f.strip() for f in a.formats.split(",")], a)
    print(json.dumps({"backend": res["backend"], "language": res["language"], "cues": len(cues),
                      "words": len(res["words"]), "files": [str(f) for f in files]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
