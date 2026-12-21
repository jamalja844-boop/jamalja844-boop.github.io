#!/usr/bin/env bash
# CLEAN RITTENREGISTRATIE PRO - installatie op Ubuntu/Debian (eigen server of VPS).
# Gebruik:  sudo bash scripts/install-linux.sh
# Installeert alleen gratis open-source pakketten (Python, PostgreSQL, Tesseract OCR) en een systemd-dienst.
# Bestaande backend/.env en backend/data blijven behouden.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND="$ROOT/backend"
DB="clean_ritten"
PORT=8130
SERVICE="clean_ritten"
RUN_USER="${CLEAN_USER:-${SUDO_USER:-$(id -un)}}"

[ "$(id -u)" = 0 ] || { echo "Start met sudo."; exit 1; }
echo "==> Pakketten installeren"
apt-get update -q
DEBIAN_FRONTEND=noninteractive apt-get install -y -q python3 python3-venv python3-pip postgresql postgresql-client tesseract-ocr tesseract-ocr-nld tesseract-ocr-eng

echo "==> Database $DB"
if [ -f "$BACKEND/.env" ]; then
  echo "backend/.env bestaat al: database-instellingen blijven ongewijzigd."
else
  PW="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='$DB') THEN ALTER ROLE $DB WITH LOGIN PASSWORD '$PW';
  ELSE CREATE ROLE $DB WITH LOGIN PASSWORD '$PW'; END IF;
END\$\$;
SQL
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 || \
    sudo -u postgres createdb -O "$DB" -E UTF8 -T template0 "$DB"
  sed -e "s/WACHTWOORD@/$PW@/" -e "s#http://localhost:$PORT#${PUBLIC_URL:-http://$(hostname -f):$PORT}#" "$BACKEND/.env.example" > "$BACKEND/.env"
  chown "$RUN_USER" "$BACKEND/.env"; chmod 600 "$BACKEND/.env"
fi

echo "==> Python-omgeving"
sudo -u "$RUN_USER" bash -c "cd '$BACKEND' && { [ -d .venv ] || python3 -m venv .venv; } && .venv/bin/pip install -q --upgrade pip && .venv/bin/pip install -q -r requirements.txt && .venv/bin/python -m app.manage init-db"

echo "==> systemd-dienst $SERVICE"
cat > "/etc/systemd/system/$SERVICE.service" <<UNIT
[Unit]
Description=CLEAN RITTENREGISTRATIE PRO
After=network.target postgresql.service

[Service]
User=$RUN_USER
WorkingDirectory=$BACKEND
ExecStart=$BACKEND/.venv/bin/python -m uvicorn app.main:app --host ${BIND:-127.0.0.1} --port $PORT --proxy-headers
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
if [ -d /run/systemd/system ]; then
  systemctl daemon-reload
  systemctl enable --now "$SERVICE"
  sleep 3
  curl -fsS "http://127.0.0.1:$PORT/api/health" && echo
else
  echo "Geen systemd actief (bv. WSL/container). Handmatig starten:"
  echo "  cd $BACKEND && .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port $PORT"
fi
echo "Klaar. De dienst luistert op 127.0.0.1:$PORT. Zet er een HTTPS-proxy voor (zie docs/INSTALLATIE.md, Caddy)."
[ -f "$BACKEND/data/EERSTE_WACHTWOORD.txt" ] && echo "Eerste aanmelding: zie $BACKEND/data/EERSTE_WACHTWOORD.txt (daarna verwijderen)."
