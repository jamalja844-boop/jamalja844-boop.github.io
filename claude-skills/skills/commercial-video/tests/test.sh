#!/usr/bin/env bash
# tests/test.sh — zelftest voor de skill "commercial-video". Werkt in de repo en na installatie in ~/.claude/skills.
# Schrijft alleen naar een tijdelijke map; er wordt niets gepubliceerd. Exitcode 0 = alles geslaagd.
# Omgeving: STUDIO_PY (Python met studio-pakketten), KEEP_TEST_OUTPUT=1 (uitvoer bewaren), CHROMIUM_PATH (optioneel).
set -uo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SK="$(dirname "$SKILL")"
if [ -n "${STUDIO_PY:-}" ]; then PY="$STUDIO_PY"
elif [ -x "$HOME/.claude/studio/.venv/bin/python" ]; then PY="$HOME/.claude/studio/.venv/bin/python"
else PY="$(command -v python3)"; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/skilltest-commercial-video.XXXXXX")"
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
finish() { echo "Resultaat commercial-video: $PASS geslaagd, $FAILN mislukt, $SKIP overgeslagen"; [ "$FAILN" -eq 0 ]; }
echo "▶ Test: commercial-video"
need ffmpeg || { echo "  ✘ ffmpeg ontbreekt (vereist)"; exit 1; }
F="$T/assets"; P="$SK/creative-director/scripts/produce.py"
check "testmateriaal" "$PY" "$SK/ffmpeg-studio/scripts/make_fixtures.py" "$F" --langs nl
check "productclip" "$PY" "$SK/ffmpeg-studio/scripts/studio.py" photo2video "$F/photo3.jpg" -o "$F/product.mp4" --duration 3
cat > "$T/brief.json" <<JSON
{ "name": "reclame", "type": "photo-promo", "media": ["assets/photo1.jpg","assets/product.mp4","assets/photo2.jpg"], "duration": 10,
  "formats": ["16:9","9:16"], "res": 720, "title": "Vers van de bakker", "cta": "Bestel op dekorrel.nl", "logo": "assets/logo.png",
  "voice": "assets/voice.wav", "music": "assets/music.wav", "transition": "slideleft" }
JSON
check "commercial 16:9 + 9:16 (clip, titel, CTA, logo, voice, muziek)" "$PY" "$P" "$T/brief.json" --out "$T/out"
check "  QC goedgekeurd" "$PY" -c "import json,sys; d=json.load(open('$T/out/manifest.json'))['deliverables']; sys.exit(not(len(d)==2 and all(x['qc_passed'] for x in d)))"
check "  niets gepubliceerd" bash -c "grep -q '\"published\": false' '$T/out/manifest.json'"
check "  rapport" test -s "$T/out/RAPPORT.md"
check "  CTA-frame niet leeg" not_blank "$(ls "$T"/out/reclame_*9x16*.mp4 "$T"/out/reclame_*.mp4 2>/dev/null | head -1)"
finish
