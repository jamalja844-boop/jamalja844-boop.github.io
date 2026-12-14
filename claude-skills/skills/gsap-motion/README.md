# GSAP-motion

Timelines, tekstanimaties (SplitText), scrollanimaties (ScrollTrigger) en overgangen — voor video (timeline-sjabloon) en websites (scroll-sjabloon).

In Claude Code: typ `/gsap-motion` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/gsap-motion` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/gsap-motion/templates/timeline ./intro && cd intro && npm install
npm run render            # 16:9   |  npm run render:vertical  (9:16)
cp -r ~/.claude/skills/gsap-motion/templates/scroll ./scroll && cd scroll && npm install && npm start
```

## Licenties

GSAP 3.15.1 — gratis 'Standard No-Charge'-licentie (ook commercieel); alle plugins (SplitText, ScrollTrigger, MorphSVG …) inbegrepen. Niet toegestaan: een tool bouwen die concurreert met Webflow.

## Foutafhandeling

- Video bevriest: in video-modus nooit `tl.play()` gebruiken; de renderer stuurt via `window.__seek`.
- ScrollTrigger-posities kloppen niet: `ScrollTrigger.refresh()` na laden van fonts/afbeeldingen.

## Test

```bash
bash ~/.claude/skills/gsap-motion/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
