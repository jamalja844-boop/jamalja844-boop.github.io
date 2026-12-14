# Remotion-video

Programmeerbare video's in React/TypeScript: reclamefilm van foto's (Ken Burns + overgangen), logo-reveal, intro/outro, ondertitels (incl. Arabisch RTL), voice-over en muziek met ducking. Composities voor 16:9, 9:16 en 1:1; duur 5-900 s via props.

In Claude Code: typ `/remotion-video` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/remotion-video` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/remotion-video/templates/promo ./mijn-promo && cd mijn-promo && npm install
# foto's in public/, teksten/duur/muziek in props.json
npm run studio            # live preview in de browser
npm run render            # 16:9 → out/promo-16x9.mp4
npm run render:vertical   # 9:16   |  render:square 1:1  |  render:4k  |  render:logo
```

## Licenties

Remotion 4.0.549 — **eigen licentie**: gratis voor particulieren en bedrijven met maximaal 3 medewerkers; grotere bedrijven hebben een betaalde company license nodig (remotion.dev/license). React (MIT).

## Foutafhandeling

- `ENOTFOUND remotion.media` / browser-download geblokkeerd: geef een bestaande Chrome op met `--browser-executable=/pad/naar/chrome` of `REMOTION_BROWSER_EXECUTABLE`.
- Afbeelding niet gevonden: bestanden moeten in `public/` staan en via `staticFile()` worden geladen.
- Langzame render: `--concurrency=50%`, of eerst `--scale=0.5` voor een proefversie.

## Test

```bash
bash ~/.claude/skills/remotion-video/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
