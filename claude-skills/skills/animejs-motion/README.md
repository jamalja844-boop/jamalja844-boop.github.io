# Anime.js-motion

Logo-reveals (SVG-lijn tekenen), tekst per letter, staggers en UI-animaties met Anime.js v5.

In Claude Code: typ `/animejs-motion` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/animejs-motion` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/animejs-motion/templates/logo-text ./logo && cd logo && npm install
npm run render
```

## Licenties

animejs 5.0.1 (MIT).

## Foutafhandeling

- `anime is not a function`: v5 heeft een modulaire API (`createTimeline`, `animate`, `stagger`) — v3-voorbeelden werken niet.

## Test

```bash
bash ~/.claude/skills/animejs-motion/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
