#!/usr/bin/env python3
"""
srt_tools.py - hulpmiddelen voor ondertitels zonder tijdcodes te beschadigen.

  extract  file.srt -o teksten.json      -> alleen de teksten (voor vertaling door Claude of een vertaaldienst)
  merge    file.srt teksten_nl.json -o file.nl.srt -> vertaalde teksten terugzetten met originele tijdcodes
  shift    file.srt --seconds 1.5 -o out.srt        -> alles verschuiven
  to-vtt   file.srt -o file.vtt

Vertaal-workflow (geen externe dienst nodig): extract -> Claude vertaalt de JSON-lijst 1-op-1
(zelfde aantal items, geen tijdcodes aanpassen) -> merge -> qc.py --subs ... --lang <doeltaal>.
"""
import argparse
import json
import re
import sys
from pathlib import Path

TS = re.compile(r"(\d+):(\d\d):(\d\d)[,.](\d{3})")


def parse(path):
    blocks = re.split(r"\n\s*\n", Path(path).read_text(encoding="utf-8-sig").strip())
    cues = []
    for b in blocks:
        lines = b.splitlines()
        ti = next((i for i, l in enumerate(lines) if "-->" in l), None)
        if ti is None:
            continue
        cues.append({"time": lines[ti], "text": "\n".join(lines[ti + 1:])})
    return cues


def write(cues, out):
    Path(out).write_text("\n".join(f"{i}\n{c['time']}\n{c['text']}\n" for i, c in enumerate(cues, 1)), encoding="utf-8")


def to_s(m):
    h, mi, s, ms = map(int, m)
    return h * 3600 + mi * 60 + s + ms / 1000


def fmt(t, sep=","):
    t = max(0, t)
    return f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{int(t % 60):02d}{sep}{int(round(t % 1 * 1000)) % 1000:03d}"


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = p.add_subparsers(dest="cmd", required=True)
    e = sp.add_parser("extract"); e.add_argument("srt"); e.add_argument("-o", "--out", required=True)
    m = sp.add_parser("merge"); m.add_argument("srt"); m.add_argument("texts"); m.add_argument("-o", "--out", required=True)
    s = sp.add_parser("shift"); s.add_argument("srt"); s.add_argument("--seconds", type=float, required=True); s.add_argument("-o", "--out", required=True)
    v = sp.add_parser("to-vtt"); v.add_argument("srt"); v.add_argument("-o", "--out", required=True)
    a = p.parse_args()
    cues = parse(a.srt)
    if not cues:
        sys.exit("FOUT: geen cues gevonden")
    if a.cmd == "extract":
        Path(a.out).write_text(json.dumps([c["text"] for c in cues], ensure_ascii=False, indent=1), encoding="utf-8")
    elif a.cmd == "merge":
        texts = json.loads(Path(a.texts).read_text(encoding="utf-8"))
        if len(texts) != len(cues):
            sys.exit(f"FOUT: {len(texts)} vertalingen voor {len(cues)} cues - aantallen moeten gelijk zijn")
        write([{"time": c["time"], "text": t} for c, t in zip(cues, texts)], a.out)
    elif a.cmd == "shift":
        for c in cues:
            ts = TS.findall(c["time"])
            c["time"] = f"{fmt(to_s(ts[0]) + a.seconds)} --> {fmt(to_s(ts[1]) + a.seconds)}"
        write(cues, a.out)
    else:
        Path(a.out).write_text("WEBVTT\n\n" + "\n".join(
            f"{c['time'].replace(',', '.')}\n{c['text']}\n" for c in cues), encoding="utf-8")
    print(f"OK {a.out}")


if __name__ == "__main__":
    main()
