# Three.js 3D

3D-logo's (SVG-extrusie), producten, belichting, materialen en camerabewegingen — interactief op websites of frame-exact gerenderd naar video (ook transparant).

In Claude Code: typ `/threejs-3d` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/threejs-3d` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Node.js ≥ 20 (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; Ubuntu: via nodesource of `nvm`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Playwright + Chromium voor frame-exacte rendering (geïnstalleerd door `install.sh` in `~/.claude/studio`)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
cp -r ~/.claude/skills/threejs-3d/templates/logo3d ./logo3d && cd logo3d && npm install
# vervang assets/logo.svg door je eigen logo
npm run render         # 1920x1080 MP4
npm run render:4k      # 3840x2160
npm run render:alpha   # transparante MOV voor montage
```

## Licenties

three 0.187.0 (MIT).

## Foutafhandeling

- Zwart beeld zonder GPU: de renderer gebruikt SwiftShader (software) — trager maar correct.
- Logo te groot/klein: pas `scale` in `index.html` aan; SVG-paden moeten gesloten zijn voor extrusie.

## Test

```bash
bash ~/.claude/skills/threejs-3d/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
