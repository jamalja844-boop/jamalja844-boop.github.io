#!/usr/bin/env bash
# install.sh — installeert de Video & Website Studio-skills voor Claude Code (macOS / Linux / WSL).
#
#   ./install.sh                 interactief: skills + gedeelde tools (~/.claude/studio)
#   ./install.sh --yes           geen vragen; bestaande skills met dezelfde naam worden eerst geback-upt
#   ./install.sh --skills-only   alleen de skills kopiëren (geen Python/Node-pakketten)
#   ./install.sh --system-deps   ook systeempakketten installeren (ffmpeg, espeak-ng, hunspell, fonts, pango/cairo) via brew/apt
#   ./install.sh --dest DIR      andere skills-map (standaard ~/.claude/skills; projectgebonden: .claude/skills)
#   ./install.sh --dry-run       laat alleen zien wat er zou gebeuren
#   ./install.sh --official      ook de officiële skills (Unslop Anything, HyperFrames, Remotion) op de vastgepinde,
#                                gecontroleerde versie installeren; per groep eerst review + bevestiging (tenzij --yes)
#
# Veiligheid:
#   - Bestaande skills worden NOOIT zonder back-up en toestemming overschreven (back-up: ~/.claude/skills-backup/<tijd>/).
#   - Systeempakketten (sudo/brew) alleen met --system-deps, en dan nog met bevestiging (tenzij --yes).
#   - Python-pakketten gaan in een eigen venv (~/.claude/studio/.venv), Node-pakketten in ~/.claude/studio/node_modules.
#   - Er worden geen API-sleutels gevraagd of opgeslagen, en er wordt niets gepubliceerd.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="$HOME/.claude/skills"
STUDIO="${STUDIO_HOME:-$HOME/.claude/studio}"
YES=0; SKILLS_ONLY=0; SYSDEPS=0; DRY=0; OFFICIAL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --yes|-y) YES=1 ;;
    --skills-only) SKILLS_ONLY=1 ;;
    --system-deps) SYSDEPS=1 ;;
    --dest) DEST="$2"; shift ;;
    --dry-run) DRY=1 ;;
    --official) OFFICIAL=1 ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "Onbekende optie: $1" >&2; exit 2 ;;
  esac
  shift
done

# Vastgepinde, geverifieerde versies
PY_PKGS=("faster-whisper==1.2.1" "auto-editor==31.12.0")
PY_OPTIONAL=("manim==0.22.1")
NODE_PKGS=("playwright@1.63.0" "axe-core@4.14.1")

say()  { printf '%s\n' "$*"; }
step() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }
run()  { if [ "$DRY" = 1 ]; then say "  (dry-run) $*"; else "$@"; fi; }
ask()  { [ "$YES" = 1 ] && return 0; local a; read -r -p "  $1 [j/N] " a </dev/tty || return 1; [[ "$a" =~ ^[jJyY] ]]; }

OS="$(uname -s)"
step "Omgeving"
say "  OS: $OS $(uname -m)   skills → $DEST   gedeelde tools → $STUDIO"
bash "$HERE/doctor.sh" --short || true

# ---------------------------------------------------------------- 1. skills kopiëren
step "Skills installeren"
run mkdir -p "$DEST"
TS="$(date +%Y%m%d-%H%M%S)"
BACKUP="$HOME/.claude/skills-backup/$TS"
installed=0; skipped=0; backed=0
for src in "$HERE"/skills/*/; do
  name="$(basename "$src")"
  [ -f "$src/SKILL.md" ] || continue
  tgt="$DEST/$name"
  if [ -e "$tgt" ]; then
    if diff -rq -x node_modules -x out -x output -x dist -x vendor -x .hyperframes "$src" "$tgt" >/dev/null 2>&1; then
      say "  = $name (al up-to-date)"; skipped=$((skipped+1)); continue
    fi
    if ask "Skill '$name' bestaat al in $DEST en wijkt af. Back-up maken en vervangen?"; then
      run mkdir -p "$BACKUP"; run mv "$tgt" "$BACKUP/$name"; backed=$((backed+1))
      say "  ↺ back-up: $BACKUP/$name"
    else
      say "  - $name overgeslagen (bestaande versie behouden)"; skipped=$((skipped+1)); continue
    fi
  fi
  run mkdir -p "$tgt"
  if [ "$DRY" = 0 ]; then
    tar -C "$src" --exclude=node_modules --exclude=out --exclude=output --exclude=dist --exclude=vendor --exclude=.hyperframes -cf - . | tar -C "$tgt" -xf -
    find "$tgt" -name '*.sh' -exec chmod +x {} +
  fi
  say "  ✔ $name"; installed=$((installed+1))
done
say "  $installed geïnstalleerd, $skipped overgeslagen, $backed geback-upt"

# ---------------------------------------------------------------- officiële skills (optioneel)
if [ "$OFFICIAL" = 1 ]; then
  step "Officiële skills (vastgepind in skill-manager/manifest.json)"
  MGR="$HERE/skills/skill-manager/scripts/manage.py"
  export CLAUDE_SKILLS_DIR="$DEST" HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1
  for g in unslop-anything hyperframes remotion; do
    python3 "$MGR" install-official "$g" || { say "  ! review van $g mislukt (netwerk?) — overgeslagen"; continue; }
    if [ "$DRY" = 1 ]; then continue; fi
    if ask "Officiële skills '$g' installeren (zie review hierboven)?"; then
      python3 "$MGR" install-official "$g" --confirm || say "  ! installatie van $g mislukt; herstel: python3 $MGR backups / restore"
    fi
  done
fi

[ "$SKILLS_ONLY" = 1 ] && { say; say "Klaar (alleen skills). Gedeelde tools later: ./install.sh"; exit 0; }

# ---------------------------------------------------------------- 2. systeempakketten (optioneel)
if [ "$SYSDEPS" = 1 ]; then
  step "Systeempakketten"
  if [ "$OS" = Darwin ] && command -v brew >/dev/null; then
    CMD=(brew install ffmpeg espeak-ng hunspell pango cairo pkg-config)
  elif command -v apt-get >/dev/null; then
    CMD=(sudo apt-get install -y ffmpeg espeak-ng hunspell hunspell-nl hunspell-en-us fonts-noto-core fonts-dejavu libpango1.0-dev libcairo2-dev pkg-config)
  elif command -v dnf >/dev/null; then
    CMD=(sudo dnf install -y ffmpeg espeak-ng hunspell hunspell-nl hunspell-en google-noto-sans-fonts pango-devel cairo-devel pkgconf)
  else
    CMD=()
    say "  Geen ondersteunde pakketbeheerder gevonden; installeer ffmpeg, espeak-ng, hunspell en Noto-fonts handmatig."
  fi
  if [ ${#CMD[@]} -gt 0 ]; then
    say "  Voorstel: ${CMD[*]}"
    if ask "Deze systeemwijziging uitvoeren?"; then run "${CMD[@]}"; else say "  overgeslagen"; fi
  fi
else
  command -v ffmpeg >/dev/null || say "  ! ffmpeg ontbreekt. Installeer het (macOS: brew install ffmpeg; Ubuntu: sudo apt install ffmpeg) of draai ./install.sh --system-deps"
fi

# ---------------------------------------------------------------- 3. Python-venv
step "Python-tools ($STUDIO/.venv)"
PYBIN="$(command -v python3 || true)"
if [ -z "$PYBIN" ]; then
  say "  ! python3 niet gevonden: ondertitels, auto-editor en Manim zijn pas beschikbaar na installatie van Python ≥ 3.10."
else
  pyv="$("$PYBIN" -c 'import sys;print("%d.%d"%sys.version_info[:2])')"
  say "  python3 $pyv"
  run mkdir -p "$STUDIO"
  [ -x "$STUDIO/.venv/bin/python" ] || run "$PYBIN" -m venv "$STUDIO/.venv"
  run "$STUDIO/.venv/bin/python" -m pip install --quiet --upgrade pip
  run "$STUDIO/.venv/bin/python" -m pip install --quiet "${PY_PKGS[@]}" && say "  ✔ ${PY_PKGS[*]}" || say "  ! pip-installatie mislukt (zie melding hierboven)"
  if run "$STUDIO/.venv/bin/python" -m pip install --quiet "${PY_OPTIONAL[@]}"; then
    say "  ✔ ${PY_OPTIONAL[*]}"
  else
    say "  ! Manim kon niet worden geïnstalleerd (meestal ontbreken pango/cairo: draai ./install.sh --system-deps). De andere skills werken wel."
  fi
fi

# ---------------------------------------------------------------- 4. Node-tools
step "Node-tools ($STUDIO/node_modules)"
if ! command -v node >/dev/null; then
  say "  ! Node.js niet gevonden (≥ 20 nodig voor Remotion, HyperFrames, GSAP-renders en websites): https://nodejs.org"
else
  say "  node $(node -v)"
  if [ ! -f "$STUDIO/package.json" ] && [ "$DRY" = 0 ]; then
    printf '{ "name": "claude-studio-tools", "private": true, "description": "Gedeelde tools voor de Claude Code studio-skills" }\n' > "$STUDIO/package.json"
  fi
  run npm install --prefix "$STUDIO" --no-audit --no-fund --loglevel=error "${NODE_PKGS[@]}" && say "  ✔ ${NODE_PKGS[*]}" || say "  ! npm-installatie mislukt (zie melding hierboven)"
  if [ -n "${CHROMIUM_PATH:-}" ]; then
    say "  CHROMIUM_PATH is gezet ($CHROMIUM_PATH): geen browserdownload nodig"
  elif [ "$DRY" = 0 ] && node -e "require('$STUDIO/node_modules/playwright').chromium.launch().then(b=>b.close()).catch(()=>process.exit(1))" 2>/dev/null; then
    say "  ✔ Chromium voor Playwright is al aanwezig"
  elif ask "Chromium voor Playwright downloaden (~170 MB, officiële Playwright-bron)?"; then
    run npx --prefix "$STUDIO" playwright install chromium || say "  ! download mislukt; zet CHROMIUM_PATH naar een bestaande Chrome/Chromium"
  fi
fi

step "Klaar"
say "  Controle:  bash $HERE/doctor.sh   |  skills beheren: python3 $DEST/skill-manager/scripts/manage.py list"
say "  Testen:    bash $HERE/run-tests.sh            (alle skills, ~10 min)"
say "  Gebruik in Claude Code: /video-studio, /website-builder, /ui-review, /creative-director, ... (zie README.md)"
