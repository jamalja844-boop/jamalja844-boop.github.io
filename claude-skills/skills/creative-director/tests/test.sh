#!/usr/bin/env bash
# tests/test.sh — zelftest voor de skill "creative-director". Werkt in de repo en na installatie in ~/.claude/skills.
# Schrijft alleen naar een tijdelijke map; er wordt niets gepubliceerd. Exitcode 0 = alles geslaagd.
# Omgeving: STUDIO_PY (Python met studio-pakketten), KEEP_TEST_OUTPUT=1 (uitvoer bewaren), CHROMIUM_PATH (optioneel).
set -uo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SK="$(dirname "$SKILL")"
if [ -n "${STUDIO_PY:-}" ]; then PY="$STUDIO_PY"
elif [ -x "$HOME/.claude/studio/.venv/bin/python" ]; then PY="$HOME/.claude/studio/.venv/bin/python"
else PY="$(command -v python3)"; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/skilltest-creative-director.XXXXXX")"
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
finish() { echo "Resultaat creative-director: $PASS geslaagd, $FAILN mislukt, $SKIP overgeslagen"; [ "$FAILN" -eq 0 ]; }
echo "▶ Test: creative-director"
need ffmpeg || { echo "  ✘ ffmpeg ontbreekt (vereist)"; exit 1; }
P="$SKILL/scripts/produce.py"; F="$T/assets"
check "testmateriaal genereren" "$PY" "$SK/ffmpeg-studio/scripts/make_fixtures.py" "$F" --langs nl
cat > "$T/brief.json" <<JSON
{ "name": "test", "type": "photo-promo", "images": ["assets/photo1.jpg","assets/photo2.jpg","assets/photo3.jpg"],
  "duration": 8, "formats": ["16:9","9:16"], "res": 1080, "title": "Test", "cta": "Meer info",
  "voice": "assets/voice.wav", "music": "assets/music.wav", "publish": true }
JSON
check "dry-run plan" "$PY" "$P" "$T/brief.json" --dry-run --out "$T/dry"
check "productie 16:9 + 9:16 met QC" "$PY" "$P" "$T/brief.json" --out "$T/out"
check "  manifest: niets gepubliceerd" bash -c "grep -q '\"published\": false' '$T/out/manifest.json'"
check "  alle opleveringen QC goedgekeurd" "$PY" -c "import json,sys; m=json.load(open('$T/out/manifest.json')); d=m['deliverables']; sys.exit(not(len(d)==2 and all(x['qc_passed'] for x in d)))"
check "  rapport aanwezig" test -s "$T/out/RAPPORT.md"
printf '{"name":"x","type":"photo-promo","images":["a.jpg"],"duration":1200}' > "$T/bad.json"
expect_fail "te lange duur (>15 min) wordt geweigerd" "$PY" "$P" "$T/bad.json" --dry-run --out "$T/bad"
cat > "$T/brief2.json" <<JSON
{ "name": "social", "type": "photo-promo", "media": ["assets/photo1.jpg","assets/photo2.jpg"], "duration": 6,
  "platforms": ["shorts"], "logo": "assets/logo.png", "music": "assets/music.wav", "preview": true }
JSON
check "productie per platform (Shorts) met logo en preview" "$PY" "$P" "$T/brief2.json" --out "$T/out2"
check "  preview aanwezig" test -f "$T/out2/social_shorts_1080p_preview.mp4"
check "voorbeeldbrief is geldige JSON" "$PY" -c "import json; json.load(open('$SKILL/templates/brief.example.json'))"
finish
