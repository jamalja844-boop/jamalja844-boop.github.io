---
name: ffmpeg-studio
description: Videomontage, audiobewerking, beeldconversie, compressie en export met FFmpeg. Gebruik bij foto's omzetten naar video (zoom, pan, Ken Burns, parallax), meerdere foto's tot één reclamefilm met overgangen, voice-over en rechtenvrije muziek mixen (ducking, loudness), formaat wijzigen (16:9, 9:16, 1:1), Full HD/4K-export, comprimeren, naadloze loops voor YouTube Live/OBS, ondertitels inbranden, en automatische kwaliteitscontrole (resolutie, audio, spelling). Use for any ffmpeg video/audio edit, convert, compress, export or QC task.
---

# FFmpeg Studio

Kernmotor van de Video Studio. Twee scripts (alleen Python-standaardbibliotheek + `ffmpeg`/`ffprobe`):

- `scripts/studio.py`: montage en export (`--help` per subcommando)
- `scripts/qc.py`: automatische kwaliteitscontrole
- `scripts/make_fixtures.py`: rechtenvrij testmateriaal genereren

Pad na installatie: `~/.claude/skills/ffmpeg-studio/scripts/`. Gebruik `python3`.

## Wanneer gebruiken
- Lokale fotoanimatie: camerabeweging over een stilstaande foto. Dit is géén generatieve AI: er beweegt niets in de foto zelf.
- Snelle reclamefilms van foto's, audiomix, formaatvarianten, exports en compressie.
- Als laatste stap na elke andere video-skill: `export` + `qc.py`.

## Recepten
```bash
S=~/.claude/skills/ffmpeg-studio/scripts
python3 $S/studio.py photo2video foto.jpg -o uit.mp4 --duration 6 --motion ken-burns --aspect 9:16 --res 1080
python3 $S/studio.py parallax --bg achtergrond.jpg --fg persoon.png -o parallax.mp4      # fg = vrijstaande PNG
python3 $S/studio.py slideshow a.jpg b.jpg c.jpg -o promo.mp4 --total 15 --transition slideleft \
        --title "Nieuwe collectie" --cta "Bestel nu" --voice vo.wav --music muziek.mp3 --aspect 16:9 --res 2160
python3 $S/studio.py mix video.mp4 --voice vo.wav --music muziek.mp3 -o gemixt.mp4      # ducking + -14 LUFS
python3 $S/studio.py voiceclean ruwe_vo.wav -o vo.wav
python3 $S/studio.py reframe in.mp4 -o in_9x16.mp4 --aspect 9:16 --mode blur            # crop | blur | pad
python3 $S/studio.py export in.mp4 -o yt_4k.mp4 --aspect 16:9 --res 2160 --preset social  # web | master | live-loop | hevc
python3 $S/studio.py compress in.mp4 -o klein.mp4 --target-mb 25
python3 $S/studio.py loop in.mp4 -o live.mp4 --crossfade 1.5 --hours 2                   # YouTube Live / OBS
python3 $S/studio.py burnsubs in.mp4 --subs nl.srt -o ondertiteld.mp4
python3 $S/studio.py concat intro.mp4 hoofd.mp4 outro.mp4 -o film.mp4
python3 $S/studio.py slideshow foto1.jpg eigen_clip.mp4 foto2.jpg -o reel.mp4 --total 30 --platform reels \
        --logo logo.png --logo-pos tr --music muziek.mp3                                   # foto's + eigen video + huisstijl
python3 $S/studio.py platforms                                                            # youtube, shorts, tiktok, reels, instagram, facebook, linkedin, web
python3 $S/studio.py export film.mp4 -o linkedin.mp4 --platform linkedin
python3 $S/studio.py logo film.mp4 --logo logo.png --pos br -o film_logo.mp4             # watermerk
python3 $S/studio.py trim opname.mp4 --start 12.5 --end 48 -o fragment.mp4
python3 $S/studio.py preview film.mp4 -o film_preview.mp4                                 # snelle 480p-preview, lokaal bekijken
python3 $S/qc.py film.mp4 --expect 1920x1080 --fps 30 --min-dur 14.5 --max-dur 15.5 --subs nl.srt --lang nl
```
Bewegingen: zoom-in, zoom-out, pan-left/right/up/down, ken-burns, static. Overgangen: fade, dissolve, wipeleft, slideleft, circleopen, radial, smoothleft, fadeblack, zoomin, pixelize, en meer (`slideshow --help`).

## Formaten en kwaliteit
| Aspect | Full HD | 4K |
|---|---|---|
| 16:9 (YouTube) | 1920x1080 | 3840x2160 |
| 9:16 (Reels/TikTok/Shorts) | 1080x1920 | 2160x3840 |
| 1:1 (feed) | 1080x1080 | 2160x2160 |

- Duur: 15 s tot 15 min (`--total`, of `--per` per foto). Voor lange films kun je hoofdstukken los renderen en met `concat` samenvoegen.
- Audio: social/YouTube -14 LUFS, true peak ≤ -1 dBTP (standaard in `mix`/`slideshow`).
- `live-loop`-preset: CBR en een keyframe elke 2 s (YouTube Live-eis). In OBS: Media Source en dan "Loop" aanvinken.

## Werkwijze
1. Controleer de invoer (`studio.py probe`). Vraag bij ontbrekende muziek of voice-over of de gebruiker eigen materiaal heeft. Download nooit zelf muziek en verzin geen licentie.
2. Render en draai daarna **altijd** `qc.py`. Los FAIL-meldingen op en draai QC opnieuw.
3. Lever een overzicht met bestanden, formaten en QC-resultaat. **Publiceer of upload nooit** zonder expliciete toestemming.

## Foutafhandeling
- Exitcode 1 = invoerfout (duidelijke melding), 2 = ffmpeg-fout (laatste regels stderr). Met `STUDIO_DEBUG=1` zie je het volledige commando.
- "subtitles filter not found": de FFmpeg-build mist libass. Installeer een volledige build (zie README).
- Haperende zoom: verhoog de bronresolutie van de foto (minimaal 2x de doelbreedte aanbevolen).

Zie `README.md` voor installatie, alle opties en tests (`tests/test.sh`).

## Installatievereisten
- FFmpeg met libass (filters xfade, zoompan, loudnorm, sidechaincompress, subtitles)
- Python ≥ 3.10 (alleen standaardbibliotheek)
- espeak-ng/hunspell optioneel
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/ffmpeg-studio/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Alleen lokale bestanden; geen uploads. Muziek alleen met licentie (bron vastleggen). Uitvoer overschrijft nooit de invoer.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- FFmpeg via de pakketbeheerder bijwerken; daarna `tests/test.sh` (controleert filters en encoders).
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- ffmpeg.org/documentation.html
- ffmpeg.org/ffmpeg-filters.html
- trac.ffmpeg.org/wiki/Encode/H.264
- tech.ebu.ch/publications/r128
