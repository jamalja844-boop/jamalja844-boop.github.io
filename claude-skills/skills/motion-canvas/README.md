# Motion Canvas

Generator-gebaseerde motion graphics en uitlegvideo's in TypeScript, met editor (Vite) en headless MP4-export.

In Claude Code: typ `/motion-canvas` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/motion-canvas` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/motion-canvas/templates/explainer ./explainer && cd explainer && npm install
npm start                                   # editor op http://localhost:9000
node ~/.claude/skills/motion-canvas/scripts/render.mjs --project . --out out/explainer.mp4   # headless
```

## Licenties

@motion-canvas/* 3.17.2 (MIT). Vite 5.4.21 (MIT) — Motion Canvas 3 vereist Vite 4/5.

## Foutafhandeling

- `Render`-knop niet gevonden: controleer dat `src/project.meta` de ffmpeg-exporter gebruikt.
- Vite-fout `plugin is not a function`: gebruik de default-interop in `vite.config.ts` zoals in het sjabloon.

## Test

```bash
bash ~/.claude/skills/motion-canvas/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
