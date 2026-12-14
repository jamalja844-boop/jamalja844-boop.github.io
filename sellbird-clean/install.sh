#!/usr/bin/env bash
# =====================================================================
# Sellbird installeren voor Clean Schoonmaakbedrijf B.V. (macOS / Linux)
#
#   ./install.sh                    # Claude Code (Claude Pro/Max-abonnement)
#   ./install.sh --brain codex      # Codex (ChatGPT-abonnement)
#   ./install.sh --demo             # + fictieve testdata laden (verzenden op pauze)
#   ./install.sh --dir ~/sellbird   # installatiemap (standaard ~/sellbird)
#
# Er worden GEEN wachtwoorden of API-sleutels gevraagd of opgeslagen door dit
# script. Sleutels zet u later zelf in <map>/.env (rechten 600, nooit in Git).
# =====================================================================
set -euo pipefail

SELLBIRD_REPO="https://github.com/ethanplusai/sellbird.git"
SELLBIRD_COMMIT="b9787e43dd06f75fb000b42aab8cd611fd93abb4"   # gecontroleerde versie 0.5.0
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR="$HOME/sellbird"; BRAIN="claude"; DEMO=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --brain) BRAIN="$2"; shift 2;;
    --dir) DIR="$2"; shift 2;;
    --demo) DEMO=1; shift;;
    -h|--help) sed -n 2,12p "$0"; exit 0;;
    *) echo "Onbekende optie: $1"; exit 1;;
  esac
done
[[ "$BRAIN" == "claude" || "$BRAIN" == "codex" ]] || { echo "--brain moet claude of codex zijn"; exit 1; }

say(){ printf "\n\033[1;36m▸ %s\033[0m\n" "$*"; }

say "Python 3.11+ zoeken"
PY=""
for c in python3.13 python3.12 python3.11 python3; do
  if command -v "$c" >/dev/null && "$c" -c 'import sys; sys.exit(0 if sys.version_info>=(3,11) else 1)'; then PY="$c"; break; fi
done
[[ -n "$PY" ]] || { echo "Python 3.11 of nieuwer ontbreekt (macOS: brew install python@3.13)."; exit 1; }
echo "  gevonden: $($PY --version)"

say "Sellbird ophalen ($DIR)"
if [[ ! -d "$DIR/.git" ]]; then git clone --quiet "$SELLBIRD_REPO" "$DIR"; fi
git -C "$DIR" fetch --quiet origin
git -C "$DIR" checkout --quiet "$SELLBIRD_COMMIT"

say "Nederlandse aanpassingen toepassen (afmeldwoorden, zoekcategorieën)"
if git -C "$DIR" apply --check "$HERE/patches/0001-nederlandse-ondersteuning.patch" 2>/dev/null; then
  git -C "$DIR" apply "$HERE/patches/0001-nederlandse-ondersteuning.patch"
else
  echo "  al toegepast"
fi

say "Virtuele omgeving en afhankelijkheden"
[[ -d "$DIR/.venv" ]] || "$PY" -m venv "$DIR/.venv"
"$DIR/.venv/bin/pip" install --quiet --upgrade pip
"$DIR/.venv/bin/pip" install --quiet -e "$DIR"

say "Configuratie Clean Schoonmaakbedrijf plaatsen"
cp "$HERE/config/sellbird.local.yaml" "$DIR/sellbird.local.yaml"
cp "$HERE/skills/email_rules.md" "$HERE/skills/product_knowledge.md" "$DIR/skills/"
if [[ "$BRAIN" == "codex" ]]; then
  sed -i.bak -e 's/^  provider: claude$/  provider: codex/' -e 's/^  model: ""$/  model: "gpt-5.5"/' "$DIR/sellbird.local.yaml" && rm -f "$DIR/sellbird.local.yaml.bak"
fi
if [[ ! -f "$DIR/.env" ]]; then cp "$DIR/.env.example" "$DIR/.env"; fi
chmod 600 "$DIR/.env"
echo "  .env aangemaakt met rechten 600 (alleen voor u leesbaar)"

say "Controle"
( cd "$DIR" && .venv/bin/sellbird status >/dev/null && echo "  configuratie geldig" )
if [[ "$BRAIN" == "claude" ]]; then
  command -v claude >/dev/null && echo "  Claude Code gevonden" || echo "  LET OP: installeer Claude Code en voer 'claude login' uit"
else
  command -v codex >/dev/null && echo "  Codex gevonden: $(codex --version 2>/dev/null)" || echo "  LET OP: npm i -g @openai/codex@0.159.3 && codex login"
fi

if [[ $DEMO -eq 1 ]]; then
  say "Fictieve testdata laden (verzenden wordt gepauzeerd)"
  ( cd "$DIR" && .venv/bin/python "$HERE/scripts/seed_sellbird.py" --data "$HERE/dashboard/demo-data.json" )
fi

say "Klaar"
cat <<EOF
  Volgende stappen:
   1. Mailbox koppelen (zet sleutels alleen in $DIR/.env):
        Gmail:   sellbird gmail auth
        Outlook: sellbird microsoft auth && sellbird microsoft test
   2. Agent koppelen (toont eerst wat er verandert):
        cd "$DIR" && source .venv/bin/activate && sellbird connect
   3. Signalen bevestigen:  sellbird signals --confirm free
   4. Dashboard openen:     sellbird dashboard
   5. Nederlands overzicht: open $HERE/dashboard/index.html
   Verzenden blijft altijd wachten op uw goedkeuring (require_approval: true).
EOF
