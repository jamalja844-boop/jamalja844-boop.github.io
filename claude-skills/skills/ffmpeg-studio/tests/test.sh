#!/usr/bin/env bash
# tests/test.sh — zelftest voor de skill "ffmpeg-studio". Werkt in de repo en na installatie in ~/.claude/skills.
# Schrijft alleen naar een tijdelijke map; er wordt niets gepubliceerd. Exitcode 0 = alles geslaagd.
# Omgeving: STUDIO_PY (Python met studio-pakketten), KEEP_TEST_OUTPUT=1 (uitvoer bewaren), CHROMIUM_PATH (optioneel).
set -uo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SK="$(dirname "$SKILL")"
if [ -n "${STUDIO_PY:-}" ]; then PY="$STUDIO_PY"
elif [ -x "$HOME/.claude/studio/.venv/bin/python" ]; then PY="$HOME/.claude/studio/.venv/bin/python"
else PY="$(command -v python3)"; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/skilltest-ffmpeg-studio.XXXXXX")"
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
finish() { echo "Resultaat ffmpeg-studio: $PASS geslaagd, $FAILN mislukt, $SKIP overgeslagen"; [ "$FAILN" -eq 0 ]; }
echo "▶ Test: ffmpeg-studio"
need ffmpeg || { echo "  ✘ ffmpeg ontbreekt (vereist)"; exit 1; }
S="$SKILL/scripts/studio.py"; Q="$SKILL/scripts/qc.py"; F="$T/fx"
check "testmateriaal genereren" "$PY" "$SKILL/scripts/make_fixtures.py" "$F" --langs nl
check "probe" "$PY" "$S" probe "$F/photo1.jpg"
check "foto → video (ken-burns, 3 s)" "$PY" "$S" photo2video "$F/photo1.jpg" -o "$T/kb.mp4" --duration 3
check "  duur ≈ 3 s" has_dur "$T/kb.mp4" 2.9 3.1
check "parallax (2 lagen)" "$PY" "$S" parallax --bg "$F/photo2.jpg" --fg "$F/fg.png" -o "$T/par.mp4" --duration 3
check "reclamefilm: 3 foto's, titel, CTA, voice + muziek (720p, 9 s)" "$PY" "$S" slideshow "$F/photo1.jpg" "$F/photo2.jpg" "$F/photo3.jpg" -o "$T/promo.mp4" --total 9 --res 720 --title "Testtitel" --cta "Bestel nu" --voice "$F/voice.wav" --music "$F/music.wav" --transition slideleft
check "QC reclamefilm (resolutie, fps, duur, loudness)" "$PY" "$Q" "$T/promo.mp4" --expect 1280x720 --fps 30 --min-dur 8.8 --max-dur 9.2 --require-audio
expect_fail "QC keurt verkeerde resolutie af" "$PY" "$Q" "$T/promo.mp4" --expect 1920x1080 --quick
check "reframe naar 9:16 (blur)" "$PY" "$S" reframe "$T/kb.mp4" -o "$T/v.mp4" --aspect 9:16 --res 720
check "  resolutie 720x1280" test "$(size "$T/v.mp4")" = "720x1280"
check "export 1:1" "$PY" "$S" export "$T/kb.mp4" -o "$T/sq.mp4" --aspect 1:1 --res 720
check "  resolutie 720x720" test "$(size "$T/sq.mp4")" = "720x720"
check "export 4K (3840x2160)" "$PY" "$S" export "$T/kb.mp4" -o "$T/4k.mp4" --res 2160
check "  resolutie 3840x2160" test "$(size "$T/4k.mp4")" = "3840x2160"
check "naadloze loop + lange versie (live)" "$PY" "$S" loop "$T/promo.mp4" -o "$T/loop.mp4" --crossfade 1 --repeat 3
check "export live-loop preset (CBR)" "$PY" "$S" export "$T/loop.mp4" -o "$T/live.mp4" --preset live-loop --res 720
check "concat" "$PY" "$S" concat "$T/kb.mp4" "$T/par.mp4" -o "$T/cat.mp4" --res 720
check "  duur ≈ 6 s" has_dur "$T/cat.mp4" 5.8 6.2
printf '1\n00:00:00,500 --> 00:00:02,500\nDit is een testondertitel\n\n' > "$T/sub.srt"
check "ondertitels inbranden (zichtbaarheidscontrole)" "$PY" "$S" burnsubs "$T/kb.mp4" --subs "$T/sub.srt" -o "$T/subs.mp4"
printf '1\n00:01:00,000 --> 00:01:02,000\nBuiten beeld\n\n' > "$T/late.srt"
expect_fail "burnsubs weigert onzichtbare ondertitels" "$PY" "$S" burnsubs "$T/kb.mp4" --subs "$T/late.srt" -o "$T/late.mp4"
check "comprimeren tot 1 MB" "$PY" "$S" compress "$T/promo.mp4" -o "$T/small.mp4" --target-mb 1
check "  bestand ≤ 1.1 MB" test "$(stat -c %s "$T/small.mp4" 2>/dev/null || stat -f %z "$T/small.mp4")" -le 1153434
check "thumbnail" "$PY" "$S" thumbnail "$T/promo.mp4" -o "$T/thumb.jpg"
check "gif" "$PY" "$S" gif "$T/kb.mp4" -o "$T/kb.gif" --width 320
check "QC ondertitels (CPS, regellengte, spelling)" "$PY" "$Q" --subs "$T/sub.srt" --lang nl
check "platformpresets tonen" "$PY" "$S" platforms
check "foto's + eigen videoclip + logo, preset TikTok" "$PY" "$S" slideshow "$F/photo1.jpg" "$T/kb.mp4" "$F/photo2.jpg" -o "$T/mix.mp4" --total 8 --platform tiktok --res 720 --logo "$F/logo.png"
check "  resolutie 720x1280 (9:16)" test "$(size "$T/mix.mp4")" = "720x1280"
check "logo-watermerk los" "$PY" "$S" logo "$T/kb.mp4" --logo "$F/logo.png" --pos br -o "$T/logo.mp4"
check "trim 0.5-2.5 s" "$PY" "$S" trim "$T/kb.mp4" --start 0.5 --end 2.5 -o "$T/trim.mp4"
check "  duur ≈ 2 s" has_dur "$T/trim.mp4" 1.9 2.1
check "lokale preview (480p)" "$PY" "$S" preview "$T/promo.mp4" -o "$T/prev.mp4"
check "export LinkedIn-preset (1:1)" "$PY" "$S" export "$T/kb.mp4" --platform linkedin --res 720 -o "$T/li.mp4"
check "  resolutie 720x720" test "$(size "$T/li.mp4")" = "720x720"
finish
