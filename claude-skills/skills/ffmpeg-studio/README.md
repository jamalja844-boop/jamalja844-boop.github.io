# FFmpeg-studio

De video-motor: foto → video (zoom, pan, Ken Burns, parallax), reclamefilms van meerdere foto's met 19 overgangen, titels/CTA, voice-over + muziek met ducking en loudness-normalisatie, reframe 16:9/9:16/1:1/4:5, export Full HD/4K/ProRes, compressie, naadloze loops voor YouTube Live/OBS, ondertitels inbranden, GIF/thumbnail — plus automatische QC.

In Claude Code: typ `/ffmpeg-studio` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/ffmpeg-studio` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Python ≥ 3.10 (alleen standaardbibliotheek)
- Optioneel: hunspell + woordenboeken (nl, en, ar, pl, tr) voor spellingcontrole, Noto-fonts, espeak-ng (testspraak)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
S=~/.claude/skills/ffmpeg-studio/scripts
python3 $S/studio.py photo2video foto.jpg -o clip.mp4 --motion ken-burns --duration 6
python3 $S/studio.py slideshow *.jpg -o promo.mp4 --total 30 --aspect 9:16 --title "Nieuw" --cta "Bestel nu" --voice vo.wav --music muziek.mp3
python3 $S/studio.py export promo.mp4 -o promo-4k.mp4 --res 2160
python3 $S/studio.py loop achtergrond.mp4 -o live.mp4 --hours 2      # YouTube Live / OBS
python3 $S/studio.py burnsubs promo.mp4 --subs promo.srt -o promo-sub.mp4
python3 $S/qc.py promo.mp4 --expect 1080x1920 --require-audio --subs promo.srt --lang nl
```

## Licenties

FFmpeg (LGPL/GPL, afhankelijk van de build). Scripts: MIT.

## Foutafhandeling

- Exitcode 1 = invoerfout, 2 = ffmpeg-fout; `STUDIO_DEBUG=1` toont het volledige ffmpeg-commando.
- `ondertitels lijken niet zichtbaar`: de zelfcontrole vond geen tekst in beeld — controleer font en tijdcodes.
- QC `FAIL` bij loudness: gebruik `studio.py mix` (normaliseert naar -14 LUFS).

## Test

```bash
bash ~/.claude/skills/ffmpeg-studio/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
