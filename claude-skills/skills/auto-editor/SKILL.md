---
name: auto-editor
description: Stiltes in video- of audio-opnames detecteren en optioneel verwijderen of inkorten met auto-editor, zonder gesproken tekst af te kappen (veilige marges, minimale stilteduur, crossfades). Standaard alleen analyse; knippen pas na bevestiging. Kan ook een tijdlijn exporteren voor Premiere, DaVinci Resolve, Final Cut, Shotcut of Kdenlive. Use for silence detection/removal and jump-cut editing of talking-head videos, podcasts and voice-overs.
---

# Auto-Editor: stiltes veilig verwijderen

`scripts/silence.py` gebruikt auto-editor 31 (Unlicense), met een fallback naar ffmpeg `silencedetect`.

## Werkwijze (verplicht in deze volgorde)
1. **Analyseer** (wijzigt niets): `python silence.py opname.mp4 --json stiltes.json`
2. Toon de gebruiker het aantal stiltes, de tijden en hoeveel tijd het scheelt. **Vraag of er geknipt mag worden.**
3. **Knip** (nieuw bestand, het origineel blijft intact): `python silence.py opname.mp4 --apply`, of met natuurlijke pauzes: `--apply --max-pause 0.5`
4. Controleer: `qc.py opname_cut.mp4` en luister/kijk steekproefsgewijs naar de knippunten (`--json` bevat ze).

```bash
PY=~/.claude/studio/.venv/bin/python; S=~/.claude/skills/auto-editor/scripts/silence.py
$PY $S podcast.wav                                   # rapport
$PY $S vlog.mp4 --apply --max-pause 0.4              # strak, maar met ademruimte
$PY $S vlog.mp4 --threshold -35 --apply              # ruisige opname
$PY $S vlog.mp4 --export resolve                     # .fcpxml voor DaVinci Resolve (handmatig nakijken)
```

## Spraakbescherming (standaardwaarden)
| Instelling | Standaard | Betekenis |
|---|---|---|
| `--threshold` | -40 dB | onder dit niveau = stil |
| `--min-silence` | 0.8 s | kortere pauzes worden nooit geknipt (natuurlijk ritme blijft) |
| `--margin` | 0.35 s | blijft vóór en na spraak staan (geen afgekapte medeklinkers of adem) |
| crossfade | 30 ms | geen klikjes bij knippunten |

Een marge kleiner dan 0.15 s geeft een waarschuwing. Pas de standaardwaarden niet agressiever aan zonder het de gebruiker te vragen.

## Foutafhandeling
- `bestand heeft geen audiospoor`: stiltedetectie is niet mogelijk.
- auto-editor niet gevonden: de ffmpeg-fallback wordt gebruikt (zonder NLE-export). Installeren: `pip install auto-editor`.
- Uitvoerduur wijkt af: de status `CONTROLEER` met exitcode 2. Bekijk het resultaat handmatig.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- auto-editor in `~/.claude/studio/.venv` (install.sh) (fallback: ffmpeg silencedetect)
- FFmpeg met libass
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/auto-editor/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Origineel wordt nooit overschreven; knippen alleen na bevestiging.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- auto-editor verandert regelmatig van CLI; na een update `tests/test.sh` draaien.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- auto-editor.com
- github.com/WyattBlue/auto-editor
