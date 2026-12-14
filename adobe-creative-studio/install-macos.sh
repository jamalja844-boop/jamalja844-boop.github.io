#!/usr/bin/env bash
# Adobe Creative Studio installer (macOS)
# Installs & configures: photoshop-mcp, Adobe_Premiere_Pro_MCP, after-effects-mcp
# for Claude Code and OpenAI Codex. Pinned to reviewed versions. Asks before any
# security-relevant change. Usage:  bash install-macos.sh   (add --yes to accept the defaults shown)
set -euo pipefail

KIT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE="$HOME/.adobe-mcp"
STAMP="$(date +%Y-%m-%dT%H-%M-%S)"
BACKUP="$BASE/backups/$STAMP"
LOG="$BASE/install-$STAMP.log"
YES=false; [[ "${1:-}" == "--yes" ]] && YES=true

# Reviewed, pinned versions (security-checked 2026-12-14)
PS_PKG="@alisaitteke/photoshop-mcp@1.7.38"
PR_REPO="https://github.com/hetpatel-11/Adobe_Premiere_Pro_MCP.git"; PR_COMMIT="b644313abcd92b6bd0529dfa56542c314a580b8d"
AE_REPO="https://github.com/Dakkshin/after-effects-mcp.git";         AE_COMMIT="88d5fbf08b7ae9f015ee98e5f8c4904095cf8202"

mkdir -p "$BASE" "$BACKUP"
exec > >(tee -a "$LOG") 2>&1

ask() { # ask "question" default(y/n)
  local d="${2:-n}"; if $YES; then [[ "$d" == y ]]; return; fi
  local a; read -r -p "$1 [$( [[ $d == y ]] && echo Y/n || echo y/N )] " a </dev/tty || a=""
  a="${a:-$d}"; [[ "$a" =~ ^[Yy] ]]
}
hdr() { printf '\n\033[1;34m== %s ==\033[0m\n' "$1"; }
ver_of_app() { /usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$1/Contents/Info.plist" 2>/dev/null || echo "?"; }

if [[ "$(uname -s)" != "Darwin" && "${ADOBE_STUDIO_TEST:-}" != "1" ]]; then echo "This script is for macOS. Use install-windows.ps1 on Windows."; exit 1; fi

# ------------------------------------------------------------------ 1. System check
hdr "1. Systeemcontrole"
echo "OS:        $(sw_vers -productName 2>/dev/null || uname -s) $(sw_vers -productVersion 2>/dev/null || uname -r) ($(uname -m))"
NODE_OK=false
if command -v node >/dev/null; then
  NV="$(node -v)"; NM="${NV#v}"; NM="${NM%%.*}"
  echo "Node.js:   $NV  (npm $(npm -v))"; [[ "$NM" -ge 20 ]] && NODE_OK=true || echo "  ! Node 20+ is required (Premiere MCP)."
else echo "Node.js:   NOT FOUND"; fi
command -v git    >/dev/null && echo "Git:       $(git --version)"           || echo "Git:       NOT FOUND (run: xcode-select --install)"
command -v claude >/dev/null && echo "Claude:    $(claude --version 2>/dev/null)" || echo "Claude:    NOT FOUND (Claude Code config will be skipped)"
command -v codex  >/dev/null && echo "Codex:     $(codex --version 2>/dev/null)"  || echo "Codex:     NOT FOUND (config.toml is still written)"
command -v ffmpeg >/dev/null && echo "FFmpeg:    $(ffmpeg -version | head -1)"     || echo "FFmpeg:    NOT FOUND (optional: brew install ffmpeg)"

find_app() { ls -d /Applications/Adobe\ "$1"*/Adobe\ "$1"*.app 2>/dev/null | sort | tail -1 || true; }
PS_APP="$(find_app Photoshop)"; PR_APP="$(find_app "Premiere Pro")"; AE_APP="$(find_app "After Effects")"
for pair in "Photoshop|$PS_APP" "Premiere Pro|$PR_APP" "After Effects|$AE_APP"; do
  n="${pair%%|*}"; app="${pair#*|}"
  if [[ -n "$app" ]]; then echo "$n: $(basename "$app" .app)  v$(ver_of_app "$app")"; else echo "$n: NOT FOUND"; fi
done
echo
echo "Compatibiliteit:"
echo "  Photoshop MCP     : Photoshop 2012+ (WebP/AVIF-export 23.2+, Generative Fill 24+, UXP-bridge 24+)"
echo "  Premiere Pro MCP  : Premiere Pro 2020 (v14)+  (getest op 26.0), Node 20+"
echo "  After Effects MCP : After Effects 2022 (v22)+"

if ! $NODE_OK; then
  if command -v brew >/dev/null && ask "Node.js 20+ ontbreekt. Installeren met Homebrew (brew install node@22)?" n; then
    brew install node@22; export PATH="$(brew --prefix node@22)/bin:$PATH"
  else echo "Installeer Node.js 22 LTS van https://nodejs.org en start dit script opnieuw."; exit 1; fi
fi
command -v git >/dev/null || { echo "Git is vereist."; exit 1; }
NODE_BIN="$(command -v node)"

# ------------------------------------------------------------------ 2. MCP servers
hdr "2. MCP-servers installeren in $BASE"
echo "-> Photoshop MCP ($PS_PKG)"
mkdir -p "$BASE/photoshop"
[[ -f "$BASE/photoshop/package.json" ]] || echo '{"name":"adobe-studio-photoshop","private":true}' > "$BASE/photoshop/package.json"
npm install --prefix "$BASE/photoshop" "$PS_PKG" --no-audit --no-fund --save-exact
PS_ENTRY="$BASE/photoshop/node_modules/@alisaitteke/photoshop-mcp/dist/index.js"

clone_pinned() { # dir repo commit
  if [[ -d "$1/.git" ]]; then git -C "$1" fetch --quiet origin; else git clone --quiet "$2" "$1"; fi
  git -C "$1" -c advice.detachedHead=false checkout --quiet "$3"
  echo "   $(git -C "$1" log -1 --format='%h %cd')"
}
echo "-> Premiere Pro MCP (commit ${PR_COMMIT:0:7})"
clone_pinned "$BASE/premiere" "$PR_REPO" "$PR_COMMIT"
( cd "$BASE/premiere" && npm ci --no-audit --no-fund && npm run build )
PR_ENTRY="$BASE/premiere/dist/index.js"

echo "-> After Effects MCP (commit ${AE_COMMIT:0:7})  [let op: NIET het npm-pakket 'after-effects-mcp', dat is een andere auteur]"
clone_pinned "$BASE/after-effects" "$AE_REPO" "$AE_COMMIT"
( cd "$BASE/after-effects" && npm ci --no-audit --no-fund )   # postinstall = build
AE_ENTRY="$BASE/after-effects/build/index.js"

for f in "$PS_ENTRY" "$PR_ENTRY" "$AE_ENTRY"; do [[ -f "$f" ]] || { echo "Build failed: $f missing"; exit 1; }; done

# ------------------------------------------------------------------ 3. Adobe bridge plugins
hdr "3. Adobe-bridgeplugins"
PR_TEMP="/tmp/premiere-mcp-bridge"; mkdir -p "$PR_TEMP"
CEP_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions"
mkdir -p "$CEP_DIR"
if [[ -d "$CEP_DIR/MCPBridgeCEP" ]]; then cp -R "$CEP_DIR/MCPBridgeCEP" "$BACKUP/MCPBridgeCEP"; fi
mkdir -p "$CEP_DIR/MCPBridgeCEP"; cp -R "$BASE/premiere/cep-plugin/." "$CEP_DIR/MCPBridgeCEP/"
echo "Premiere CEP-panel geïnstalleerd: $CEP_DIR/MCPBridgeCEP"

echo
echo "BEVEILIGING: het Premiere-panel is niet door Adobe gesigneerd. Premiere laadt het alleen als"
echo "'CEP PlayerDebugMode' aan staat (com.adobe.CSXS.9..15). Dat staat dan toe dat ongesigneerde"
echo "CEP-extensies laden voor jouw gebruikersaccount. Terugdraaien: bash $KIT/uninstall-debugmode-macos.sh"
if ask "CEP PlayerDebugMode inschakelen voor het Premiere MCP-panel?" n; then
  for v in 9 10 11 12 13 14 15; do
    defaults read "com.adobe.CSXS.$v" PlayerDebugMode >/dev/null 2>&1 && defaults read "com.adobe.CSXS.$v" PlayerDebugMode > "$BACKUP/CSXS.$v.PlayerDebugMode" || true
    defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1
  done; echo "PlayerDebugMode = 1"
else echo "Overgeslagen: het Premiere-panel verschijnt pas nadat je dit inschakelt (script opnieuw draaien)."; fi

if [[ -n "$AE_APP" ]]; then
  AE_PANELS="$(dirname "$AE_APP")/Scripts/ScriptUI Panels"
  if ask "After Effects-bridgepanel kopiëren naar '$AE_PANELS' (vraagt mogelijk je wachtwoord)?" y; then
    [[ -f "$AE_PANELS/mcp-bridge-auto.jsx" ]] && cp "$AE_PANELS/mcp-bridge-auto.jsx" "$BACKUP/" || true
    mkdir -p "$AE_PANELS" 2>/dev/null || sudo mkdir -p "$AE_PANELS"
    cp "$BASE/after-effects/build/scripts/mcp-bridge-auto.jsx" "$AE_PANELS/" 2>/dev/null || sudo cp "$BASE/after-effects/build/scripts/mcp-bridge-auto.jsx" "$AE_PANELS/"
    echo "AE-panel geïnstalleerd."
  fi
else echo "After Effects niet gevonden: panel later handmatig kopiëren (zie README-ADOBE-KNOPPEN.md)."; fi
echo "Photoshop: geen plugin nodig (AppleScript/ExtendScript). Optionele UXP-bridge alleen voor Neural Filters."
echo "  Eerste keer: macOS vraagt 'Terminal/Claude wil Photoshop besturen' -> klik OK (Automatisering)."

# ------------------------------------------------------------------ 4. Clients + skills
hdr "4. Claude Code, Codex, skills en huisstijl"
"$NODE_BIN" "$KIT/scripts/configure-clients.mjs" --base="$BASE" --backup-dir="$BACKUP" --node="$NODE_BIN" \
  --ps-entry="$PS_ENTRY" --pr-entry="$PR_ENTRY" --ae-entry="$AE_ENTRY" --pr-temp="$PR_TEMP"

# ------------------------------------------------------------------ 5. Test
hdr "5. Verbindingstest"
echo "Open nu Photoshop, Premiere Pro (met een project + gestart MCP Bridge-panel) en After Effects (met het panel open)."
if ask "Verbindingen nu testen?" y; then "$NODE_BIN" "$BASE/scripts/test-connections.mjs" || true; fi

hdr "Klaar"
echo "Log:      $LOG"
echo "Back-ups: $BACKUP"
echo "Knoppen:  $BASE/README-ADOBE-KNOPPEN.md"
echo "Herstart Claude Code en Codex zodat ze de nieuwe MCP-servers laden."
