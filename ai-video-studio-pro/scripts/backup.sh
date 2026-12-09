#!/usr/bin/env bash
# Back up or restore a Docker Compose install.
#
#   scripts/backup.sh                 database dump plus all media (projects, uploads, models config)
#   scripts/backup.sh --db-only       database dump only
#   scripts/backup.sh --restore FILE  restore a database dump (stop api and worker first)
#
# Backups go to $AVS_DATA_PATH/backups (default ./data/backups). The last 14 database dumps are kept.
set -euo pipefail

ROOT="${AVS_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
cd "$ROOT"
env_get() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2- || true; }
DATA="$(env_get AVS_DATA_PATH)"; DATA="${DATA:-./data}"
PGUSER="$(env_get POSTGRES_USER)"; PGUSER="${PGUSER:-avs}"
PGDB="$(env_get POSTGRES_DB)"; PGDB="${PGDB:-avs}"
OUT="$DATA/backups"
mkdir -p "$OUT"
QUIET=0; DB_ONLY=0; RESTORE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --quiet) QUIET=1 ;;
    --db-only) DB_ONLY=1 ;;
    --restore) RESTORE="${2:?file required}"; shift ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
  shift
done
say() { [ "$QUIET" = 1 ] || echo "$@" >&2; }

if [ -n "$RESTORE" ]; then
  [ -f "$RESTORE" ] || { echo "No such file: $RESTORE" >&2; exit 1; }
  say "Restoring $RESTORE into database $PGDB"
  docker compose exec -T db pg_restore --clean --if-exists --no-owner -U "$PGUSER" -d "$PGDB" < "$RESTORE"
  say "Restored."
  exit 0
fi

ts="$(date -u +%Y%m%d-%H%M%S)"
dump="$OUT/db-$ts.dump"
docker compose exec -T db pg_dump -Fc -U "$PGUSER" "$PGDB" > "$dump"
say "Database: $dump"
ls -1t "$OUT"/db-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f --
if [ "$DB_ONLY" = 0 ]; then
  media="$OUT/media-$ts.tar.gz"
  tar -czf "$media" -C "$DATA" --exclude=app/updates app
  say "Media: $media"
fi
echo "$dump"
