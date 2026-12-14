# Creative director (orchestrator)

Analyseert een opdracht, kiest de juiste skills en voert een productiebrief uit: renders in alle formaten, ondertitels, audio en automatische QC → `manifest.json` + `RAPPORT.md`. Publiceert nooit.

In Claude Code: typ `/creative-director` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/creative-director` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Alle andere skills (zelfde map)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Python ≥ 3.10 (`~/.claude/studio/.venv/bin/python` voor ondertitels)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp ~/.claude/skills/creative-director/templates/brief.example.json brief.json   # invullen
~/.claude/studio/.venv/bin/python ~/.claude/skills/creative-director/scripts/produce.py brief.json --dry-run
~/.claude/studio/.venv/bin/python ~/.claude/skills/creative-director/scripts/produce.py brief.json
```

## Licenties

MIT.

## Foutafhandeling

- `duur moet tussen 5 en 900 s liggen`: 15 s tot 15 min worden ondersteund.
- Een `publish`-veld in de brief wordt bewust genegeerd.
- Bekijk `RAPPORT.md`: elke afgekeurde QC-controle staat erin met de reden.

## Test

```bash
bash ~/.claude/skills/creative-director/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
