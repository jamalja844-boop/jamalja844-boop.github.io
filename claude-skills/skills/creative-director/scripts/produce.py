#!/usr/bin/env python3
"""
produce.py - voert een productiebrief (JSON) uit door de juiste skills te combineren.

Ondersteunde productietypes:
  photo-promo   foto's -> reclamefilm (ffmpeg-studio) [+ voice-over/muziek, ondertitels (whisperx-subtitles)]
  html          HTML/GSAP/Three/Anime/mo.js/Rough-animatie -> MP4 (hyperframes-video renderer) [+ audio]
  live-loop     bestaande video of foto's -> naadloze loop + lange versie voor YouTube Live / OBS
  remotion      Remotion-compositie renderen (remotion-video) in de gevraagde formaten

Na elke render: automatische QC (resolutie, fps, duur, loudness, stilte, zwart/bevroren beeld,
ondertitels incl. spelling). Resultaat: <out>/manifest.json + <out>/RAPPORT.md.
Er wordt NOOIT iets gepubliceerd of geüpload.

Gebruik:  produce.py brief.json [--out map] [--dry-run]
Zie ../templates/brief.example.json voor alle velden.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILLS = HERE.parent.parent
STUDIO = SKILLS / "ffmpeg-studio" / "scripts" / "studio.py"
QC = SKILLS / "ffmpeg-studio" / "scripts" / "qc.py"
TRANSCRIBE = SKILLS / "whisperx-subtitles" / "scripts" / "transcribe.py"
RENDER_HTML = SKILLS / "hyperframes-video" / "scripts" / "render-html.mjs"
sys.path.insert(0, str(STUDIO.parent))
from studio import PLATFORMS, SIZES as _STUDIO_SIZES  # noqa: E402  (één bron voor presets en formaten)

SIZES = {k: f"{w}x{h}" for k, (w, h) in _STUDIO_SIZES.items()}  # 720 / 1080 / 2160 voor 16:9, 9:16, 1:1, 4:5


class Prod:
    def __init__(self, brief: dict, base: Path, out: Path, dry: bool):
        self.b, self.base, self.out, self.dry = brief, base, out, dry
        self.log: list[dict] = []
        self.deliverables: list[dict] = []
        self.py = sys.executable

    def path(self, p):
        q = Path(p)
        return q if q.is_absolute() else (self.base / q)

    def run(self, step: str, cmd: list, cwd: Path | None = None) -> str:
        t0 = time.time()
        printable = " ".join(str(c) for c in cmd)
        print(f"▶ {step}\n  $ {printable}")
        if self.dry:
            self.log.append({"step": step, "cmd": printable, "status": "dry-run"})
            return ""
        r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, cwd=cwd)
        entry = {"step": step, "cmd": printable, "seconds": round(time.time() - t0, 1),
                 "status": "ok" if r.returncode == 0 else f"fout ({r.returncode})"}
        self.log.append(entry)
        if r.returncode != 0:
            print(r.stdout[-1500:], r.stderr[-1500:], file=sys.stderr)
            raise SystemExit(f"Stap mislukt: {step}")
        return r.stdout

    # ------------------------------------------------------------------ helpers
    def audio_args(self):
        a = []
        if self.b.get("voice"):
            a += ["--voice", self.path(self.b["voice"])]
        if self.b.get("music"):
            a += ["--music", self.path(self.b["music"])]
        return a

    def subtitles(self) -> Path | None:
        sub = self.b.get("subtitles")
        if not sub or not self.b.get("voice"):
            return None
        lang = sub.get("lang", "auto")
        sd = self.out / "subtitles"
        self.run(f"ondertitels transcriberen ({lang})",
                 [self.py, TRANSCRIBE, self.path(self.b["voice"]), "--lang", lang, "--model", sub.get("model", "small"),
                  "--formats", "srt,vtt,ass,json", "--out-dir", sd])
        return sd / (self.path(self.b["voice"]).stem + ".srt")

    def qc(self, video: Path, aspect: str, res: int, srt: Path | None):
        dur = self.b.get("duration")
        cmd = [self.py, QC, video, "--expect", SIZES[(aspect, res)], "--fps", str(self.b.get("fps", 30)),
               "--json", video.with_suffix(".qc.json")]
        if dur:
            cmd += ["--min-dur", str(dur - 0.6), "--max-dur", str(dur + 0.6)]
        if self.b.get("voice") or self.b.get("music"):
            cmd += ["--require-audio"]
        if srt and srt.exists():
            cmd += ["--subs", srt, "--lang", self.b["subtitles"].get("lang", "nl")]
            if self.b["subtitles"].get("allow"):
                cmd += ["--allow", *self.b["subtitles"]["allow"]]
        if self.dry:
            self.run(f"QC {video.name}", cmd)
            return {"passed": None}
        r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
        print(r.stdout)
        rep = json.loads(video.with_suffix(".qc.json").read_text()) if video.with_suffix(".qc.json").exists() else {}
        self.log.append({"step": f"QC {video.name}", "status": "goedgekeurd" if r.returncode == 0 else "AFGEKEURD"})
        return rep

    def deliver(self, video: Path, aspect: str, res: int, srt: Path | None):
        rep = self.qc(video, aspect, res, srt)
        self.deliverables.append({"file": str(video.relative_to(self.out)), "aspect": aspect, "resolution": SIZES[(aspect, res)],
                                  "qc_passed": rep.get("passed"), "qc": rep.get("checks", [])})

    # ------------------------------------------------------------------ pipelines
    def targets(self):
        """[(tag, aspect)]: per platform (brief.platforms) of per beeldverhouding (brief.formats)."""
        if self.b.get("platforms"):
            out = []
            for pf in self.b["platforms"]:
                if pf not in PLATFORMS:
                    raise SystemExit(f"Onbekend platform '{pf}'. Kies uit: {', '.join(PLATFORMS)}")
                mx, d = PLATFORMS[pf]["max"], self.b.get("duration")
                if mx and d and d > mx:
                    print(f"  ! {PLATFORMS[pf]['label']}: {d}s is langer dan de richtwaarde {mx}s", file=sys.stderr)
                out.append((pf, PLATFORMS[pf]["aspect"]))
            return out
        return [(a.replace(":", "x"), a) for a in self.b.get("formats", ["16:9"])]

    def preview(self, video: Path):
        if self.b.get("preview"):
            self.run(f"preview {video.name}", [self.py, STUDIO, "preview", video, "-o", video.with_name(video.stem + "_preview.mp4")])

    def photo_promo(self):
        imgs = [self.path(p) for p in (self.b.get("media") or self.b["images"])]
        missing = [str(p) for p in imgs if not p.exists()]
        if self.b.get("logo") and not self.path(self.b["logo"]).exists():
            missing.append(str(self.path(self.b["logo"])))
        if missing and not self.dry:
            raise SystemExit(f"Ontbrekende bestanden: {missing}")
        srt = self.subtitles()
        res = int(self.b.get("res", 1080))
        for tag, aspect in self.targets():
            raw = self.out / f"{self.b['name']}_{tag}_{res}p{'_raw' if srt and self.b['subtitles'].get('burn') else ''}.mp4"
            cmd = [self.py, STUDIO, "slideshow", *imgs, "-o", raw, "--aspect", aspect, "--res", str(res),
                   "--transition", self.b.get("transition", "fade"), "--fps", str(self.b.get("fps", 30))]
            cmd += ["--total", str(self.b["duration"])] if self.b.get("duration") else []
            for k in ("title", "cta"):
                if self.b.get(k):
                    cmd += [f"--{k}", self.b[k]]
            if self.b.get("logo"):
                cmd += ["--logo", self.path(self.b["logo"]), "--logo-pos", self.b.get("logo_pos", "tr")]
            cmd += self.audio_args()
            self.run(f"reclamefilm {tag} ({aspect}) {res}p", cmd)
            final = raw
            if srt and self.b["subtitles"].get("burn"):
                final = Path(str(raw).replace("_raw", ""))
                self.run(f"ondertitels inbranden {aspect}", [self.py, STUDIO, "burnsubs", raw, "--subs", srt, "-o", final])
                if not self.dry:
                    raw.unlink(missing_ok=True)
            self.deliver(final, aspect, res, srt)
            self.preview(final)

    def html(self):
        page = self.path(self.b["page"])
        res = int(self.b.get("res", 1080))
        for aspect in self.b.get("formats", ["16:9"]):
            w, h = map(int, SIZES[(aspect, 1080 if res == 2160 else res)].split("x"))  # 4K = 1080 × scale 2
            tag = aspect.replace(":", "x")
            silent = self.out / f"{self.b['name']}_{tag}_silent.mp4"
            cmd = ["node", RENDER_HTML, "--input", page, "--out", silent, "--width", w, "--height", h,
                   "--fps", self.b.get("fps", 30)]
            if res == 2160:
                cmd += ["--scale", 2]
            if self.b.get("duration"):
                cmd += ["--duration", self.b["duration"]]
            self.run(f"HTML renderen {aspect}", cmd)
            final = self.out / f"{self.b['name']}_{tag}_{res}p.mp4"
            if self.audio_args():
                self.run(f"audio mixen {aspect}", [self.py, STUDIO, "mix", silent, "-o", final, *self.audio_args()])
                if not self.dry:
                    silent.unlink(missing_ok=True)
            elif not self.dry:
                silent.rename(final)
            self.deliver(final, aspect, res, None)

    def live_loop(self):
        res = int(self.b.get("res", 1080))
        aspect = self.b.get("formats", ["16:9"])[0]
        src = self.path(self.b["video"]) if self.b.get("video") else None
        if not src:
            src = self.out / "loop_source.mp4"
            cmd = [self.py, STUDIO, "slideshow", *[self.path(p) for p in self.b["images"]], "-o", src, "--aspect", aspect,
                   "--res", str(res), "--per", str(self.b.get("per_image", 8)), "--transition", "fade", "--tdur", "1.5",
                   *self.audio_args()]
            self.run("loopbron uit foto's", cmd)
        loop = self.out / f"{self.b['name']}_loop.mp4"
        cmd = [self.py, STUDIO, "loop", src, "-o", loop, "--crossfade", str(self.b.get("crossfade", 1.5))]
        if self.b.get("hours"):
            cmd += ["--hours", str(self.b["hours"])]
        self.run("naadloze loop", cmd)
        self.b.pop("duration", None)
        self.deliver(loop, aspect, res, None)

    def remotion(self):
        proj = self.path(self.b["project"])
        props = self.path(self.b["props"]) if self.b.get("props") else None
        for aspect in self.b.get("formats", ["16:9"]):
            comp = f"{self.b.get('composition', 'PhotoPromo')}-{aspect.replace(':', 'x')}"
            out = self.out / f"{self.b['name']}_{aspect.replace(':', 'x')}.mp4"
            cmd = ["npx", "remotion", "render", "src/index.ts", comp, out]
            if props:
                cmd.append(f"--props={props}")
            if self.b.get("browser_executable"):
                cmd.append(f"--browser-executable={self.b['browser_executable']}")
            self.run(f"Remotion {comp}", cmd, cwd=proj)
            self.deliver(out, aspect, 1080, None)

    def report(self):
        manifest = {"brief": self.b, "deliverables": self.deliverables, "log": self.log,
                    "published": False, "note": "Niets is gepubliceerd. Publiceren alleen na expliciete toestemming."}
        (self.out / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
        lines = [f"# Productierapport: {self.b['name']}", "", f"Type: `{self.b['type']}`", "", "## Opleveringen", "",
                 "| Bestand | Formaat | Resolutie | QC |", "|---|---|---|---|"]
        for d in self.deliverables:
            qc = "n.v.t." if d["qc_passed"] is None else ("✔ goedgekeurd" if d["qc_passed"] else "✘ afgekeurd")
            lines.append(f"| {d['file']} | {d['aspect']} | {d['resolution']} | {qc} |")
        lines += ["", "## Waarschuwingen", ""]
        warns = [f"- {d['file']}: {c['check']} – {c['detail']}" for d in self.deliverables for c in d["qc"] if c["status"] in ("WARN", "FAIL")]
        lines += warns or ["- geen"]
        lines += ["", "## Stappen", ""] + [f"- {l['step']}: {l['status']}" + (f" ({l.get('seconds')} s)" if l.get("seconds") else "") for l in self.log]
        lines += ["", "> Niets is gepubliceerd of geüpload. Publiceren gebeurt alleen na jouw expliciete toestemming."]
        (self.out / "RAPPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"\nRapport: {self.out / 'RAPPORT.md'}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("brief")
    p.add_argument("--out")
    p.add_argument("--dry-run", action="store_true", help="toon alleen het plan (commando's), voer niets uit")
    a = p.parse_args()
    bp = Path(a.brief).resolve()
    if not bp.exists():
        sys.exit(f"FOUT: brief niet gevonden: {bp}")
    brief = json.loads(bp.read_text(encoding="utf-8"))
    for k in ("name", "type"):
        if k not in brief:
            sys.exit(f"FOUT: veld '{k}' ontbreekt in de brief")
    if brief.get("publish"):
        print("Let op: 'publish' in de brief wordt genegeerd. Publiceren vraagt altijd expliciete toestemming.", file=sys.stderr)
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"FOUT: {tool} ontbreekt (zie ffmpeg-studio/README.md)")
    d = brief.get("duration")
    if d is not None and not (5 <= float(d) <= 900):
        sys.exit("FOUT: duration moet tussen 5 en 900 seconden (15 min) liggen")
    if int(brief.get("res", 1080)) not in (720, 1080, 2160):
        sys.exit("FOUT: res moet 720, 1080 (Full HD) of 2160 (4K) zijn")
    out = Path(a.out or bp.parent / "out" / brief["name"]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    prod = Prod(brief, bp.parent, out, a.dry_run)
    fn = {"photo-promo": prod.photo_promo, "html": prod.html, "live-loop": prod.live_loop, "remotion": prod.remotion}.get(brief["type"])
    if not fn:
        sys.exit(f"FOUT: onbekend type '{brief['type']}' (photo-promo, html, live-loop, remotion)")
    fn()
    prod.report()
    failed = [d for d in prod.deliverables if d["qc_passed"] is False]
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
