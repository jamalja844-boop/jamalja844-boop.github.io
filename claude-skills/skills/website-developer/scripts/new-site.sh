#!/usr/bin/env bash
# new-site.sh — maak een nieuw websiteproject op basis van het Vite + TypeScript + Tailwind + GSAP + Three.js-sjabloon.
# Gebruik: new-site.sh <mapnaam> [--no-install]
# Overschrijft nooit een bestaande map. Er wordt niets gepubliceerd.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TPL="$HERE/../templates/vite-site"
NAME="${1:-}"
[ -z "$NAME" ] && { echo "Gebruik: $0 <mapnaam> [--no-install]" >&2; exit 2; }
[ -e "$NAME" ] && { echo "FOUT: '$NAME' bestaat al; kies een andere naam (er wordt niets overschreven)." >&2; exit 1; }
command -v node >/dev/null || { echo "FOUT: Node.js >= 20 is nodig (https://nodejs.org)." >&2; exit 1; }
mkdir -p "$NAME"
# kopieer zonder build-artefacten en node_modules
tar -C "$TPL" --exclude=node_modules --exclude=dist -cf - . | tar -C "$NAME" -xf -
SLUG="$(basename "$NAME" | tr '[:upper:] ' '[:lower:]-' | tr -cd 'a-z0-9-')"
sed -i.bak "s/\"name\": *\"[^\"]*\"/\"name\": \"${SLUG:-site}\"/" "$NAME/package.json" && rm -f "$NAME/package.json.bak"
[ -f "$NAME/.env.example" ] && [ ! -f "$NAME/.env" ] && cp "$NAME/.env.example" "$NAME/.env"
if [ "${2:-}" != "--no-install" ]; then
  (cd "$NAME" && npm install --no-audit --no-fund)
fi
cat <<MSG
✔ Project '$NAME' aangemaakt.
  cd $NAME
  npm run dev        # ontwikkelserver
  npm run build      # productie-build naar dist/
  node $HERE/audit.mjs --dir dist   # SEO / toegankelijkheid / prestaties
Pas de inhoud aan in index.html, kleuren in src/styles/main.css (@theme). Zet geheimen alleen in .env (staat in .gitignore).
MSG
