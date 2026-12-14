# Auto-editor

Stiltes detecteren en veilig verwijderen of inkorten — standaard eerst analyse; het origineel wordt nooit overschreven. Export naar Premiere, DaVinci Resolve, Final Cut, Shotcut en Kdenlive.

In Claude Code: typ `/auto-editor` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/auto-editor` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- `auto-editor==31.12.0` (pip, in `~/.claude/studio/.venv`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`) — fallback als auto-editor ontbreekt

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
PY=~/.claude/studio/.venv/bin/python; E=~/.claude/skills/auto-editor/scripts/silence.py
$PY $E opname.mp4                       # alleen analyse
$PY $E opname.mp4 --apply                # → opname_cut.mp4
$PY $E opname.mp4 --max-pause 0.5 --apply  # pauzes inkorten i.p.v. weghalen
$PY $E opname.mp4 --export resolve       # tijdlijn voor DaVinci Resolve
```

## Licenties

auto-editor (Unlicense / publiek domein).

## Foutafhandeling

- Woorden afgekapt: verhoog `--margin` (0.5) of verlaag `--threshold` (-45).
- Ruisige opname: eerst `studio.py voiceclean`, of `--threshold -35`.

## Test

```bash
bash ~/.claude/skills/auto-editor/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
