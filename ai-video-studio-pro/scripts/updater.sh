#!/usr/bin/env bash
# Host-side updater for a Docker Compose install of AI Video Studio Pro.
#
#   scripts/updater.sh deploy 0.2.0     switch to an image version (with health check and automatic rollback)
#   scripts/updater.sh rollback 0.1.0   switch back to an older version
#   scripts/updater.sh watch            handle a request made from the admin dashboard, if there is one
#   scripts/updater.sh status           print the current version and the last result
#
# `watch` is meant to run every minute from the systemd timer (or cron job) that install.sh sets up.
# Before every switch the database is backed up. If the new version is not healthy within two minutes,
# the previous version and the pre-update database are restored automatically.
set -euo pipefail

ROOT="${AVS_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
cd "$ROOT"
[ -f .env ] || { echo "No .env in $ROOT. Run scripts/install.sh first." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required (apt install jq / brew install jq)" >&2; exit 1; }

env_get() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2- || true; }
DATA="$(env_get AVS_DATA_PATH)"; DATA="${DATA:-./data}"
PORT="$(env_get AVS_PORT)"; PORT="${PORT:-8000}"
UPD="$DATA/app/updates"
mkdir -p "$UPD" "$DATA/backups"
# The app container runs as uid 1000 and writes update requests into this folder.
if [ "$(id -u)" = 0 ]; then chown 1000:1000 "$UPD"; fi
LOCK="$UPD/.lock"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
current_version() { local v; v="$(env_get AVS_VERSION)"; echo "${v:-latest}"; }

set_version() {
  if grep -qE '^AVS_VERSION=' .env; then
    sed -i.bak -E "s/^AVS_VERSION=.*/AVS_VERSION=$1/" .env && rm -f .env.bak
  else
    printf '\nAVS_VERSION=%s\n' "$1" >> .env
  fi
}

write_status() { # state version message
  jq -n --arg s "$1" --arg v "$2" --arg m "$3" --arg at "$(now)" \
    '{state:$s, version:$v, message:$m, at:$at}' > "$UPD/status.json.tmp"
  mv "$UPD/status.json.tmp" "$UPD/status.json"
}

add_history() { # action version result
  local h="$UPD/history.json"
  [ -s "$h" ] || echo '[]' > "$h"
  jq --arg a "$1" --arg v "$2" --arg r "$3" --arg at "$(now)" \
    '. + [{action:$a, version:$v, result:$r, at:$at}] | .[-100:]' "$h" > "$h.tmp"
  mv "$h.tmp" "$h"
}

healthy() { # expected version
  local want="$1" got
  for _ in $(seq 1 30); do
    got="$(curl -fsS "http://127.0.0.1:$PORT/api/health" 2>/dev/null | jq -r .version 2>/dev/null || true)"
    if [ -n "$got" ] && { [ "$want" = "latest" ] || [ "$got" = "$want" ]; }; then return 0; fi
    sleep 4
  done
  return 1
}

switch() { # action target
  local action="$1" target="${2#v}" prev dump image
  [[ "$target" =~ ^[0-9A-Za-z.-]+$ ]] || { echo "Invalid version: $target" >&2; return 2; }
  prev="$(current_version)"
  write_status running "$target" "$action from $prev"
  echo "Backing up the database before switching $prev -> $target"
  dump="$("$ROOT/scripts/backup.sh" --db-only --quiet)"
  set_version "$target"
  image="$(env_get AVS_IMAGE)"; image="${image:-ghcr.io/jamalja844-boop/ai-video-studio-pro}"
  if ! docker compose pull api worker && ! docker image inspect "$image:$target" >/dev/null 2>&1; then
    set_version "$prev"
    write_status failed "$target" "Image $target could not be pulled; still on $prev"
    add_history "$action" "$target" "failed: pull"
    return 1
  fi
  # `up` fails when the new api never becomes healthy; the health check below decides what happens.
  docker compose up -d api worker || true
  if healthy "$target"; then
    write_status succeeded "$target" "Now running $target (was $prev)"
    add_history "$action" "$target" "succeeded"
    docker image prune -f >/dev/null 2>&1 || true
    echo "Running $target"
    return 0
  fi
  echo "Version $target is not healthy. Rolling back to $prev." >&2
  docker compose logs --tail 50 api >&2 || true
  set_version "$prev"
  docker compose stop api worker
  "$ROOT/scripts/backup.sh" --restore "$dump" || echo "Database restore reported errors." >&2
  docker compose up -d api worker || true
  if healthy "$prev"; then
    write_status rolled_back "$prev" "Version $target failed its health check; restored $prev and its database"
    add_history "$action" "$target" "rolled back to $prev"
  else
    write_status failed "$prev" "Rollback to $prev is not healthy either. Check 'docker compose logs'."
    add_history "$action" "$target" "failed: rollback unhealthy"
  fi
  return 1
}

with_lock() {
  exec 9>"$LOCK"
  flock -n 9 || { echo "Another update is running." >&2; exit 0; }
  "$@"
}

watch_once() {
  local req="$UPD/request.json" action version
  [ -f "$req" ] || return 0
  action="$(jq -r .action "$req")"; version="$(jq -r .version "$req")"
  mv "$req" "$UPD/request.processing.json"
  case "$action" in
    update|rollback) switch "$action" "$version" || true ;;
    *) write_status failed "$version" "Unknown action: $action" ;;
  esac
  rm -f "$UPD/request.processing.json"
}

case "${1:-}" in
  deploy|update) [ -n "${2:-}" ] || { echo "usage: $0 deploy VERSION" >&2; exit 2; }; with_lock switch update "$2" ;;
  rollback) [ -n "${2:-}" ] || { echo "usage: $0 rollback VERSION" >&2; exit 2; }; with_lock switch rollback "$2" ;;
  watch) with_lock watch_once ;;
  status) echo "configured version: $(current_version)"; cat "$UPD/status.json" 2>/dev/null || echo "no updates yet" ;;
  *) sed -n '2,12p' "$0"; exit 2 ;;
esac
