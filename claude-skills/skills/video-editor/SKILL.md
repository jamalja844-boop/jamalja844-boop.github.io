---
name: video-editor
description: Montage van bestaande video-opnames - knippen en inkorten (trim), stiltes en pauzes verwijderen zonder spraak af te kappen (auto-editor), clips samenvoegen, beeldverhouding wijzigen (reframe 16:9/9:16/1:1), logo/watermerk, titels, ondertitels, voice-over opschonen, muziek mixen met ducking, loudness normaliseren, comprimeren en exporteren naar Full HD/4K, plus NLE-tijdlijnen voor Premiere, DaVinci Resolve en Final Cut. Origineel blijft altijd onaangeroerd. Gebruik bij "knip dit", "haal de stiltes eruit", "maak deze clip korter", "voeg mijn logo toe", "exporteer voor YouTube". Use for editing existing footage.
---

# Video-editor (workflow)

```bash
PY=~/.claude/studio/.venv/bin/python; S=~/.claude/skills/ffmpeg-studio/scripts/studio.py
E=~/.claude/skills/auto-editor/scripts/silence.py; Q=~/.claude/skills/ffmpeg-studio/scripts/qc.py
```
| Taak | Commando |
|---|---|
| Info | `$PY $S probe opname.mp4` |
| Stiltes analyseren (wijzigt niets) | `$PY $E opname.mp4 --json stiltes.json` |
| Stiltes inkorten (na toestemming) | `$PY $E opname.mp4 --apply --max-pause 0.4` → `opname_cut.mp4` |
| Tijdlijn voor NLE | `$PY $E opname.mp4 --export resolve` (of premiere, final-cut-pro, shotcut, kdenlive) |
| Fragment knippen | `$PY $S trim in.mp4 -o deel.mp4 --start 12.5 --end 47` |
| Clips samenvoegen | `$PY $S concat intro.mp4 deel.mp4 outro.mp4 -o geheel.mp4` |
| Voice opschonen | `$PY $S voiceclean stem.wav -o stem_schoon.wav` |
| Voice + muziek onder video (ducking, −14 LUFS) | `$PY $S mix video.mp4 --voice stem.wav --music muziek.mp3 -o gemixt.mp4` |
| Logo | `$PY $S logo in.mp4 -o uit.mp4 --logo logo.png --pos tr --size 0.12 --opacity 0.9` |
| Titel / CTA | `$PY $S title in.mp4 -o uit.mp4 --text "Nu open" --start 1 --duration 3` (`--style cta` voor een CTA) |
| Ondertitels | skill `subtitle-generator` (`subtitles.py in.mp4 --lang nl --burn`) |
| Formaat wijzigen | `$PY $S reframe in.mp4 -o v.mp4 --aspect 9:16 --mode blur` |
| Export per platform | `$PY $S export in.mp4 -o yt.mp4 --platform youtube` · `--res 2160` voor 4K |
| Comprimeren | `$PY $S compress in.mp4 -o klein.mp4 --target-mb 50` |
| Snelle preview | `$PY $S preview in.mp4 -o preview.mp4` (480p) |
| Controle | `$PY $Q uit.mp4 --expect 1920x1080 --require-audio` |
Elk commando heeft `--help`. Bestaande opties kunnen per versie verschillen: controleer met `--help` vóór gebruik.

## Werkwijze
1. `probe` en vragen wat het doel is (platform, lengte, stijl).
2. Niet-destructief: elk resultaat is een **nieuw bestand**; het origineel wordt nooit overschreven.
3. Stiltes: eerst analyse tonen (aantal, tijdwinst), pas na "ja" `--apply`. Standaardmarges beschermen spraak (0.35 s marge, min. 0.8 s stilte).
4. Bij elke stap QC en een frame bekijken (`thumbnail`) bij visuele wijzigingen (logo, titel, ondertitels, reframe).
5. Lever op met preview en QC-rapport. Niet publiceren zonder toestemming.

## Voorbeelden
- "Haal de stiltes uit mijn vlog en maak er een Short van" → analyse → `--apply --max-pause 0.4` → ondertitels `--vertical --burn` → `export --platform shorts`.
- "Plak intro, interview en outro aan elkaar met mijn logo" → `concat` → `logo` → `export --platform youtube`.
- "Lever een tijdlijn voor DaVinci" → `silence.py --export resolve` (de gebruiker opent het .fcpxml-bestand zelf).

## Installatievereisten
FFmpeg met libass; `~/.claude/studio/.venv` met auto-editor (fallback: ffmpeg `silencedetect`) en faster-whisper. Controle: `system-check`.

## Foutdetectie
- `bestand heeft geen audiospoor` → stiltedetectie onmogelijk; alleen visuele bewerkingen.
- Concat geeft haperingen → clips met verschillende fps/resolutie: `concat` normaliseert, controleer met `probe`.
- Ondertitels onzichtbaar → libass ontbreekt (`system-check`), of font niet aanwezig.
- QC `CONTROLEER` na knippen → duur wijkt af; kijk de knippunten na (`--json`).

## Testprocedure
`bash ~/.claude/skills/video-editor/tests/test.sh`: testopname met stiltes → analyse → knippen (korter, nog steeds spraak) → trim → logo → export 1080p → QC.

## Beveiliging
Alles lokaal; originelen blijven intact; geen uploads. Opnames van personen alleen met hun toestemming verwerken/publiceren.

## Onderhoud & updates
auto-editor en faster-whisper via `skill-manager check-updates`. Documentatie: auto-editor (auto-editor.com), FFmpeg-filters (ffmpeg.org/ffmpeg-filters.html), EBU R128 (tech.ebu.ch/publications/r128).
