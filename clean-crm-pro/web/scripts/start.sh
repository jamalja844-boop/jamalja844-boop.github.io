#!/bin/sh
# Maakt de werkmappen aan en ruimt tijdelijke bestanden op die na een stroomstoring zijn blijven staan.
set -e
mkdir -p "$DATA_DIR/files" "$DATA_DIR/backups" "$TMPDIR" 2>/dev/null || { echo "De map $DATA_DIR is niet beschrijfbaar voor gebruiker 10001."; exit 1; }
find "$TMPDIR" -mindepth 1 -maxdepth 1 -mmin +720 -exec rm -rf {} + 2>/dev/null || true
exec "$@"
