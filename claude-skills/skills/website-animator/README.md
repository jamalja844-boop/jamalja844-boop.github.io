# Website-animator

Scroll-verhalen (gepinde horizontale galerij, parallax, tellers, voortgangsbalk) en een interactieve Three.js-productviewer (slepen, knoppen, toetsenbord), plus een automatische motion-check.

In Claude Code: typ `/website-animator` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/website-animator` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/website-animator/templates/scroll-story ./story && cd story && npm install && npm start
node ~/.claude/skills/website-animator/scripts/check-motion.mjs --dir .   # scroll, CLS, lange taken, reduced motion, canvas
```

## Licenties

GSAP 3.15.1 (Standard No-Charge), three 0.187.0 (MIT).

## Foutafhandeling

- `lange taken` WARN met 'software-WebGL': de machine heeft geen GPU; herhaal op een gewone computer.
- `reduced motion: inhoud onzichtbaar`: gebruik `gsap.from()` zodat de eindtoestand zichtbaar is, en sla animaties over bij reduce.

## Test

```bash
bash ~/.claude/skills/website-animator/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
