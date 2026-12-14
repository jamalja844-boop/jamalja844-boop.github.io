#!/usr/bin/env python3
"""
silence.py - stiltes detecteren en (optioneel) verwijderen zonder spraak aan te tasten.

Standaard wordt NIETS gewijzigd: je krijgt een rapport met alle stiltes. Pas met --apply
wordt een NIEUW bestand gemaakt (het origineel blijft altijd onaangeroerd).

Spraakbescherming (standaard, conservatief):
  * alleen stiltes langer dan --min-silence (0.8 s) komen in aanmerking
  * --margin (0.35 s) blijft vóór en na elke spraakzone staan -> geen afgekapte medeklinkers/ademhaling
  * korte audio-crossfade bij elke knip (geen klikjes)
  * --max-pause: lange stiltes inkorten tot een natuurlijke pauze i.p.v. volledig weghalen

Modi:
  silence.py opname.mp4                       # analyse (rapport + JSON), wijzigt niets
  silence.py opname.mp4 --apply               # -> opname_cut.mp4
  silence.py opname.mp4 --apply --max-pause 0.5 --threshold -38
  silence.py opname.mp4 --export premiere     # tijdlijn voor handmatige controle (premiere|resolve|final-cut-pro|shotcut|kdenlive)

Backend: auto-editor (pip install auto-editor). Zonder auto-editor: analyse via ffmpeg silencedetect,
--apply via ffmpeg (trim + concat).
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

EXPORT_EXT = {"premiere": ".xml", "resolve": ".fcpxml", "final-cut-pro": ".fcpxml", "shotcut": ".mlt", "kdenlive": ".kdenlive"}


def die(msg, code=1):
    print(f"FOUT: {msg}", file=sys.stderr)
    sys.exit(code)


def find_auto_editor():
    exe = shutil.which("auto-editor")
    if exe:
        return [exe]
    local = Path(sys.executable).parent / "auto-editor"
    return [str(local)] if local.exists() else None


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        die(f"kan duur niet lezen van {path}")


def db_to_linear(db):
    return round(10 ** (db / 20), 5)


def ae_base(ae, src, a):
    return ae + [str(src), "--edit", f"audio:threshold={db_to_linear(a.threshold)}",
                 "--margin", f"{a.margin}s", "--smooth", f"{a.min_silence}s,0.2s", "--progress", "none"]


def analyze_auto_editor(ae, src, a):
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "tl.v1"
        r = subprocess.run(ae_base(ae, src, a) + ["--export", "v1", "-o", str(out)], capture_output=True, text=True)
        if r.returncode or not out.exists():
            die(f"auto-editor-analyse mislukt: {(r.stderr or r.stdout)[-500:]}", 2)
        data = json.loads(out.read_text())
    num, den = map(int, data["timebase"].split("/"))
    fps = num / den
    silences = [{"start": round(s / fps, 3), "end": round(e / fps, 3)} for s, e, speed in data["chunks"] if speed > 1000]
    return silences


def analyze_ffmpeg(src, a):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(src), "-af",
                        f"silencedetect=n={a.threshold}dB:d={a.min_silence + 2 * a.margin}", "-f", "null", "-"],
                       capture_output=True, text=True)
    starts = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", r.stderr)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r.stderr)]
    total = duration(src)
    out = []
    for i, s in enumerate(starts):
        e = ends[i] if i < len(ends) else total
        s2, e2 = max(0, s) + a.margin, e - a.margin
        if e2 - s2 >= a.min_silence:
            out.append({"start": round(s2, 3), "end": round(e2, 3)})
    return out


def apply_ffmpeg(src, silences, out, total, has_video):
    keep, t = [], 0.0
    for s in silences:
        if s["start"] > t:
            keep.append((t, s["start"]))
        t = s["end"]
    if t < total:
        keep.append((t, total))
    parts, labels = [], ""
    for i, (s, e) in enumerate(keep):
        if has_video:
            parts.append(f"[0:v]trim={s}:{e},setpts=PTS-STARTPTS[v{i}]")
        parts.append(f"[0:a]atrim={s}:{e},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st={max(0, e - s - 0.02)}:d=0.02[a{i}]")
        labels += (f"[v{i}]" if has_video else "") + f"[a{i}]"
    parts.append(f"{labels}concat=n={len(keep)}:v={1 if has_video else 0}:a=1" + ("[v]" if has_video else "") + "[a]")
    maps = (["-map", "[v]", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p"] if has_video else []) + ["-map", "[a]"]
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-filter_complex",
                        ";".join(parts), *maps, str(out)], capture_output=True, text=True)
    if r.returncode:
        die(f"ffmpeg-knippen mislukt: {r.stderr[-500:]}", 2)


def has_stream(path, kind):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", kind, "-show_entries", "stream=index", "-of", "csv=p=0",
                        str(path)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("input")
    p.add_argument("--apply", action="store_true", help="maak een geknipte kopie (origineel blijft intact)")
    p.add_argument("--export", choices=list(EXPORT_EXT), help="tijdlijn voor een montageprogramma")
    p.add_argument("-o", "--out")
    p.add_argument("--threshold", type=float, default=-40.0, help="stiltedrempel in dB (standaard -40; ruisige opname: -35)")
    p.add_argument("--margin", type=float, default=0.35, help="seconden die rond spraak behouden blijven")
    p.add_argument("--min-silence", type=float, default=0.8, help="kortere stiltes worden nooit geknipt")
    p.add_argument("--max-pause", type=float, help="i.p.v. weghalen: stilte inkorten tot N s (overschrijft --margin)")
    p.add_argument("--backend", choices=["auto", "auto-editor", "ffmpeg"], default="auto")
    p.add_argument("--json", help="rapport als JSON opslaan")
    a = p.parse_args()

    src = Path(a.input)
    if not src.is_file():
        die(f"bestand niet gevonden: {src}")
    for t in ("ffmpeg", "ffprobe"):
        if not shutil.which(t):
            die(f"{t} niet gevonden")
    if not has_stream(src, "a"):
        die("bestand heeft geen audiospoor; stiltedetectie is niet mogelijk")
    if a.max_pause is not None:
        a.margin = max(0.05, a.max_pause / 2)
    if a.margin < 0.15:
        print("Waarschuwing: marge < 0.15 s kan woordbegin/-einde afkappen.", file=sys.stderr)

    ae = find_auto_editor() if a.backend in ("auto", "auto-editor") else None
    if a.backend == "auto-editor" and not ae:
        die("auto-editor niet gevonden: pip install auto-editor")
    total = duration(src)
    silences = analyze_auto_editor(ae, src, a) if ae else analyze_ffmpeg(src, a)
    removed = sum(s["end"] - s["start"] for s in silences)
    report = {"file": str(src), "backend": "auto-editor" if ae else "ffmpeg", "duration": round(total, 3),
              "silences": silences, "removable_seconds": round(removed, 3),
              "new_duration": round(total - removed, 3),
              "settings": {"threshold_db": a.threshold, "margin": a.margin, "min_silence": a.min_silence}}
    print(f"Analyse ({report['backend']}): {len(silences)} stiltes, {removed:.2f}s van {total:.2f}s "
          f"({(removed / total * 100 if total else 0):.1f}%) verwijderbaar.")
    for s in silences:
        print(f"  - {s['start']:8.2f}s -> {s['end']:8.2f}s  ({s['end'] - s['start']:.2f}s)")
    if a.json:
        Path(a.json).write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    if a.export:
        if not ae:
            die("--export vereist auto-editor")
        out = Path(a.out or src.with_name(src.stem + "_cut" + EXPORT_EXT[a.export]))
        r = subprocess.run(ae_base(ae, src, a) + ["--export", a.export, "-o", str(out)], capture_output=True, text=True)
        if r.returncode:
            die(f"export mislukt: {(r.stderr or r.stdout)[-400:]}", 2)
        print(f"OK tijdlijn: {out} (open in {a.export}; het originele mediabestand wordt gerefereerd)")

    if a.apply:
        if not silences:
            print("Niets te knippen; geen nieuw bestand gemaakt.")
            return 0
        out = Path(a.out or src.with_name(src.stem + "_cut" + src.suffix))
        if out.resolve() == src.resolve():
            die("uitvoer mag niet gelijk zijn aan de invoer (origineel wordt nooit overschreven)")
        if ae:
            cmd = ae_base(ae, src, a) + ["--transition", "constant-power:0.03s:0s", "-o", str(out)]
            r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode:  # sommige containers/versies ondersteunen de crossfade niet -> zonder opnieuw
                cmd = ae_base(ae, src, a) + ["-o", str(out)]
                r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode:
                die(f"auto-editor mislukt: {(r.stderr or r.stdout)[-500:]}", 2)
        else:
            apply_ffmpeg(src, silences, out, total, has_stream(src, "v"))
        new = duration(out)
        expected = total - removed
        status = "OK" if abs(new - expected) < max(0.5, total * 0.03) and has_stream(out, "a") else "CONTROLEER"
        print(f"{status} {out}: {total:.2f}s -> {new:.2f}s (verwacht ~{expected:.2f}s). Origineel onaangeroerd.")
        return 0 if status == "OK" else 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
