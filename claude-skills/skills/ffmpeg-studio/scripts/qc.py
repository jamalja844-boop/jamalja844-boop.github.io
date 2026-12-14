#!/usr/bin/env python3
"""
qc.py - automatische kwaliteitscontrole voor video's en ondertitels.

Controleert:
  * resolutie / beeldverhouding / fps / codec / pixelformaat (compatibiliteit)
  * duur (min/max), aanwezigheid audio
  * loudness (EBU R128: integrated LUFS + true peak), lange stiltes
  * zwarte beelden en bevroren beelden
  * ondertitels (SRT/VTT): overlap, leessnelheid (CPS), regellengte, dubbele woorden,
    spelling via hunspell (nl, en, ar, pl, tr - als woordenboeken geïnstalleerd zijn)

Gebruik:
  qc.py video.mp4 --expect 1920x1080 --fps 30 --min-dur 14 --max-dur 16 --lufs -14 --subs video.srt --lang nl
  qc.py video.mp4 --json rapport.json

Exitcode 0 = alles geslaagd (waarschuwingen toegestaan), 1 = minstens één FAIL.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

HUNSPELL_DICTS = {"nl": "nl_NL", "en": "en_US", "ar": "ar", "pl": "pl_PL", "tr": "tr_TR", "de": "de_DE", "fr": "fr_FR"}


class Report:
    def __init__(self):
        self.items = []

    def add(self, check, status, detail):
        self.items.append({"check": check, "status": status, "detail": detail})

    @property
    def failed(self):
        return any(i["status"] == "FAIL" for i in self.items)

    def print(self):
        icons = {"PASS": "✔", "WARN": "!", "FAIL": "✘", "SKIP": "-"}
        for i in self.items:
            print(f" {icons[i['status']]} [{i['status']}] {i['check']}: {i['detail']}")
        print("RESULTAAT:", "AFGEKEURD" if self.failed else "GOEDGEKEURD")


def ffprobe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f"FOUT: kan {path} niet lezen: {r.stderr[:300]}")
    return json.loads(r.stdout)


def ff_analyze(path, flt, audio=False):
    args = ["ffmpeg", "-hide_banner", "-nostats", "-i", path]
    args += (["-af", flt, "-vn"] if audio else ["-vf", flt, "-an"]) + ["-f", "null", "-"]
    return subprocess.run(args, capture_output=True, text=True).stderr


def check_video(path, a, rep: Report):
    data = ffprobe(path)
    fmt = data.get("format", {})
    v = next((s for s in data["streams"] if s["codec_type"] == "video"), None)
    au = next((s for s in data["streams"] if s["codec_type"] == "audio"), None)
    dur = float(fmt.get("duration", 0) or 0)
    if not v:
        rep.add("videostream", "FAIL", "geen videostream gevonden")
        return
    w, h = v["width"], v["height"]
    if a.expect:
        ew, eh = map(int, a.expect.lower().split("x"))
        rep.add("resolutie", "PASS" if (w, h) == (ew, eh) else "FAIL", f"{w}x{h} (verwacht {ew}x{eh})")
    else:
        label = "4K" if max(w, h) >= 3840 else "Full HD" if max(w, h) >= 1920 else "HD" if max(w, h) >= 1280 else "laag"
        rep.add("resolutie", "PASS" if max(w, h) >= 1280 else "WARN", f"{w}x{h} ({label})")
    if w % 2 or h % 2:
        rep.add("even afmetingen", "FAIL", "breedte/hoogte moeten even zijn voor H.264")
    n, d = v.get("avg_frame_rate", "0/1").split("/")
    fps = float(n) / float(d) if float(d) else 0
    if a.fps:
        rep.add("fps", "PASS" if abs(fps - a.fps) < 0.05 else "FAIL", f"{fps:.3f} (verwacht {a.fps})")
    else:
        rep.add("fps", "PASS" if 23 <= fps <= 61 else "WARN", f"{fps:.3f}")
    pix = v.get("pix_fmt")
    codec = v.get("codec_name")
    rep.add("codec/pixelformaat", "PASS" if codec in ("h264", "hevc", "prores", "vp9", "av1") and
            (pix in ("yuv420p", "yuvj420p") or codec == "prores") else "WARN",
            f"{codec} / {pix} (yuv420p = breed compatibel)")
    if a.min_dur is not None or a.max_dur is not None:
        ok = (a.min_dur is None or dur >= a.min_dur) and (a.max_dur is None or dur <= a.max_dur)
        rep.add("duur", "PASS" if ok else "FAIL", f"{dur:.2f}s (grenzen {a.min_dur}-{a.max_dur})")
    else:
        rep.add("duur", "PASS" if dur > 0 else "FAIL", f"{dur:.2f}s")

    # zwarte en bevroren beelden
    if not a.quick:
        out = ff_analyze(path, "blackdetect=d=0.5:pix_th=0.10")
        blacks = re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", out)
        rep.add("zwarte beelden", "PASS" if not blacks else "WARN",
                "geen" if not blacks else ", ".join(f"{float(s):.1f}-{float(e):.1f}s" for s, e in blacks[:5]))
        out = ff_analyze(path, f"freezedetect=n=0.001:d={a.freeze}")
        freezes = re.findall(r"freeze_start: ([\d.]+)", out)
        rep.add("bevroren beeld", "PASS" if not freezes else "WARN",
                "geen" if not freezes else f"{len(freezes)}x vanaf {', '.join(freezes[:5])}s (>{a.freeze}s stilstand)")

    # audio
    if not au:
        rep.add("audio", "FAIL" if a.require_audio else "WARN", "geen audiospoor")
        return
    rep.add("audio", "PASS", f"{au.get('codec_name')} {au.get('sample_rate')} Hz, {au.get('channels')} kanalen")
    out = ff_analyze(path, "ebur128=peak=true", audio=True)
    m_i = re.findall(r"I:\s+(-?[\d.]+) LUFS", out)
    m_tp = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)
    if m_i:
        lufs = float(m_i[-1])
        tgt = a.lufs
        st = "PASS" if abs(lufs - tgt) <= 2 else "WARN" if abs(lufs - tgt) <= 5 else "FAIL"
        rep.add("loudness", st, f"{lufs:.1f} LUFS (doel {tgt} ±2)")
    if m_tp:
        tp = float(m_tp[-1])
        rep.add("true peak", "PASS" if tp <= -1.0 else "WARN", f"{tp:.1f} dBTP (max -1.0)")
    out = ff_analyze(path, f"silencedetect=n=-50dB:d={a.silence}", audio=True)
    sil = re.findall(r"silence_start: ([\d.]+)", out)
    rep.add("lange stiltes", "PASS" if not sil else "WARN",
            "geen" if not sil else f"{len(sil)}x >{a.silence}s, vanaf {', '.join(f'{float(s):.1f}' for s in sil[:5])}s")


TS = re.compile(r"(\d+):(\d\d):(\d\d)[,.](\d{3})")


def parse_subs(path):
    text = Path(path).read_text(encoding="utf-8-sig")
    cues = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = [l for l in block.splitlines() if l.strip()]
        ti = next((i for i, l in enumerate(lines) if "-->" in l), None)
        if ti is None:
            continue
        t = TS.findall(lines[ti])
        if len(t) < 2:
            continue
        s, e = [int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000 for h, m, sec, ms in t[:2]]
        body = [re.sub(r"<[^>]+>|\{[^}]+\}", "", l) for l in lines[ti + 1:]]
        cues.append((s, e, body))
    return cues


def check_subs(path, a, rep: Report):
    cues = parse_subs(path)
    if not cues:
        rep.add("ondertitels", "FAIL", "geen cues gevonden")
        return
    rep.add("ondertitels", "PASS", f"{len(cues)} cues")
    overlaps = [i for i in range(1, len(cues)) if cues[i][0] < cues[i - 1][1] - 0.01]
    rep.add("tijdcodes (overlap/volgorde)", "PASS" if not overlaps else "FAIL",
            "ok" if not overlaps else f"overlap bij cue {', '.join(str(i + 1) for i in overlaps[:5])}")
    neg = [i + 1 for i, (s, e, _) in enumerate(cues) if e <= s]
    if neg:
        rep.add("tijdcodes (duur)", "FAIL", f"cue {neg[:5]} heeft eindtijd <= begintijd")
    fast = [i + 1 for i, (s, e, b) in enumerate(cues) if e > s and len(" ".join(b)) / (e - s) > a.max_cps]
    rep.add("leessnelheid", "PASS" if not fast else "WARN",
            f"max {a.max_cps} tekens/s" + ("" if not fast else f"; te snel: cue {fast[:8]}"))
    long_lines = [i + 1 for i, (_, _, b) in enumerate(cues) if any(len(l) > a.max_chars for l in b) or len(b) > 2]
    rep.add("regellengte", "PASS" if not long_lines else "WARN",
            f"max {a.max_chars} tekens, 2 regels" + ("" if not long_lines else f"; te lang: cue {long_lines[:8]}"))
    words = " ".join(" ".join(b) for _, _, b in cues)
    dups = re.findall(r"\b(\w+)\s+\1\b", words, flags=re.IGNORECASE | re.UNICODE)
    rep.add("dubbele woorden", "PASS" if not dups else "WARN", "geen" if not dups else ", ".join(dups[:8]))

    lang = (a.lang or "").split("-")[0]
    dic = HUNSPELL_DICTS.get(lang)
    if not shutil.which("hunspell"):
        rep.add("spelling", "SKIP", "hunspell niet geïnstalleerd (zie README)")
        return
    if not dic:
        rep.add("spelling", "SKIP", f"geen woordenboek-mapping voor taal '{a.lang}'")
        return
    avail = subprocess.run(["hunspell", "-D"], input="", capture_output=True, text=True).stderr
    if not re.search(rf"/{re.escape(dic)}(\s|$)", avail, flags=re.M):
        rep.add("spelling", "SKIP", f"hunspell-woordenboek {dic} niet geïnstalleerd")
        return
    tokens = re.findall(r"[^\W\d_]+(?:['’][^\W\d_]+)?", words, flags=re.UNICODE)
    r = subprocess.run(["hunspell", "-d", dic, "-l"], input="\n".join(tokens), capture_output=True, text=True)
    allow = set(w.lower() for w in (a.allow or []))
    bad = sorted({w for w in r.stdout.split() if w.lower() not in allow})
    rep.add("spelling", "PASS" if not bad else "WARN",
            f"woordenboek {dic}" + ("" if not bad else f"; controleer: {', '.join(bad[:15])}"))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("video", nargs="?")
    p.add_argument("--expect", help="verwachte resolutie, bijv. 1920x1080 of 1080x1920")
    p.add_argument("--fps", type=float)
    p.add_argument("--min-dur", type=float); p.add_argument("--max-dur", type=float)
    p.add_argument("--lufs", type=float, default=-14.0, help="doel-loudness (YouTube/social -14, broadcast -23)")
    p.add_argument("--silence", type=float, default=3.0, help="stilte langer dan N s melden")
    p.add_argument("--freeze", type=float, default=4.0, help="stilstaand beeld langer dan N s melden")
    p.add_argument("--require-audio", action="store_true")
    p.add_argument("--subs"); p.add_argument("--lang", help="nl, en, ar, pl, tr")
    p.add_argument("--max-cps", type=float, default=20); p.add_argument("--max-chars", type=int, default=42)
    p.add_argument("--allow", nargs="*", help="woorden die de spellingcontrole moet accepteren (merknamen)")
    p.add_argument("--quick", action="store_true", help="sla zwart/bevroren-analyse over")
    p.add_argument("--json", help="schrijf rapport als JSON")
    a = p.parse_args()
    if not a.video and not a.subs:
        p.error("geef een video en/of --subs op")
    for tool in ("ffmpeg", "ffprobe"):
        if a.video and not shutil.which(tool):
            print(f"FOUT: {tool} niet gevonden", file=sys.stderr); return 1
    rep = Report()
    if a.video:
        if not Path(a.video).is_file():
            print(f"FOUT: bestand niet gevonden: {a.video}", file=sys.stderr); return 1
        print(f"QC: {a.video}")
        check_video(a.video, a, rep)
    if a.subs:
        check_subs(a.subs, a, rep)
    rep.print()
    if a.json:
        Path(a.json).write_text(json.dumps({"file": a.video, "passed": not rep.failed, "checks": rep.items},
                                           indent=2, ensure_ascii=False), encoding="utf-8")
    return 1 if rep.failed else 0


if __name__ == "__main__":
    sys.exit(main())
