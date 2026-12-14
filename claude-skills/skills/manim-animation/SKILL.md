---
name: manim-animation
description: Geanimeerde diagrammen, infographics, grafieken, stroomdiagrammen, wiskundige en educatieve uitlegvideo's met Manim Community (Python). Gebruik voor datavisualisatie-animaties, procesdiagrammen, tijdlijnen, vergelijkingen en meertalige titels (ook Arabisch, Turks, Pools). Use for Manim animations, animated charts and explainer diagrams.
---

# Manim-animatie

Sjabloon `templates/scenes.py` (manim 0.22.1), **zonder LaTeX**: alles met `Text` (Pango) en vormen.
- `Infographic`: staafgrafiek die opbouwt, waarden, markering
- `Flowchart`: stappen met pijlen (past zich automatisch aan voor 9:16)
- `MultilingualTitle`: nl / en / ar / pl / tr met morph-overgangen

## Snel starten
```bash
PY=~/.claude/studio/.venv/bin/python      # venv van het installatiescript (anders: python3 met manim)
cp ~/.claude/skills/manim-animation/templates/scenes.py . 
$PY -m manim -qm scenes.py Infographic                 # 720p30 snel testen
$PY -m manim -qh scenes.py Infographic                 # 1080p60
$PY -m manim -qk scenes.py Infographic                 # 4K
$PY -m manim -qh -r 1080,1920 scenes.py Flowchart      # verticaal 9:16
$PY -m manim -qh -r 1080,1080 scenes.py Infographic    # vierkant 1:1
$PY -m manim -qh -t --format=mov scenes.py MultilingualTitle   # transparant
```
Uitvoer in `media/videos/scenes/<kwaliteit>/`.

## Richtlijnen
- Gebruik `Text(..., font="Noto Sans")` en installeer Noto-fonts voor Arabisch (Noto Naskh Arabic).
- Vermijd `MathTex`, `Tex` en `BarChart`/`Axes`-labels als LaTeX niet geïnstalleerd is (die vereisen LaTeX). Bouw grafieken met `Rectangle` + `Text`.
- Houd scènes onder ~60 s en combineer ze met `ffmpeg-studio concat`. Voeg audio toe met `ffmpeg-studio mix`.
- Gebruik bij elke render `--disable_caching` als je assets wijzigen.

## Foutafhandeling
- `No such file or directory: 'latex'`: er wordt een LaTeX-object gebruikt. Vervang het door `Text`, of installeer TeX Live/MiKTeX (vraag eerst toestemming: groot).
- `pangocairo >= 1.30.0 is required` bij installeren: systeembibliotheken ontbreken (zie README: `libpango1.0-dev libcairo2-dev pkg-config` op Linux, `brew install pango cairo pkg-config` op macOS). Vraag toestemming voor systeemwijzigingen.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- Python ≥ 3.10 + manim in `~/.claude/studio/.venv` (install.sh)
- cairo/pango (+ pkg-config)
- FFmpeg met libass
- LaTeX optioneel
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/manim-animation/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Scènebestanden zijn Python-code: voer alleen eigen of gecontroleerde scènes uit.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- `pip install -U manim` alleen in de studio-venv, daarna `tests/test.sh`.
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- docs.manim.community
- github.com/ManimCommunity/manim
