#!/usr/bin/env bash
# tests/test.sh — zelftest voor de skill "ui-review". Werkt in de repo en na installatie in ~/.claude/skills.
# Schrijft alleen naar een tijdelijke map; er wordt niets gepubliceerd. Exitcode 0 = alles geslaagd.
# Omgeving: STUDIO_PY (Python met studio-pakketten), KEEP_TEST_OUTPUT=1 (uitvoer bewaren), CHROMIUM_PATH (optioneel).
set -uo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SK="$(dirname "$SKILL")"
if [ -n "${STUDIO_PY:-}" ]; then PY="$STUDIO_PY"
elif [ -x "$HOME/.claude/studio/.venv/bin/python" ]; then PY="$HOME/.claude/studio/.venv/bin/python"
else PY="$(command -v python3)"; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/skilltest-ui-review.XXXXXX")"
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
finish() { echo "Resultaat ui-review: $PASS geslaagd, $FAILN mislukt, $SKIP overgeslagen"; [ "$FAILN" -eq 0 ]; }
echo "▶ Test: ui-review"
need ffmpeg || { echo "  ✘ ffmpeg ontbreekt (vereist)"; exit 1; }
mkdir -p "$T/good" "$T/bad"
cat > "$T/good/index.html" <<'HTML'
<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bakkerij De Korrel — vers brood in Utrecht</title>
<meta name="description" content="Ambachtelijke bakkerij in Utrecht. Elke ochtend vers zuurdesembrood, gebak en koffie. Bestel online en haal op.">
<style>body{margin:0;font:18px/1.6 Georgia,serif;color:#1c1b19;background:#f6f4ef}main{max-width:40rem;margin:auto;padding:2rem 1.25rem}
a{color:#1f4d3f;display:inline-block;min-height:44px;line-height:44px;padding:0 1rem;border:2px solid #1f4d3f;border-radius:8px;text-decoration:none}</style></head>
<body><main><h1>Bakkerij De Korrel</h1><p>Elke ochtend om zeven uur ligt het brood klaar. Zuurdesem, spelt en rogge, gebakken in de wijk.</p>
<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/%3E" alt="Broden op de toonbank" width="10" height="10">
<p><a href="#bestellen">Bestellen</a></p><h2 id="bestellen">Bestellen</h2><p>Bel 030 123 45 67.</p></main></body></html>
HTML
cat > "$T/bad/index.html" <<'HTML'
<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>x</title>
<style>body{font-family:Inter,sans-serif;background:linear-gradient(135deg,#7c3aed,#ec4899)}.wide{width:1600px}.t{color:#bbb;background:#fff;font-size:10px}</style></head>
<body><div class="wide"><p class="t">Lichtgrijze kleine tekst</p><img src="x.png"><a href="#">go</a></div></body></html>
HTML
check "goede pagina wordt goedgekeurd (Unslop + browserchecks)" node "$SK/ui-review/scripts/review.mjs" --dir "$T/good" --src "$T/good" --out "$T/rg" --skip-audit
check "  screenshots mobiel/tablet/desktop" bash -c "ls '$T/rg/shots' | grep -c png | grep -qx 7"
check "  REVIEW.md + review.json" test -s "$T/rg/REVIEW.md" -a -s "$T/rg/review.json"
expect_fail "slechte pagina wordt afgekeurd (contrast, alt, scroll)" node "$SK/ui-review/scripts/review.mjs" --dir "$T/bad" --src "$T/bad" --out "$T/rb"
check "  horizontale scroll gevonden" grep -q "horizontale scroll (" "$T/rb/REVIEW.md"
check "  ontbrekende alt gevonden" grep -q "zonder alt" "$T/rb/REVIEW.md"
check "  Unslop-bevindingen in rapport" grep -q "| unslop |" "$T/rb/REVIEW.md"
finish
