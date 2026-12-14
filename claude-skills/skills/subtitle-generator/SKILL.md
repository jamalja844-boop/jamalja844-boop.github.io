---
name: subtitle-generator
description: Automatische ondertitels in één stap - spraakherkenning met WhisperX of faster-whisper (lokaal, CPU of GPU), woord-tijdcodes, SRT/VTT/ASS/JSON, kwaliteitscontrole (leessnelheid, regellengte, overlap, spelling), en daarna inbranden, als zacht ondertitelspoor toevoegen of als los bestand opleveren. Talen Nederlands, Engels, Arabisch (RTL), Pools en Turks (en ~95 andere), korte regels voor 9:16, karaoke-stijl, en vertalen met behoud van tijdcodes. Gebruik bij "ondertitel deze video", "maak captions", "SRT maken", "Arabische/Turkse/Poolse ondertitels". Use for automatic subtitles and captions.
---

# Ondertitel-generator

```bash
PY=~/.claude/studio/.venv/bin/python; G=~/.claude/skills/subtitle-generator/scripts/subtitles.py
$PY $G video.mp4 --lang nl                          # video_subs/video.srt .vtt .ass .json + QC
$PY $G video.mp4 --lang nl --burn                   # + video_ondertiteld.mp4
$PY $G short.mp4 --lang tr --vertical --burn        # korte regels voor 9:16 (Shorts/TikTok/Reels)
$PY $G video.mp4 --lang ar --burn                   # Arabisch, rechts-naar-links via libass + Noto Naskh Arabic
$PY $G video.mp4 --lang pl --embed                  # zacht ondertitelspoor (uitschakelbaar) in MP4
$PY $G video.mp4 --lang en --karaoke --burn         # woord-voor-woord markering
$PY $G video.mp4 --srt gecorrigeerd.srt --burn      # eigen of gecorrigeerde SRT inbranden
$PY $G video.mp4 --lang nl --model medium           # nauwkeuriger (trager op CPU)
```
Exitcode 0 = klaar en QC geslaagd; 1 = QC-meldingen (bekijk ze); 2 = transcriptie- of ffmpeg-fout.

## Talen en modellen
| Taal | Code | Opmerking |
|---|---|---|
| Nederlands | nl | `small` is goed op CPU; `medium`/`large-v3` voor vaktermen |
| Engels | en | ook vertalen naar Engels: `transcribe.py --task translate` |
| Arabisch | ar | RTL; gebruik minimaal `small`; inbranden via ASS met Arabisch font |
| Pools | pl | spellingcontrole vereist `hunspell-pl` |
| Turks | tr | spellingcontrole vereist `hunspell-tr` |
Op CPU: standaard `small`; met NVIDIA-GPU: `large-v3`. WhisperX (beste uitlijning, sprekerherkenning met `HF_TOKEN`) is optioneel; zonder WhisperX wordt faster-whisper gebruikt.

## Vertalen (zonder externe dienst)
1. `$PY $G video.mp4 --lang nl --translate-prep` → `video_subs/video.teksten.json`
2. Claude vertaalt de JSON-lijst 1-op-1 (zelfde aantal items, tijdcodes niet aanpassen).
3. `$PY ~/.claude/skills/whisperx-subtitles/scripts/srt_tools.py merge video_subs/video.srt vertaald.json -o video.en.srt`
4. `$PY $G video.mp4 --srt video.en.srt --lang en --burn`

## Werkwijze
Transcriberen → QC lezen → **eigennamen, merknamen en cijfers controleren** (laat de gebruiker de SRT nakijken bij belangrijke video's) → inbranden of los opleveren → een frame bekijken (`studio.py thumbnail`) om leesbaarheid en positie te controleren.

## Installatievereisten
FFmpeg met libass, `~/.claude/studio/.venv` met faster-whisper (en optioneel whisperx), fonts Noto Sans + Noto Naskh Arabic, hunspell-woordenboeken (optioneel). Modellen worden bij eerste gebruik eenmalig gedownload van Hugging Face.

## Foutdetectie
- `geen ondertitels gemaakt` → geen spraak, verkeerde taal of te zachte audio; probeer `--lang auto` of `video-editor voiceclean`.
- QC: hoge CPS → regels te snel; gebruik `--max-chars 32` via transcribe of laat korter formuleren.
- Arabisch verkeerd om → brand de `.ass` in (gebeurt automatisch bij `--lang ar`) en controleer dat het Arabische font aanwezig is (`system-check`).
- Modeldownload geblokkeerd → netwerk naar huggingface.co nodig bij eerste gebruik.

## Testprocedure
`bash ~/.claude/skills/subtitle-generator/tests/test.sh`: maakt testspraak (espeak-ng), genereert SRT/VTT/ASS, voert QC uit, brandt in, voegt een zacht spoor toe en test inbranden van een Arabische SRT.

## Beveiliging
Transcriptie gebeurt lokaal; audio wordt niet verstuurd. Alleen de modeldownload gebruikt internet. `HF_TOKEN` (voor diarisatie) alleen als omgevingsvariabele, nooit in bestanden. Gesprekken met derden alleen transcriberen met hun toestemming.

## Onderhoud & updates
faster-whisper/whisperx via `skill-manager check-updates`. Documentatie: faster-whisper (github.com/SYSTRAN/faster-whisper), WhisperX (github.com/m-bain/whisperX), libass (github.com/libass/libass), Netflix Timed Text Style Guide (leesregels).
