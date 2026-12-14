#!/usr/bin/env python3
"""
make_fixtures.py - maakt rechtenvrij testmateriaal (alles zelf gegenereerd):
  photo1..4.jpg   3000x2000 'foto's' (kleurverlopen + patronen)
  logo.png        transparant logo (cirkel)
  fg.png          transparante voorgrond voor parallax
  music.wav       30 s synthetische achtergrondmuziek (akkoorden)
  voice.wav       gesproken tekst met pauzes (espeak-ng indien aanwezig, anders toon-bursts)
  speech_<lang>.wav  korte zinnen per taal (alleen met espeak-ng)

Gebruik: make_fixtures.py <uitvoermap> [--langs nl,en,ar,pl,tr]
"""
import argparse
import shutil
import subprocess
import sys
from pathlib import Path

SENTENCES = {
    "nl": "Welkom bij onze nieuwe collectie. Ontdek de kwaliteit en het vakmanschap van ons team.",
    "en": "Welcome to our new collection. Discover the quality and craftsmanship of our team.",
    "ar": "مرحبا بكم في مجموعتنا الجديدة. اكتشفوا الجودة والحرفية لفريقنا.",
    "pl": "Witamy w naszej nowej kolekcji. Odkryj jakość i kunszt naszego zespołu.",
    "tr": "Yeni koleksiyonumuza hoş geldiniz. Ekibimizin kalitesini ve ustalığını keşfedin.",
}


def ff(*a):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-y", "-loglevel", "error", *a], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"ffmpeg-fout: {r.stderr[-800:]}")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--langs", default="nl,en")
    a = p.parse_args()
    if not shutil.which("ffmpeg"):
        raise SystemExit("FOUT: ffmpeg niet gevonden")
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    palettes = [("0x0f2027", "0x2c5364"), ("0xff7e5f", "0xfeb47b"), ("0x00b09b", "0x96c93d"), ("0x8e2de2", "0x4a00e0")]
    for i, (c0, c1) in enumerate(palettes, 1):
        ff("-f", "lavfi", "-i", f"gradients=s=3000x2000:c0={c0}:c1={c1}:x0=0:y0=0:x1=3000:y1=2000:d=1",
           "-f", "lavfi", "-i", "testsrc2=s=1200x800:d=1",
           "-filter_complex", "[1:v]format=rgba,colorchannelmixer=aa=0.55[t];[0:v][t]overlay=(W-w)/2:(H-h)/2",
           "-frames:v", "1", "-q:v", "2", str(out / f"photo{i}.jpg"))
    circle = "geq=r='255':g='200':b='60':a='if(lte(hypot(X-W/2,Y-H/2),W/2-4),255,0)'"
    ff("-f", "lavfi", "-i", "color=c=black:s=600x600:d=1", "-vf", f"format=rgba,{circle}", "-frames:v", "1", str(out / "logo.png"))
    ff("-f", "lavfi", "-i", "color=c=black:s=900x1400:d=1", "-vf",
       "format=rgba,geq=r='240':g='240':b='245':a='if(lte(hypot((X-W/2)*1.0,(Y-H*0.55)*0.65),W/2-10),255,0)'",
       "-frames:v", "1", str(out / "fg.png"))
    ff("-f", "lavfi", "-i", "sine=f=220:d=30", "-f", "lavfi", "-i", "sine=f=277.18:d=30",
       "-f", "lavfi", "-i", "sine=f=329.63:d=30", "-filter_complex",
       "[0][1][2]amix=inputs=3,tremolo=f=2:d=0.4,volume=0.6,aformat=channel_layouts=stereo", "-ar", "48000",
       str(out / "music.wav"))
    espeak = shutil.which("espeak-ng") or shutil.which("espeak")
    if espeak:
        tmp = []
        for j, (lang, txt) in enumerate([("nl", SENTENCES["nl"]), ("nl", "Dit is een test met een lange stilte."),
                                         ("nl", "En hier gaat de tekst weer verder.")]):
            f = out / f"_v{j}.wav"
            subprocess.run([espeak, "-v", lang, "-s", "150", "-w", str(f), txt], check=True)
            tmp.append(f)
        ff("-i", str(tmp[0]), "-i", str(tmp[1]), "-i", str(tmp[2]), "-filter_complex",
           "[0]apad=pad_dur=0.6[a0];[1]apad=pad_dur=3.0[a1];[a0][a1][2]concat=n=3:v=0:a=1,aresample=48000",
           str(out / "voice.wav"))
        for f in tmp:
            f.unlink()
        for lang in a.langs.split(","):
            if lang in SENTENCES:
                v = {"ar": "ar", "pl": "pl", "tr": "tr", "en": "en-us", "nl": "nl"}[lang]
                subprocess.run([espeak, "-v", v, "-s", "140", "-w", str(out / f"speech_{lang}.wav"), SENTENCES[lang]],
                               check=True)
    else:
        ff("-f", "lavfi", "-i", "sine=f=440:d=2", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono:d=3",
           "-f", "lavfi", "-i", "sine=f=330:d=2", "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-ar", "48000",
           str(out / "voice.wav"))
        print("Let op: espeak-ng ontbreekt; voice.wav bevat tonen i.p.v. spraak.", file=sys.stderr)
    print(f"OK fixtures in {out}")


if __name__ == "__main__":
    main()
