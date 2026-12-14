# WhisperX-ondertitels

Spraakherkenning met woord-tijdcodes en ondertitels (SRT, VTT, ASS/karaoke, JSON) in o.a. NL, EN, AR (RTL), PL en TR. Backends: WhisperX (GPU, alignment, sprekers) of faster-whisper (CPU).

In Claude Code: typ `/whisperx-subtitles` of beschrijf de taak; Claude laadt de skill automatisch op basis van `SKILL.md`.

## Installatie

Aanbevolen: vanuit de repo `./install.sh` (macOS/Linux/WSL) of `install.ps1` (Windows). Dat kopieert de skill naar
`~/.claude/skills/whisperx-subtitles` (met back-up als er al een versie staat) en installeert gedeelde tools in `~/.claude/studio`.

Vereisten:
- Python ≥ 3.10 + `faster-whisper==1.2.1` (in `~/.claude/studio/.venv`)
- FFmpeg met libass (macOS: `brew install ffmpeg`; Windows: `winget install Gyan.FFmpeg`; Ubuntu: `sudo apt install ffmpeg`)
- Optioneel: `whisperx` (+PyTorch, ~2-4 GB) voor betere woord-alignment; sprekerherkenning vereist een Hugging Face-token in `HF_TOKEN` (env, nooit in bestanden)

Controle: `bash doctor.sh` in de repo.

## Gebruik

```bash
PY=~/.claude/studio/.venv/bin/python; W=~/.claude/skills/whisperx-subtitles/scripts
$PY $W/transcribe.py video.mp4 --lang nl                 # → video.srt/.vtt/.ass/.json
$PY $W/transcribe.py video.mp4 --lang ar --vertical      # RTL + 9:16-opmaak
$PY $W/transcribe.py video.mp4 --task translate          # → Engels
$PY $W/srt_tools.py extract video.srt -o tekst.txt        # vertalen → merge terug
```

## Licenties

faster-whisper (MIT), Whisper-modellen (MIT), WhisperX (BSD-2). Pyannote-sprekermodellen: voorwaarden op Hugging Face accepteren.

## Foutafhandeling

- Eerste run downloadt het model van Hugging Face (tiny 75 MB … large-v3 3 GB).
- Merknamen fout: `--prompt "Merknaam, Product"`.
- Controleer altijd met `qc.py --subs` (spelling, CPS, regellengte).

## Test

```bash
bash ~/.claude/skills/whisperx-subtitles/tests/test.sh        # KEEP_TEST_OUTPUT=1 bewaart de uitvoer
```
De test werkt in een tijdelijke map, wijzigt de skill niet en publiceert niets.
