#!/usr/bin/env bash
# run-tests.sh — draait de zelftest van elke skill en schrijft TEST-REPORT.md.
#   bash run-tests.sh                    alle skills uit deze repo
#   bash run-tests.sh --installed        de geïnstalleerde skills in ~/.claude/skills
#   bash run-tests.sh --only ffmpeg-studio,website-developer
# Integratietest: creative-director combineert ffmpeg-studio + whisperx-subtitles + QC in één productie.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$HERE/skills"; ONLY=""; REPORT="$HERE/TEST-REPORT.md"
while [ $# -gt 0 ]; do
  case "$1" in
    --installed) ROOT="$HOME/.claude/skills" ;;
    --only) ONLY=",$2,"; shift ;;
    --report) REPORT="$2"; shift ;;
    *) echo "Onbekende optie: $1" >&2; exit 2 ;;
  esac; shift
done
ORDER="system-check skill-manager website-designer ffmpeg-studio whisperx-subtitles auto-editor manim-animation hyperframes-video gsap-motion animejs-motion mojs-effects roughjs-animation threejs-3d remotion-video motion-canvas website-animator website-developer creative-director component-library ui-review website-builder app-designer video-studio video-editor motion-designer 3d-animation subtitle-generator social-video commercial-video"
LOGDIR="$(mktemp -d "${TMPDIR:-/tmp}/studio-tests.XXXXXX")"
{
  echo "# Testrapport studio-skills"; echo
  echo "- Datum: $(date '+%Y-%m-%d %H:%M')"
  echo "- Systeem: $(uname -s) $(uname -m); Node $(node -v 2>/dev/null || echo -); Python $(python3 -V 2>&1 | cut -d' ' -f2); $(ffmpeg -hide_banner -version 2>/dev/null | head -1 | cut -d' ' -f1-3)"
  echo "- Skills-map: \`$ROOT\`"; echo
  echo "| Skill | Resultaat | Geslaagd | Mislukt | Overgeslagen | Duur |"; echo "|---|---|---|---|---|---|"
} > "$REPORT.tmp"
total_fail=0
for s in $ORDER; do
  [ -n "$ONLY" ] && [[ "$ONLY" != *",$s,"* ]] && continue
  t="$ROOT/$s/tests/test.sh"
  if [ ! -f "$t" ]; then echo "| $s | ✘ test ontbreekt | 0 | 1 | 0 | - |" >> "$REPORT.tmp"; total_fail=$((total_fail+1)); continue; fi
  start=$(date +%s)
  bash "$t" 2>&1 | tee "$LOGDIR/$s.log"
  rc=${PIPESTATUS[0]}
  secs=$(( $(date +%s) - start ))
  line=$(grep -E "^Resultaat $s:" "$LOGDIR/$s.log" | tail -1)
  p=$(echo "$line" | grep -Eo '[0-9]+ geslaagd' | cut -d' ' -f1); f=$(echo "$line" | grep -Eo '[0-9]+ mislukt' | cut -d' ' -f1); k=$(echo "$line" | grep -Eo '[0-9]+ overgeslagen' | cut -d' ' -f1)
  [ "$rc" -eq 0 ] && res="✔ geslaagd" || { res="✘ mislukt"; total_fail=$((total_fail+1)); }
  echo "| $s | $res | ${p:-0} | ${f:-?} | ${k:-0} | ${secs}s |" >> "$REPORT.tmp"
done
{
  echo; echo "## Details"; echo
  for s in $ORDER; do [ -f "$LOGDIR/$s.log" ] || continue; echo "### $s"; echo '```'; cat "$LOGDIR/$s.log"; echo '```'; echo; done
} >> "$REPORT.tmp"
mv "$REPORT.tmp" "$REPORT"
echo; echo "Rapport: $REPORT  (logs: $LOGDIR)"
[ "$total_fail" -eq 0 ] && echo "ALLE SKILLS GESLAAGD" || echo "$total_fail skill(s) met fouten"
[ "$total_fail" -eq 0 ]
