#!/usr/bin/env bash
# tests/test.sh — zelftest voor de skill "video-editor". Werkt in de repo en na installatie in ~/.claude/skills.
# Schrijft alleen naar een tijdelijke map; er wordt niets gepubliceerd. Exitcode 0 = alles geslaagd.
# Omgeving: STUDIO_PY (Python met studio-pakketten), KEEP_TEST_OUTPUT=1 (uitvoer bewaren), CHROMIUM_PATH (optioneel).
set -uo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SK="$(dirname "$SKILL")"
if [ -n "${STUDIO_PY:-}" ]; then PY="$STUDIO_PY"
elif [ -x "$HOME/.claude/studio/.venv/bin/python" ]; then PY="$HOME/.claude/studio/.venv/bin/python"
else PY="$(command -v python3)"; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/skilltest-video-editor.XXXXXX")"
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
finish() { echo "Resultaat video-editor: $PASS geslaagd, $FAILN mislukt, $SKIP overgeslagen"; [ "$FAILN" -eq 0 ]; }
echo "▶ Test: video-editor"
need ffmpeg || { echo "  ✘ ffmpeg ontbreekt (vereist)"; exit 1; }
F="$T/fx"; S="$SK/ffmpeg-studio/scripts/studio.py"; E="$SK/auto-editor/scripts/silence.py"
check "testmateriaal" "$PY" "$SK/ffmpeg-studio/scripts/make_fixtures.py" "$F" --langs nl
check "opname maken (beeld + spraak met pauzes)" "$PY" "$S" photo2video "$F/photo1.jpg" -o "$T/beeld.mp4" --duration "$(dur "$F/voice.wav")"
check "  spraak onder beeld (mix)" "$PY" "$S" mix "$T/beeld.mp4" --voice "$F/voice.wav" -o "$T/opname.mp4" --no-duck
check "stiltes analyseren (wijzigt niets)" "$PY" "$E" "$T/opname.mp4" --json "$T/st.json"
check "stiltes inkorten" "$PY" "$E" "$T/opname.mp4" --apply --max-pause 0.4 -o "$T/cut.mp4"
check "  korter dan origineel" awk -v a="$(dur "$T/opname.mp4")" -v b="$(dur "$T/cut.mp4")" 'BEGIN{exit !(b < a - 0.3)}'
check "  origineel onaangeroerd" test -s "$T/opname.mp4"
check "trim" "$PY" "$S" trim "$T/cut.mp4" -o "$T/trim.mp4" --start 0 --end 2
check "titel" "$PY" "$S" title "$T/trim.mp4" --text "Interview" -o "$T/titel.mp4" --start 0.2 --duration 1.5
check "logo" "$PY" "$S" logo "$T/titel.mp4" --logo "$F/logo.png" -o "$T/logo.mp4"
check "export YouTube 720p" "$PY" "$S" export "$T/logo.mp4" --platform youtube --res 720 -o "$T/yt.mp4"
check "  1280x720" test "$(size "$T/yt.mp4")" = "1280x720"
check "QC" "$PY" "$SK/ffmpeg-studio/scripts/qc.py" "$T/yt.mp4" --expect 1280x720 --require-audio --quick
finish
