#!/bin/bash
# Dagelijkse back-up van alle databases en bestanden; 14 dagen bewaard in /var/backups/clean.
# De back-up bevat persoonsgegevens en sleutels: kopieer hem versleuteld naar een andere plek.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
doel="${BACKUP_DIR:-/var/backups/clean}/$(date +%Y-%m-%d_%H%M%S)"
mkdir -p "$doel"
trap 'rm -rf "$doel.bezig"' EXIT
mv "$doel" "$doel.bezig"
for db in cleanoffice clean_tijd clean_ritten clean_smtp; do docker compose exec -T db pg_dump -U postgres -Fc "$db" > "$doel.bezig/$db.dump"; done
docker compose exec -T office tar cz -C /app/backend/data . > "$doel.bezig/office.tar.gz"
for a in tijd ritten smtp; do docker compose exec -T $a tar cz -C /data . > "$doel.bezig/$a.tar.gz"; done
cp .env "$doel.bezig/instellingen.env"
mv "$doel.bezig" "$doel"
find "$(dirname "$doel")" -mindepth 1 -maxdepth 1 -type d -name '20??-*' -mtime +14 -exec rm -rf {} +
echo "Back-up klaar: $doel"
