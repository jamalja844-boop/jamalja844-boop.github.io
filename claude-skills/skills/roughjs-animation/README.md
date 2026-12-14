# Rough.js-animatie

Handgetekende schetsen en whiteboard-uitleg die zichzelf 'tekenen' (SVG + stroke-dashoffset), renderbaar naar video.

In Claude Code: typ `/roughjs-animation` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/roughjs-animation` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/roughjs-animation/templates/sketch ./sketch && cd sketch && npm install
npm run render     # out/sketch.mp4
```

## Licenties

roughjs 4.6.6 (MIT).

## Foutafhandeling

- Lijnen springen per render: zet een vaste `seed` in de Rough-opties.

## Test

```bash
bash ~/.claude/skills/roughjs-animation/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
