# Website-designer

Visuele richting, design tokens, typografische schaal, kleurcontrast (WCAG) en component-/motion-specificaties als overdracht naar de developer.

In Claude Code: typ `/website-designer` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/website-designer` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
node ~/.claude/skills/website-designer/scripts/contrast.mjs "#0e0f14" "#f4f1ea" "#ff7a45"
node ~/.claude/skills/website-designer/scripts/type-scale.mjs --base 18 --ratio 1.25
cp ~/.claude/skills/website-designer/templates/design-tokens.css src/styles/
```

## Licenties

Scripts en sjablonen: MIT.

## Foutafhandeling

- Contrast FAIL: donkerder accent of tekst in de inktkleur op het accent (zie uitvoer: AA / AA large / AAA).

## Test

```bash
bash ~/.claude/skills/website-designer/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
