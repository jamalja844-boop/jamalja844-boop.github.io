# mo.js-effecten

Bursts, confetti, ringen en motion-accenten — als transparante overlay (MOV/WebM) voor montage of op websites.

In Claude Code: typ `/mojs-effects` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/mojs-effects` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/mojs-effects/templates/effects ./fx && cd fx && npm install
npm run render          # MP4 met achtergrond
npm run render:alpha    # transparante MOV
```

## Licenties

@mojs/core 1.7.1 (MIT).

## Foutafhandeling

- Deeltjes onzichtbaar in render: gebruik `tl.setProgress()` in `__seek` (zie sjabloon), niet `tl.play()`.

## Test

```bash
bash ~/.claude/skills/mojs-effects/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
