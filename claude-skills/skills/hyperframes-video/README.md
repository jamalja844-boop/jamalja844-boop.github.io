# HyperFrames-video

HTML/CSS/JS-composities omzetten naar MP4 of transparante MOV/WebM. Twee routes: de officiële `hyperframes` CLI (HeyGen, Apache-2.0) en de lokale renderer `scripts/render-html.mjs` die elke pagina met `window.__seek`/`__duration` of `window.__timelines` frame-exact rendert met een virtuele klok.

In Claude Code: typ `/hyperframes-video` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/hyperframes-video` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/hyperframes-video/templates/promo ./promo && cd promo && npm install
npm run render:local                                    # lokale renderer → out/promo.mp4
HYPERFRAMES_NO_TELEMETRY=1 npx hyperframes@0.10.42 render  # officiële CLI
node ~/.claude/skills/hyperframes-video/scripts/render-html.mjs --input index.html --aspect 9:16 --out out/v.mp4
node .../render-html.mjs --input index.html --alpha --out out/overlay.mov   # transparant (ProRes 4444)
```

## Licenties

hyperframes 0.10.42 (Apache-2.0). GSAP 3.15.1 (gratis 'Standard No-Charge'-licentie, alle plugins inbegrepen).

## Foutafhandeling

- `geen duur gevonden`: zet `data-duration` op de compositie of `window.__duration`; de melding toont ook paginafouten.
- `node_modules ontbreekt`: eerst `npm install` in de projectmap.
- `hyperframes init` installeert standaard extra skills in ~/.claude/skills: gebruik `--skip-skills` om je configuratie ongemoeid te laten.
- Render hangt: de renderer negeert de returnwaarde van `__seek` (GSAP-timelines zijn 'thenable'); zorg dat `__seek` synchroon is.

## Test

```bash
bash ~/.claude/skills/hyperframes-video/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
