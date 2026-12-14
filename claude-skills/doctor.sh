#!/usr/bin/env bash
# doctor.sh — controleert de omgeving voor de studio-skills (alleen lezen, wijzigt niets).
# Gebruik: doctor.sh [--short]
SHORT=0; [ "${1:-}" = "--short" ] && SHORT=1
STUDIO="${STUDIO_HOME:-$HOME/.claude/studio}"
ok=0; warn=0; bad=0
p() { printf '  %s %-22s %s\n' "$1" "$2" "$3"; }
good() { [ "$SHORT" = 1 ] || p "✔" "$1" "$2"; ok=$((ok+1)); }
meh()  { p "!" "$1" "$2"; warn=$((warn+1)); }
nope() { p "✘" "$1" "$2"; bad=$((bad+1)); }
ver() { "$@" 2>&1 | head -1; }

[ "$SHORT" = 1 ] || echo "Studio-skills doctor"
# OS / hardware
OS="$(uname -s)"
if [ "$OS" = Darwin ]; then CPU=$(sysctl -n hw.ncpu); MEM=$(( $(sysctl -n hw.memsize) / 1073741824 ));
else CPU=$(nproc 2>/dev/null || echo ?); MEM=$(awk '/MemTotal/{printf "%d", $2/1048576}' /proc/meminfo 2>/dev/null); fi
good "systeem" "$OS $(uname -m), $CPU CPU's, ${MEM:-?} GB RAM"
[ "${MEM:-0}" -lt 8 ] 2>/dev/null && meh "geheugen" "< 8 GB: 4K-renders en grote Whisper-modellen worden traag"
if command -v nvidia-smi >/dev/null && nvidia-smi -L >/dev/null 2>&1; then good "GPU" "$(nvidia-smi -L | head -1)";
elif [ "$OS" = Darwin ] && [ "$(uname -m)" = arm64 ]; then good "GPU" "Apple Silicon (Metal)";
else meh "GPU" "geen CUDA-GPU: Whisper draait op CPU (model small), 3D-renders via software"; fi

# Node
if command -v node >/dev/null; then
  nv=$(node -v | tr -d v | cut -d. -f1)
  [ "$nv" -ge 20 ] && good "Node.js" "$(node -v)" || nope "Node.js" "$(node -v) — versie 20 of hoger nodig"
else nope "Node.js" "ontbreekt (https://nodejs.org) — nodig voor Remotion/HyperFrames/websites"; fi
command -v npm >/dev/null && good "npm" "$(npm -v)" || nope "npm" "ontbreekt"

# Python
if command -v python3 >/dev/null; then
  pv=$(python3 -c 'import sys;print("%d.%d"%sys.version_info[:2])')
  python3 -c 'import sys;sys.exit(sys.version_info<(3,10))' && good "Python" "$pv" || nope "Python" "$pv — 3.10 of hoger nodig"
else nope "Python" "ontbreekt"; fi
VPY="$STUDIO/.venv/bin/python"
if [ -x "$VPY" ]; then
  for m in faster_whisper manim; do
    "$VPY" -c "import $m" 2>/dev/null && good "py: $m" "$("$VPY" -c "import importlib.metadata as m;print(m.version('${m/_/-}'))" 2>/dev/null)" || meh "py: $m" "niet geïnstalleerd in $STUDIO/.venv"
  done
  [ -x "$STUDIO/.venv/bin/auto-editor" ] && good "auto-editor" "$("$STUDIO/.venv/bin/auto-editor" --version 2>/dev/null)" || meh "auto-editor" "niet geïnstalleerd (ffmpeg-fallback wordt gebruikt)"
  "$VPY" -c "import whisperx" 2>/dev/null && good "py: whisperx" "aanwezig" || { [ "$SHORT" = 1 ] || p "○" "py: whisperx" "optioneel (zwaar; faster-whisper wordt gebruikt)"; }
else meh "studio-venv" "$STUDIO/.venv ontbreekt (./install.sh)"; fi

# FFmpeg
if command -v ffmpeg >/dev/null; then
  fv=$(ffmpeg -hide_banner -version | head -1 | awk '{print $3}')
  good "FFmpeg" "$fv"
  filters=$(ffmpeg -hide_banner -filters 2>/dev/null)
  for f in subtitles xfade zoompan loudnorm sidechaincompress; do
    echo "$filters" | grep -qw "$f" || nope "ffmpeg-filter $f" "ontbreekt (installeer een volledige ffmpeg-build met libass)"
  done
  enc=$(ffmpeg -hide_banner -encoders 2>/dev/null)
  echo "$enc" | grep -q libx264 || nope "libx264" "ontbreekt"
  echo "$enc" | grep -q prores_ks && good "ProRes / alfa" "beschikbaar" || meh "ProRes" "ontbreekt (alfa-export via VP9 .webm)"
else nope "FFmpeg" "ontbreekt — vereist voor alle video-skills"; fi
command -v ffprobe >/dev/null || nope "ffprobe" "ontbreekt"

# Overig
command -v espeak-ng >/dev/null && good "espeak-ng" "testspraak/plaatshouder-voice-over" || meh "espeak-ng" "optioneel (testspraak)"
if command -v hunspell >/dev/null; then good "hunspell" "$(hunspell -D 2>&1 | grep -Eo '(nl_NL|en_US|ar|pl_PL|tr_TR)' | sort -u | tr '\n' ' ')";
else meh "hunspell" "ontbreekt: spellingcontrole van ondertitels wordt overgeslagen"; fi
if command -v fc-list >/dev/null; then
  fc-list | grep -qi "Noto Sans" && good "font Noto Sans" "aanwezig" || meh "font Noto Sans" "ontbreekt (ondertitels vallen terug op een ander font)"
  fc-list | grep -qi "Noto Naskh Arabic\|Noto Sans Arabic" && good "Arabisch font" "aanwezig" || meh "Arabisch font" "Noto Naskh Arabic ontbreekt"
fi
# Browser
if [ -n "${CHROMIUM_PATH:-}" ] && [ -x "$CHROMIUM_PATH" ]; then good "Chromium" "$CHROMIUM_PATH"
elif [ -d "$STUDIO/node_modules/playwright" ]; then good "Playwright" "$(node -p "require('$STUDIO/node_modules/playwright/package.json').version" 2>/dev/null)"
elif node -e "require('playwright')" 2>/dev/null; then good "Playwright" "globaal"
else meh "Playwright" "ontbreekt (./install.sh): nodig voor HTML-renders en website-audits"; fi
command -v latex >/dev/null && good "LaTeX" "aanwezig (Manim MathTex)" || { [ "$SHORT" = 1 ] || p "○" "LaTeX" "optioneel; sjablonen gebruiken Text i.p.v. MathTex"; }

echo "  → $ok in orde, $warn waarschuwingen, $bad problemen"
[ "$bad" -eq 0 ]
