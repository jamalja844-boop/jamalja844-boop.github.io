#!/usr/bin/env bash
# Installeert de designplugins uit hun officiële repositories. Kan veilig opnieuw worden uitgevoerd.
#   install-design-plugins.sh           voor dit project (komt in .claude/settings.json)
#   install-design-plugins.sh user      voor alle projecten op deze computer
set -euo pipefail
scope="${1:-project}"
case "$scope" in project|user|local) ;; *) echo "Gebruik: $0 [project|user|local]" >&2; exit 2 ;; esac
command -v claude >/dev/null || { echo "Claude Code (claude) is niet gevonden." >&2; exit 1; }

failed=0
add() { # repository plugin@marketplace
  claude plugin marketplace add --scope "$scope" "$1" </dev/null >/dev/null 2>&1 || true # bestaat mogelijk al
  if claude plugin install --scope "$scope" "$2" </dev/null; then :; else echo "MISLUKT: $2" >&2; failed=1; fi
}
add anthropics/claude-plugins-official frontend-design@claude-plugins-official
add heydamir/unslop                    unslop@heydamir
add Nutlope/hallmark                   hallmark@hallmark
add emilkowalski/skills                emil@emilkowalski
add 21st-dev/magic-mcp                 21st@21st-dev
[ "$failed" = 0 ] && echo "Klaar. Start Claude Code opnieuw om de skills te laden."
exit "$failed"
