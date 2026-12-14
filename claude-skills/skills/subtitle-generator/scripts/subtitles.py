#!/usr/bin/env python3
"""subtitles.py — volledige ondertitel-workflow in één stap (lokaal, er wordt niets geüpload).

  1. transcriberen (whisperx-subtitles/transcribe.py: WhisperX of faster-whisper, CPU of GPU)
  2. QC van de ondertitels (ffmpeg-studio/qc.py: overlap, leessnelheid, regellengte, spelling)
  3. uitvoer: losse bestanden (SRT/VTT/ASS) en/of ingebrande versie (--burn) en/of zachte ondertitelspoor (--embed)

Talen: nl, en, ar (RTL), pl, tr (en ~95 andere die Whisper kent) of auto.
Vertalen naar een andere taal: --translate-prep maakt een JSON-lijst die Claude 1-op-1 vertaalt;
daarna `srt_tools.py merge` (zie SKILL.md). Er wordt geen vertaaldienst aangeroepen.

Gebruik:
  subtitles.py video.mp4 --lang nl                         # SRT+VTT+ASS in video_subs/
  subtitles.py video.mp4 --lang ar --burn                  # + video_ondertiteld.mp4 (RTL via libass)
  subtitles.py short.mp4 --lang tr --vertical --burn       # korte regels voor 9:16
  subtitles.py video.mp4 --lang pl --embed                 # zachte ondertitels (mov_text) in MP4
  subtitles.py video.mp4 --srt bestaand.srt --burn         # eigen/gecorrigeerde SRT inbranden
Exitcode: 0 = klaar en QC geslaagd, 1 = QC-fout of gebruiksfout, 2 = transcriptie/ffmpeg-fout.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILLS = Path(os.environ.get("CLAUDE_SKILLS_DIR", HERE.parents[1]))


def tool(skill: str, rel: str) -> Path:
    for base in (SKILLS, Path.home() / ".claude" / "skills"):
        p = base / skill / rel
        if p.exists():
            return p
    sys.exit(f"FOUT: {skill}/{rel} niet gevonden (installeer de skill {skill})")


def run(cmd: list[str]) -> int:
    print("  $ " + " ".join(str(c) for c in cmd), flush=True)
    return subprocess.run([str(c) for c in cmd]).returncode


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("input")
    p.add_argument("--lang", default="auto", help="nl, en, ar, pl, tr, … of auto")
    p.add_argument("--model", help="tiny/base/small/medium/large-v3 (standaard: small op CPU)")
    p.add_argument("--srt", help="bestaande SRT gebruiken i.p.v. transcriberen")
    p.add_argument("--out-dir", help="map voor ondertitels (standaard <naam>_subs/)")
    p.add_argument("--vertical", action="store_true", help="korte regels voor 9:16")
    p.add_argument("--karaoke", action="store_true", help="woord-voor-woord markering (ASS)")
    p.add_argument("--burn", action="store_true", help="ondertitels inbranden (nieuw bestand)")
    p.add_argument("--embed", action="store_true", help="zacht ondertitelspoor toevoegen (uitschakelbaar)")
    p.add_argument("--font", help="lettertype (standaard Noto Sans / Noto Naskh Arabic voor ar)")
    p.add_argument("--translate-prep", action="store_true", help="tekstlijst maken om te vertalen")
    p.add_argument("--max-cps", type=float, default=20.0)
    a = p.parse_args()

    py = sys.executable
    src = Path(a.input)
    if not src.is_file():
        print(f"FOUT: {src} bestaat niet")
        return 1
    out = Path(a.out_dir or f"{src.with_suffix('')}_subs")
    out.mkdir(parents=True, exist_ok=True)

    if a.srt:
        srt = out / (src.stem + ".srt")
        if Path(a.srt).resolve() != srt.resolve():
            shutil.copyfile(a.srt, srt)
    else:
        cmd = [py, tool("whisperx-subtitles", "scripts/transcribe.py"), src, "--lang", a.lang, "--out-dir", out,
               "--formats", "srt,vtt,ass,json"]
        if a.model:
            cmd += ["--model", a.model]
        if a.vertical:
            cmd += ["--vertical"]
        if a.karaoke:
            cmd += ["--karaoke"]
        if a.font:
            cmd += ["--font", a.font]
        if run(cmd):
            print("FOUT: transcriptie mislukt")
            return 2
        srt = out / (src.stem + ".srt")
    if not srt.is_file() or not srt.read_text(encoding="utf-8").strip():
        print(f"FOUT: geen ondertitels gemaakt ({srt}); bevat de opname spraak?")
        return 2

    qc = [py, tool("ffmpeg-studio", "scripts/qc.py"), "--subs", srt, "--max-cps", str(a.max_cps)]
    if a.lang != "auto":
        qc += ["--lang", a.lang]
    qc_rc = run(qc)

    if a.translate_prep:
        run([py, tool("whisperx-subtitles", "scripts/srt_tools.py"), "extract", srt, "-o", out / f"{src.stem}.teksten.json"])

    rc = 0
    studio = tool("ffmpeg-studio", "scripts/studio.py")
    if a.burn:
        ass = out / (src.stem + ".ass")
        subs = ass if (a.karaoke or a.lang == "ar") and ass.is_file() else srt
        dst = src.with_name(src.stem + "_ondertiteld.mp4")
        cmd = [py, studio, "burnsubs", src, "--subs", subs, "-o", dst]
        if a.font:
            cmd += ["--font", a.font]
        rc |= run(cmd)
        if not rc:
            print(f"  ✔ ingebrand: {dst}")
    if a.embed:
        dst = src.with_name(src.stem + "_met_ondertitels.mp4")
        lang3 = {"nl": "dut", "en": "eng", "ar": "ara", "pl": "pol", "tr": "tur"}.get(a.lang, "und")
        rc |= run(["ffmpeg", "-v", "error", "-y", "-i", src, "-i", srt, "-map", "0", "-map", "1", "-c", "copy",
                   "-c:s", "mov_text", "-metadata:s:s:0", f"language={lang3}", dst])
        if not rc:
            print(f"  ✔ zacht ondertitelspoor: {dst}")
    print(f"Ondertitels: {out}  (QC {'geslaagd' if qc_rc == 0 else 'NIET geslaagd — controleer de meldingen'})")
    if rc:
        return 2
    return 1 if qc_rc else 0


if __name__ == "__main__":
    sys.exit(main())
