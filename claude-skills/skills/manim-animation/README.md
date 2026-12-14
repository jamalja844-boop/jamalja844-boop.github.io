# Manim

Infographics, grafieken, stroomdiagrammen en educatieve animaties met Manim Community (Python). Sjablonen werken zonder LaTeX.

In Claude Code: typ `/manim-animation` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/manim-animation` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Python ≥ 3.10 + `manim==0.22.1` (in `~/.claude/studio/.venv`)
- pango/cairo (macOS: `brew install pango cairo pkg-config`; Ubuntu: `sudo apt install libpango1.0-dev libcairo2-dev pkg-config`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Optioneel LaTeX (MiKTeX/MacTeX/TeX Live) voor `MathTex`

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
PY=~/.claude/studio/.venv/bin/python
$PY -m manim -qh ~/.claude/skills/manim-animation/templates/scenes.py Infographic     # 1080p
$PY -m manim -qk ... Flowchart                     # 4K
$PY -m manim -qh -r 1080,1920 ... MultilingualTitle  # verticaal 9:16
```

## Licenties

Manim Community 0.22.1 (MIT).

## Foutafhandeling

- `pangocairo not found` bij installatie: installeer pango/cairo dev-pakketten (zie boven).
- `LaTeX not found`: gebruik `Text`/`MarkupText` i.p.v. `Tex`/`MathTex`, of installeer LaTeX.

## Test

```bash
bash ~/.claude/skills/manim-animation/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
