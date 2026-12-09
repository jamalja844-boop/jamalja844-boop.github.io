#!/usr/bin/env bash
# Install AI Video Studio Pro with Docker Compose on Linux or macOS.
# Run from a clone of the repository:  ./scripts/install.sh
#
# Options (or environment variables):
#   --email EMAIL        first admin account (AVS_ADMIN_EMAIL)
#   --password PASSWORD  its password, at least 10 characters with upper/lower case and a digit (AVS_ADMIN_PASSWORD)
#   --version VERSION    image version to run, default latest (AVS_VERSION)
#   --public             listen on all interfaces instead of 127.0.0.1 (put HTTPS in front of it!)
#   --build              build the image locally instead of pulling it from GHCR
#   --no-updater         do not install the automatic update timer
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ROOT="$(pwd)"

EMAIL="${AVS_ADMIN_EMAIL:-}"; PASSWORD="${AVS_ADMIN_PASSWORD:-}"; VERSION="${AVS_VERSION:-latest}"
BIND=127.0.0.1; BUILD=0; UPDATER=1
while [ $# -gt 0 ]; do
  case "$1" in
    --email) EMAIL="$2"; shift ;;
    --password) PASSWORD="$2"; shift ;;
    --version) VERSION="${2#v}"; shift ;;
    --public) BIND=0.0.0.0 ;;
    --build) BUILD=1 ;;
    --no-updater) UPDATER=0 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

need() { command -v "$1" >/dev/null || { echo "Missing: $1. $2" >&2; exit 1; }; }
need docker "Install Docker: https://docs.docker.com/get-docker/"
docker compose version >/dev/null 2>&1 || { echo "Docker Compose v2 is required (docker compose)." >&2; exit 1; }
need curl "Install curl."
need jq "Install jq (apt install jq / brew install jq)."

esc() { printf '%s' "$1" | sed -e 's/[\\|&]/\\&/g'; }
rand() { openssl rand -hex "$1" 2>/dev/null || head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }

if [ -f .env ]; then
  echo "Keeping the existing .env."
else
  if [ -z "$EMAIL" ]; then read -rp "Admin e-mail: " EMAIL; fi
  if [ -z "$PASSWORD" ]; then read -rsp "Admin password: " PASSWORD; echo; fi
  umask 077
  sed -e "s|^AVS_SECRET_KEY=.*|AVS_SECRET_KEY=$(rand 32)|" \
      -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rand 24)|" \
      -e "s|^AVS_BOOTSTRAP_ADMIN_EMAIL=.*|AVS_BOOTSTRAP_ADMIN_EMAIL=$(esc "$EMAIL")|" \
      -e "s|^AVS_BOOTSTRAP_ADMIN_PASSWORD=.*|AVS_BOOTSTRAP_ADMIN_PASSWORD=$(esc "$PASSWORD")|" \
      -e "s|^AVS_BIND=.*|AVS_BIND=$BIND|" \
      -e "s|^AVS_VERSION=.*|AVS_VERSION=$(esc "$VERSION")|" .env.example > .env
  echo "Wrote .env (keep it private)."
fi

DATA="$(grep -E '^AVS_DATA_PATH=' .env | cut -d= -f2- || true)"; DATA="${DATA:-./data}"
PORT="$(grep -E '^AVS_PORT=' .env | cut -d= -f2- || true)"; PORT="${PORT:-8000}"
mkdir -p "$DATA/app" "$DATA/postgres" "$DATA/backups"
# The app container runs as uid 1000.
if [ "$(id -u)" = 0 ]; then chown 1000:1000 "$DATA/app"; else chmod 777 "$DATA/app" 2>/dev/null || true; fi

IMAGE="$(grep -E '^AVS_IMAGE=' .env | cut -d= -f2- || true)"; IMAGE="${IMAGE:-ghcr.io/jamalja844-boop/ai-video-studio-pro}"
TAG="$(grep -E '^AVS_VERSION=' .env | cut -d= -f2- || true)"; TAG="${TAG:-latest}"
docker compose pull db
if [ "$BUILD" = 1 ]; then
  docker compose build
elif ! docker compose pull api worker; then
  docker image inspect "$IMAGE:$TAG" >/dev/null 2>&1 || {
    echo "Could not pull $IMAGE:$TAG. Log in first (docker login ghcr.io) or use --build." >&2; exit 1; }
  echo "Using the local image $IMAGE:$TAG."
fi
docker compose up -d

echo -n "Waiting for the app"
for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
    echo; echo "AI Video Studio Pro is running at http://localhost:$PORT"
    break
  fi
  echo -n .; sleep 3
done
curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null || { echo; echo "The app did not start. See: docker compose logs api" >&2; exit 1; }

if [ "$UPDATER" = 1 ] && command -v systemctl >/dev/null && [ "$(id -u)" = 0 ]; then
  cat > /etc/systemd/system/avs-updater.service <<EOF
[Unit]
Description=AI Video Studio Pro updater
After=docker.service
[Service]
Type=oneshot
Environment=AVS_ROOT=$ROOT
ExecStart=$ROOT/scripts/updater.sh watch
EOF
  cat > /etc/systemd/system/avs-updater.timer <<EOF
[Unit]
Description=Check for update requests from the AI Video Studio Pro dashboard
[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload && systemctl enable --now avs-updater.timer
  echo "Installed the update timer (avs-updater.timer)."
elif [ "$UPDATER" = 1 ]; then
  echo "To apply updates requested from the dashboard, add this cron job:"
  echo "  * * * * * AVS_ROOT=$ROOT $ROOT/scripts/updater.sh watch >> $ROOT/data/updater.log 2>&1"
fi
echo "Remove AVS_BOOTSTRAP_ADMIN_PASSWORD from .env once you have logged in."
