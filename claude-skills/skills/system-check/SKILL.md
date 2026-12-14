---
name: system-check
description: Controleert de computer en Claude Code-installatie voor de video- en websitestudio - besturingssysteem, CPU/RAM/GPU, Claude Code, Node/npm, Python/pip/venv, Git, FFmpeg/FFprobe (met libass, xfade, loudnorm), Playwright en browsers, render-bibliotheken (cairo/pango/libass), fonts, hunspell-woordenboeken, studio-pakketten, geïnstalleerde skills en telemetrie-instellingen. Alleen lezen; wijzigt niets. Gebruik vóór een installatie, bij foutmeldingen over ontbrekende software, of als de gebruiker vraagt of alles werkt. Use for system checks, environment diagnostics and verifying the studio setup.
---

# Systeemcontrole

```bash
bash ~/.claude/skills/system-check/scripts/check.sh            # volledig overzicht
bash ~/.claude/skills/system-check/scripts/check.sh --short    # alleen waarschuwingen/problemen
bash ~/.claude/skills/system-check/scripts/check.sh --json systeem.json
```
`doctor.sh` in de repo roept hetzelfde script aan. Exitcode 0 = niets vereists ontbreekt, 1 = er ontbreekt iets vereists.
Symbolen: ✔ in orde, ! waarschuwing (werkt, maar beperkt), ✘ probleem, ○ optioneel.

## Wat er gecontroleerd wordt
- **Systeem**: OS, architectuur, CPU-kernen, RAM (< 8 GB = waarschuwing), GPU (NVIDIA/CUDA, Apple Silicon of geen).
- **Gereedschap**: Claude Code, git, Node ≥ 20, npm, Python ≥ 3.10, pip, venv, FFmpeg/FFprobe (+ filters `subtitles xfade zoompan loudnorm sidechaincompress`, encoders libx264/ProRes), espeak-ng, hunspell (nl/en/ar/pl/tr), LaTeX (optioneel).
- **Studio**: `~/.claude/studio/.venv` (faster-whisper, manim, auto-editor, whisperx optioneel), `~/.claude/studio/node_modules` (playwright, axe-core), Playwright-browsers, cairo/pango/libass.
- **Skills**: aantal skills in `~/.claude/skills`, geldige frontmatter, aanwezigheid van unslop-anything, hyperframes, remotion-best-practices en creative-director.
- **Veiligheid**: HyperFrames-telemetrie uit (`HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1`), rechten van `.env`-bestanden (600).

## Ontbrekende onderdelen installeren (altijd na toestemming)
| Onderdeel | macOS | Ubuntu/Debian | Windows |
|---|---|---|---|
| Node.js LTS | `brew install node` | nodesource of `nvm install --lts` | `winget install OpenJS.NodeJS.LTS` |
| Python 3.12+ | `brew install python` | `sudo apt install python3 python3-venv python3-pip` | `winget install Python.Python.3.12` |
| FFmpeg (libass) | `brew install ffmpeg` | `sudo apt install ffmpeg` | `winget install Gyan.FFmpeg` |
| cairo/pango (Manim) | `brew install pango cairo pkg-config` | `sudo apt install libcairo2-dev libpango1.0-dev pkg-config` | via pip-wheels |
| hunspell + nl/pl/tr | `brew install hunspell` + woordenboeken | `sudo apt install hunspell hunspell-nl hunspell-pl hunspell-tr` | LibreOffice-woordenboeken |
| Studio-pakketten | `./install.sh` | `./install.sh` | `./install.ps1` |
`sudo`, `apt`, `brew` en `winget` wijzigen het systeem: **vraag altijd eerst toestemming** en toon het exacte commando.
`install.sh --system-deps` doet dit interactief.

## Voorbeelden
- "Werkt alles?" → `check.sh --short`; meld alleen wat ontbreekt en het installatiecommando.
- Na een installatie: `check.sh --json` en vergelijk met de vorige uitvoer.
- Een skill faalt met "ffmpeg-filter subtitles ontbreekt" → `check.sh` toont of FFmpeg zonder libass is gebouwd.

## Foutdetectie
- `Node.js vX — versie 20 of hoger nodig` → Node bijwerken (nvm).
- `GPU: geen CUDA-GPU` → geen fout: Whisper draait op CPU (`small`), 3D via software-rendering; renders duren langer.
- `skill-frontmatter ongeldig` → `python3 ~/.claude/skills/skill-manager/scripts/manage.py repair <skill>`.

## Testprocedure
`bash ~/.claude/skills/system-check/tests/test.sh` (draait de controle, valideert de JSON-uitvoer en exitcode).

## Beveiliging
Alleen lezen, geen netwerk, geen sudo. Toont nooit inhoud van `.env` of sleutels, alleen bestandsrechten.

## Onderhoud & updates
Nieuwe vereisten toevoegen in `scripts/check.sh` (functies `good/meh/nope`). Versies bijwerken via `skill-manager`.
Documentatie: Claude Code skills (docs.claude.com/en/docs/claude-code/skills), FFmpeg (ffmpeg.org/documentation.html), Playwright (playwright.dev/docs/browsers).
