#!/usr/bin/env bash
# tests/test.sh — zelftest voor de skill "whisperx-subtitles". Werkt in de repo en na installatie in ~/.claude/skills.
# Schrijft alleen naar een tijdelijke map; er wordt niets gepubliceerd. Exitcode 0 = alles geslaagd.
# Omgeving: STUDIO_PY (Python met studio-pakketten), KEEP_TEST_OUTPUT=1 (uitvoer bewaren), CHROMIUM_PATH (optioneel).
set -uo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SK="$(dirname "$SKILL")"
if [ -n "${STUDIO_PY:-}" ]; then PY="$STUDIO_PY"
elif [ -x "$HOME/.claude/studio/.venv/bin/python" ]; then PY="$HOME/.claude/studio/.venv/bin/python"
else PY="$(command -v python3)"; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/skilltest-whisperx-subtitles.XXXXXX")"
cleanup() { if [ "${KEEP_TEST_OUTPUT:-0}" = "1" ]; then echo "  (uitvoer bewaard in $T)"; else rm -rf -- "$T"; fi; }
trap cleanup EXIT
PASS=0; FAILN=0; SKIP=0
ok()   { echo "  ✔ $1"; PASS=$((PASS+1)); }
ko()   { echo "  ✘ $1"; FAILN=$((FAILN+1)); }
skip() { echo "  ○ overgeslagen: $1"; SKIP=$((SKIP+1)); }
# check "naam" commando...  -> geslaagd als exitcode 0
check() { local n="$1"; shift; if "$@" >"$T/.log" 2>&1; then ok "$n"; else ko "$n"; tail -n 8 "$T/.log" | sed 's/^/      /'; fi; }
# expect_fail "naam" commando... -> geslaagd als het commando faalt (negatieve test)
expect_fail() { local n="$1"; shift; if "$@" >"$T/.log" 2>&1; then ko "$n (had moeten falen)"; else ok "$n"; fi; }
dur() { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1" 2>/dev/null; }
size() { ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "$1" 2>/dev/null; }
# not_blank bestand.mp4 -> beeld in het midden is niet egaal (helderheidsbereik > 20)
not_blank() { local mid; mid=$(awk -v d="$(dur "$1")" 'BEGIN{print d/2}'); ffmpeg -v error -ss "$mid" -i "$1" -frames:v 1 -vf signalstats,metadata=print:file=- -f null - 2>/dev/null | awk -F= '/YMIN=/{if(lo=="")lo=$2} /YMAX=/{if(hi=="")hi=$2} END{exit !(lo!="" && hi-lo>20)}'; }
has_dur() { awk -v d="$(dur "$1")" -v a="$2" -v b="$3" 'BEGIN{exit !(d>=a && d<=b)}'; }
need() { command -v "$1" >/dev/null 2>&1; }
# copy_template <naam> -> kopie in $T/<naam> met npm install (sjabloon zelf blijft onaangeroerd)
copy_template() { local src="$SKILL/templates/$1" dst="$T/$1"; mkdir -p "$dst"; tar -C "$src" --exclude=node_modules --exclude=out --exclude=output --exclude=dist -cf - . | tar -C "$dst" -xf -; (cd "$dst" && npm install --no-audit --no-fund --loglevel=error); }
# copy_tpl <skill> <sjabloon> -> kopie van het sjabloon van een andere skill in $T/<sjabloon> met npm install
copy_tpl() { local src="$SK/$1/templates/$2" dst="$T/$2"; mkdir -p "$dst"; tar -C "$src" --exclude=node_modules --exclude=out --exclude=output --exclude=dist -cf - . | tar -C "$dst" -xf -; (cd "$dst" && npm install --no-audit --no-fund --loglevel=error); }
# ok_or_warn commando... -> geslaagd bij exitcode 0 of 1 (1 = inhoudelijke QC-meldingen, geen crash)
# has_skill <naam> -> skill staat naast deze skill of in ~/.claude/skills (officiële skills)
has_skill() { [ -f "$SK/$1/SKILL.md" ] || [ -f "$HOME/.claude/skills/$1/SKILL.md" ]; }
ok_or_warn() { "$@"; [ $? -le 1 ]; }
finish() { echo "Resultaat whisperx-subtitles: $PASS geslaagd, $FAILN mislukt, $SKIP overgeslagen"; [ "$FAILN" -eq 0 ]; }
echo "▶ Test: whisperx-subtitles"
need ffmpeg || { echo "  ✘ ffmpeg ontbreekt (vereist)"; exit 1; }
W="$SKILL/scripts"; F="$T/fx"
if ! "$PY" -c "import faster_whisper" 2>/dev/null && ! "$PY" -c "import whisperx" 2>/dev/null; then ko "faster-whisper/whisperx niet geïnstalleerd in $PY"; finish; exit; fi
check "testspraak genereren (en)" "$PY" "$SK/ffmpeg-studio/scripts/make_fixtures.py" "$F" --langs en
if [ -f "$F/speech_en.wav" ]; then
  check "transcriberen (tiny, en) → srt/vtt/ass/json" "$PY" "$W/transcribe.py" "$F/speech_en.wav" --lang en --model tiny --out-dir "$T/subs"
  check "  srt bevat herkende tekst" grep -qi "collection" "$T/subs/speech_en.srt"
  check "  vtt geldig" bash -c "head -1 '$T/subs/speech_en.vtt' | grep -q WEBVTT"
  check "QC ondertitels" "$PY" "$SK/ffmpeg-studio/scripts/qc.py" --subs "$T/subs/speech_en.srt" --lang en
else skip "transcriptie (espeak-ng niet aanwezig voor testspraak)"; fi
printf '1\n00:00:01,000 --> 00:00:03,000\nمرحبا بكم\n\n2\n00:00:03,500 --> 00:00:05,000\nHallo wereld\n\n' > "$T/a.srt"
check "srt_tools shift +1.5 s" "$PY" "$W/srt_tools.py" shift "$T/a.srt" --seconds 1.5 -o "$T/b.srt"
check "  tijden verschoven" grep -q "00:00:02,500 --> 00:00:04,500" "$T/b.srt"
check "srt_tools to-vtt (RTL)" "$PY" "$W/srt_tools.py" to-vtt "$T/a.srt" -o "$T/a.vtt"
check "srt_tools extract → vertaalbare tekst" "$PY" "$W/srt_tools.py" extract "$T/a.srt" -o "$T/a.txt"
check "srt_tools merge (vertaling terugzetten)" "$PY" "$W/srt_tools.py" merge "$T/a.srt" "$T/a.txt" -o "$T/c.srt"
finish
