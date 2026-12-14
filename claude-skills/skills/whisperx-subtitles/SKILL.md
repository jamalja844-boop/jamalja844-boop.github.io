---
name: whisperx-subtitles
description: Spraakherkenning, woord-tijdcodes en automatische ondertiteling (SRT, VTT, ASS, JSON, karaoke-stijl) in meerdere talen, waaronder Nederlands, Engels, Arabisch (RTL), Pools en Turks, met WhisperX of faster-whisper. Gebruik voor transcriberen van video/audio, ondertitels maken of vertalen, tijdcodes van voice-overs en sprekerherkenning. Use for transcription, subtitles and captions.
---

# WhisperX-ondertitels

`scripts/transcribe.py` kiest automatisch een backend:
- **whisperx** (als geïnstalleerd): beste woord-tijdcodes (wav2vec2-uitlijning) en optionele sprekerherkenning
- **faster-whisper** (standaard geïnstalleerd, geen PyTorch nodig): woord-tijdcodes en een VAD-filter

`scripts/srt_tools.py`: teksten extraheren of terugzetten (vertalen zonder tijdcodes te beschadigen), verschuiven, SRT→VTT.

## Gebruik
```bash
PY=~/.claude/studio/.venv/bin/python; S=~/.claude/skills/whisperx-subtitles/scripts
$PY $S/transcribe.py video.mp4 --lang nl --out-dir subs/                     # srt, vtt, ass, json
$PY $S/transcribe.py reel.mp4 --lang tr --vertical --karaoke --formats ass   # 9:16, woord-highlight
$PY $S/transcribe.py interview.wav --lang ar --model large-v3                 # Arabisch (RTL in SRT/ASS/VTT)
$PY $S/transcribe.py vlog.mp4 --lang auto --prompt "Bergwerk Studio, GSAP"   # merknamen beter herkennen
$PY $S/transcribe.py en.mp4 --task translate                                 # → Engelse ondertitels
python3 ~/.claude/skills/ffmpeg-studio/scripts/qc.py --subs subs/video.srt --lang nl   # controle + spelling
python3 ~/.claude/skills/ffmpeg-studio/scripts/studio.py burnsubs video.mp4 --subs subs/video.srt -o ondertiteld.mp4
```

## Modelkeuze
| Situatie | Model |
|---|---|
| Snel concept / test | `base` |
| CPU, goede kwaliteit (standaard) | `small` |
| Productie, NL/AR/PL/TR | `large-v3` of `large-v3-turbo` (GPU sterk aanbevolen) |

Modellen worden de eerste keer gedownload van Hugging Face (Systran/faster-whisper-*, MIT).

## Vertalen naar andere talen dan Engels
Whisper vertaalt alleen naar het Engels. Voor nl→ar/pl/tr enz.: `srt_tools.py extract nl.srt -o teksten.json`.
Vertaal de lijst 1-op-1 zelf (Claude), met hetzelfde aantal items, kort en natuurlijk. Daarna
`srt_tools.py merge nl.srt teksten_ar.json -o ar.srt` en `qc.py --subs ar.srt --lang ar`.
Gebruik geen externe vertaal-API zonder toestemming van de gebruiker.

## Regels
- Ondertitels: max 42 tekens per regel (9:16: 28), max 2 regels, max ~20 tekens/s, minimaal 1 s per cue.
- Laat transcripties met namen of vaktermen controleren. De spellingscontrole in `qc.py` markeert verdachte woorden.
- Sprekerherkenning (`--diarize`) vereist `HF_TOKEN` als **omgevingsvariabele** (nooit in code of bestanden) en het accepteren van de pyannote-voorwaarden op Hugging Face.

## Foutafhandeling
- `open() got an unexpected keyword argument 'metadata_errors'` (PyAV): wordt omzeild; audio wordt zelf gedecodeerd via ffmpeg.
- Geheugen vol of traag: kleiner model (`--model small/base`) of `--device cpu`.
- `geen spraak gevonden`: controleer het audiospoor (`studio.py probe`) of verlaag de VAD-gevoeligheid door eerst `voiceclean` te draaien.

Zie `README.md` en `tests/test.sh`.

## Installatievereisten
- faster-whisper in `~/.claude/studio/.venv` (install.sh); WhisperX optioneel (PyTorch)
- FFmpeg met libass
- Noto Sans + Noto Naskh Arabic
- hunspell nl/en/ar/pl/tr (optioneel)
- Controle: `bash ~/.claude/skills/system-check/scripts/check.sh --short`

## Testprocedure
`bash ~/.claude/skills/whisperx-subtitles/tests/test.sh` (schrijft alleen naar een tijdelijke map; exitcode 0 = geslaagd). Alles tegelijk: `python3 ~/.claude/skills/skill-manager/scripts/manage.py test --all`.

## Beveiliging
- Transcriptie gebeurt lokaal; alleen modellen worden van Hugging Face gedownload. `HF_TOKEN` (sprekerherkenning) alleen als omgevingsvariabele. Opnames van anderen alleen met toestemming verwerken.
- API-sleutels alleen via omgevingsvariabelen of `.env` (rechten 600), nooit in code, briefs of commits. Niets publiceren zonder toestemming.

## Onderhoud & updates
- Modellen staan in `~/.cache/huggingface`; updates via `skill-manager check-updates` (faster-whisper/whisperx).
- Nieuwe versies zien: `python3 ~/.claude/skills/skill-manager/scripts/manage.py check-updates` (bijwerken alleen na toestemming).

## Officiële documentatie
- github.com/SYSTRAN/faster-whisper
- github.com/m-bain/whisperX
- huggingface.co/Systran
