#!/usr/bin/env bash
# tests/test.sh — zelftest voor de skill "motion-designer". Werkt in de repo en na installatie in ~/.claude/skills.
# Schrijft alleen naar een tijdelijke map; er wordt niets gepubliceerd. Exitcode 0 = alles geslaagd.
# Omgeving: STUDIO_PY (Python met studio-pakketten), KEEP_TEST_OUTPUT=1 (uitvoer bewaren), CHROMIUM_PATH (optioneel).
set -uo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SK="$(dirname "$SKILL")"
if [ -n "${STUDIO_PY:-}" ]; then PY="$STUDIO_PY"
elif [ -x "$HOME/.claude/studio/.venv/bin/python" ]; then PY="$HOME/.claude/studio/.venv/bin/python"
else PY="$(command -v python3)"; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/skilltest-motion-designer.XXXXXX")"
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
finish() { echo "Resultaat motion-designer: $PASS geslaagd, $FAILN mislukt, $SKIP overgeslagen"; [ "$FAILN" -eq 0 ]; }
echo "▶ Test: motion-designer"
need ffmpeg || { echo "  ✘ ffmpeg ontbreekt (vereist)"; exit 1; }
R="$SK/hyperframes-video/scripts/render-html.mjs"
check "GSAP-sjabloon" copy_tpl gsap-motion timeline
check "render GSAP 640x360" node "$R" --input "$T/timeline/index.html" --out "$T/gsap.mp4" --width 640 --height 360 --fps 24 --duration 3
check "  beeld niet leeg" not_blank "$T/gsap.mp4"
check "Anime.js-sjabloon" copy_tpl animejs-motion logo-text
check "render Anime.js verticaal 360x640" node "$R" --input "$T/logo-text/index.html" --out "$T/anime.mp4" --width 360 --height 640 --fps 24 --duration 2
check "  resolutie 360x640" test "$(size "$T/anime.mp4")" = "360x640"
check "Rough.js-sjabloon" copy_tpl roughjs-animation sketch
check "render Rough.js transparant (MOV)" node "$R" --input "$T/sketch/index.html" --alpha --out "$T/rough.mov" --width 320 --height 180 --fps 12 --duration 1
for s in gsap-motion animejs-motion mojs-effects roughjs-animation motion-canvas manim-animation hyperframes-video; do check "engine-skill $s aanwezig" test -f "$SK/$s/SKILL.md"; done
finish
