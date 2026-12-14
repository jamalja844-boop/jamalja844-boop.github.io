#!/usr/bin/env bash
# check.sh — systeemcontrole voor Claude Code + de studio-skills (alleen lezen, wijzigt niets, geen netwerk).
# Gebruik: check.sh [--short] [--json rapport.json]
#   --short  alleen waarschuwingen en problemen tonen
#   --json   ook een JSON-samenvatting schrijven
# Exitcode 0 = geen blokkerende problemen, 1 = er ontbreekt iets vereists.
SHORT=0; JSON=""
while [ $# -gt 0 ]; do case "$1" in --short) SHORT=1 ;; --json) JSON="$2"; shift ;; *) echo "Onbekende optie: $1" >&2; exit 2 ;; esac; shift; done
SKILLS_DIR="${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}"
LOG=""
STUDIO="${STUDIO_HOME:-$HOME/.claude/studio}"
ok=0; warn=0; bad=0
p() { printf '  %s %-22s %s\n' "$1" "$2" "$3"; }
rec() { LOG="$LOG$1\t$2\t$3\n"; }
good() { [ "$SHORT" = 1 ] || p "✔" "$1" "$2"; ok=$((ok+1)); rec ok "$1" "$2"; }
meh()  { p "!" "$1" "$2"; warn=$((warn+1)); rec warn "$1" "$2"; }
nope() { p "✘" "$1" "$2"; bad=$((bad+1)); rec fail "$1" "$2"; }
ver() { "$@" 2>&1 | head -1; }

[ "$SHORT" = 1 ] || echo "Systeemcontrole Claude Code + studio-skills"
# Claude Code en basisgereedschap
if command -v claude >/dev/null; then good "Claude Code" "$(claude --version 2>/dev/null | head -1)"; else meh "Claude Code" "CLI niet in PATH (desktop/web werkt ook; skills staan in $SKILLS_DIR)"; fi
command -v git >/dev/null && good "git" "$(git --version | awk '{print $3}')" || nope "git" "ontbreekt (https://git-scm.com)"
if command -v pip3 >/dev/null || python3 -m pip --version >/dev/null 2>&1; then good "pip" "$(python3 -m pip --version 2>/dev/null | awk '{print $2}')"; else meh "pip" "ontbreekt (python3 -m ensurepip)"; fi
python3 -c "import venv" 2>/dev/null && good "python venv" "beschikbaar (geïsoleerde omgevingen)" || nope "python venv" "ontbreekt (apt install python3-venv)"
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


# Studio-pakketten (Node) en versies
SN="$STUDIO/node_modules"
for pkg in playwright axe-core; do
  [ -f "$SN/$pkg/package.json" ] && good "studio: $pkg" "$(node -p "require('$SN/$pkg/package.json').version" 2>/dev/null)" || meh "studio: $pkg" "ontbreekt in $SN (./install.sh)"
done
if [ -n "${PLAYWRIGHT_BROWSERS_PATH:-}" ] || ls "$HOME/.cache/ms-playwright" >/dev/null 2>&1 || [ -n "${CHROMIUM_PATH:-}" ]; then good "browser-binaries" "${CHROMIUM_PATH:-${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}}"
else meh "browser-binaries" "geen Playwright-browser gevonden (npx playwright install chromium)"; fi
# Render-bibliotheken voor Manim/Cairo (alleen Linux)
if [ "$OS" = Linux ] && command -v ldconfig >/dev/null; then
  for lib in libcairo.so libpango-1.0.so libass.so; do ldconfig -p 2>/dev/null | grep -q "$lib" && good "lib: $lib" "aanwezig" || meh "lib: $lib" "ontbreekt (apt: libcairo2 libpango-1.0-0 libass9)"; done
fi
# Skills
if [ -d "$SKILLS_DIR" ]; then
  n=0; badsk=""
  for d in "$SKILLS_DIR"/*/; do
    [ -f "$d/SKILL.md" ] || continue; n=$((n+1))
    head -1 "$d/SKILL.md" | grep -q '^---' && grep -q '^name:' "$d/SKILL.md" && grep -q '^description:' "$d/SKILL.md" || badsk="$badsk $(basename "$d")"
  done
  good "skills" "$n met SKILL.md in $SKILLS_DIR"
  [ -n "$badsk" ] && nope "skill-frontmatter" "ongeldig (name/description ontbreekt):$badsk"
  for s in unslop-anything hyperframes remotion-best-practices creative-director; do
    [ -f "$SKILLS_DIR/$s/SKILL.md" ] && good "skill: $s" "geïnstalleerd" || meh "skill: $s" "ontbreekt (skill-manager install-official / install.sh)"
  done
else nope "skills" "$SKILLS_DIR bestaat niet (./install.sh)"; fi
# Veiligheid: telemetrie en geheimen
[ "${HYPERFRAMES_NO_TELEMETRY:-}" = 1 ] || [ "${DO_NOT_TRACK:-}" = 1 ] && good "telemetrie" "uit (HYPERFRAMES_NO_TELEMETRY/DO_NOT_TRACK)" || meh "telemetrie" "zet HYPERFRAMES_NO_TELEMETRY=1 en DO_NOT_TRACK=1 om HyperFrames-telemetrie uit te schakelen"
for f in "$HOME/.claude/studio/.env" ./.env; do
  [ -f "$f" ] || continue
  perm=$(stat -c %a "$f" 2>/dev/null || stat -f %Lp "$f" 2>/dev/null)
  case "$perm" in 600|400) good "geheimen $f" "rechten $perm" ;; *) meh "geheimen $f" "rechten $perm: maak privé met chmod 600" ;; esac
done

if [ -n "$JSON" ]; then
  printf "$LOG" | python3 -c 'import sys,json; rows=[l.rstrip("\n").split("\t") for l in sys.stdin if l.strip()]; json.dump({"ok":sum(r[0]=="ok" for r in rows),"warn":sum(r[0]=="warn" for r in rows),"fail":sum(r[0]=="fail" for r in rows),"checks":[{"status":r[0],"item":r[1],"detail":r[2] if len(r)>2 else ""} for r in rows]}, open(sys.argv[1],"w"), ensure_ascii=False, indent=2)' "$JSON"
fi
echo "  → $ok in orde, $warn waarschuwingen, $bad problemen"
[ "$bad" -eq 0 ]
