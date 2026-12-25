#!/bin/bash
# Installeert of werkt alle Clean-apps bij op een Linux-server (Ubuntu of Debian). Gebruik: sudo bash deploy-vps/install.sh
# Bestaande wachtwoorden en gegevens blijven behouden.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Start dit met: sudo bash deploy-vps/install.sh"; exit 1; }
if ! command -v docker >/dev/null; then
  echo "Docker installeren..."
  apt-get update -q && apt-get install -y -q docker.io docker-compose-v2 cron || { echo "Installeer eerst Docker met Compose."; exit 1; }
fi
if [ ! -f .env ]; then
  DOMAIN="${DOMAIN:-}"; ADMIN_EMAIL="${ADMIN_EMAIL:-}"
  [ -n "$DOMAIN" ] || read -rp "Uw domein (bijv. cleanschoonmaakbedrijf.nl): " DOMAIN
  [ -n "$ADMIN_EMAIL" ] || read -rp "E-mailadres van de beheerder: " ADMIN_EMAIL
  [[ "$DOMAIN" =~ ^[a-z0-9.-]+$ && "$ADMIN_EMAIL" == *@*.* ]] || { echo "Ongeldig domein of e-mailadres."; exit 1; }
  umask 077
  { echo "DOMAIN=$DOMAIN"; echo "ADMIN_EMAIL=$ADMIN_EMAIL"; echo "DRY_RUN=true"
    for v in DB_ROOT OFFICE_DB TIJD_DB RITTEN_DB SMTP_DB; do echo "${v}_PASSWORD=$(openssl rand -hex 24)"; done; } > .env
else
  ./backup.sh   # eerst een back-up, dan pas bijwerken
fi
docker compose up -d --build --wait --wait-timeout 300
echo "0 3 * * * root $PWD/backup.sh >> /var/log/clean-backup.log 2>&1" > /etc/cron.d/clean-backup
. ./.env
echo; echo "Klaar. De adressen:"
for n in office uren ritten mail; do echo "  https://$n.$DOMAIN"; done
echo "Het eerste wachtwoord per app (wijzig dit meteen na het inloggen):"
docker compose exec -T office cat data/EERSTE_WACHTWOORD.txt 2>/dev/null || true
for a in tijd ritten smtp; do docker compose exec -T $a cat /data/EERSTE_WACHTWOORD.txt 2>/dev/null || true; done
