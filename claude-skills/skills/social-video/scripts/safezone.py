#!/usr/bin/env python3
"""safezone.py — controlebeeld met de 'veilige zones' van social-platforms (lokaal, alleen ffmpeg).

Platforms leggen knoppen, gebruikersnaam en bijschrift over de video. Tekst, logo en ondertitels moeten
binnen de veilige zone blijven. Dit script maakt van een frame (of afbeelding) een PNG met de
afgedekte zones in rood, zodat je (of Claude met de Read-tool) kunt zien of er iets onder valt.

De marges zijn richtwaarden (eind 2026, afgerond, aan verandering onderhevig) als fractie van breedte/hoogte:
  tiktok   boven 0.13  onder 0.25  rechts 0.15  links 0.05
  reels    boven 0.14  onder 0.22  rechts 0.12  links 0.05
  shorts   boven 0.12  onder 0.22  rechts 0.15  links 0.05
  youtube / linkedin / facebook / instagram / web: kleine marge 0.05 rondom (titelveilig gebied)

Gebruik:
  safezone.py video.mp4 --platform tiktok -o check.png [--at 3.5]
  safezone.py frame.png --platform reels -o check.png
  safezone.py --list
Exitcode 0 = gemaakt, 1 = fout.
"""
from __future__ import annotations

import argparse
import subprocess
import sys

ZONES = {
    "tiktok": (0.13, 0.25, 0.05, 0.15),
    "reels": (0.14, 0.22, 0.05, 0.12),
    "shorts": (0.12, 0.22, 0.05, 0.15),
}
DEFAULT = (0.05, 0.05, 0.05, 0.05)
PLATFORMS = ["tiktok", "reels", "shorts", "youtube", "instagram", "facebook", "linkedin", "web"]


def margins(platform: str) -> tuple[float, float, float, float]:
    return ZONES.get(platform, DEFAULT)


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("input", nargs="?")
    p.add_argument("--platform", choices=PLATFORMS)
    p.add_argument("-o", "--out")
    p.add_argument("--at", type=float, help="tijdstip in seconden (standaard: midden van de video)")
    p.add_argument("--list", action="store_true")
    a = p.parse_args()
    if a.list:
        for k in PLATFORMS:
            t, b, l, r = margins(k)
            print(f"{k:10} boven {t:.0%}  onder {b:.0%}  links {l:.0%}  rechts {r:.0%}")
        return 0
    if not (a.input and a.platform and a.out):
        p.error("geef input, --platform en -o")
    t, b, l, r = margins(a.platform)
    seek = []
    if a.at is not None:
        seek = ["-ss", str(a.at)]
    elif not a.input.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
        d = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.input],
                           capture_output=True, text=True).stdout.strip()
        seek = ["-ss", str(float(d or 0) / 2)]
    red = "red@0.45"
    boxes = ",".join([
        f"drawbox=x=0:y=0:w=iw:h=ih*{t}:color={red}:t=fill",
        f"drawbox=x=0:y=ih*(1-{b}):w=iw:h=ih*{b}:color={red}:t=fill",
        f"drawbox=x=0:y=ih*{t}:w=iw*{l}:h=ih*(1-{t}-{b}):color={red}:t=fill",
        f"drawbox=x=iw*(1-{r}):y=ih*{t}:w=iw*{r}:h=ih*(1-{t}-{b}):color={red}:t=fill",
        f"drawbox=x=iw*{l}:y=ih*{t}:w=iw*(1-{l}-{r}):h=ih*(1-{t}-{b}):color=lime@0.9:t=4",
    ])
    cmd = ["ffmpeg", "-v", "error", "-y", *seek, "-i", a.input, "-frames:v", "1", "-vf", boxes, a.out]
    rc = subprocess.run(cmd).returncode
    if rc:
        print("FOUT: ffmpeg kon het controlebeeld niet maken")
        return 1
    print(f"✔ {a.out}: rood = afgedekt door {a.platform}-interface, groen kader = veilige zone")
    return 0


if __name__ == "__main__":
    sys.exit(main())
