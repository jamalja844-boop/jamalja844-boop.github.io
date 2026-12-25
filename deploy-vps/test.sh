#!/bin/bash
# Controleert de volledige serverinstallatie op een wegwerpmachine. NIET op uw echte server uitvoeren.
set -euo pipefail
[ "${CI:-}" = true ] || { echo "Alleen voor de testmachine."; exit 1; }
cd "$(dirname "$0")"
export CADDY_OPTIE=local_certs
sudo CADDY_OPTIE=local_certs DOMAIN=clean.test ADMIN_EMAIL=eigenaar@clean.test bash install.sh | sed 's/^Wachtwoord: .*/Wachtwoord: ***/'
sudo chmod 644 .env
ca=$(mktemp); for _ in $(seq 20); do docker compose exec -T caddy cat /data/caddy/pki/authorities/local/root.crt > "$ca" 2>/tmp/ca.fout && break; sleep 2; done
[ -s "$ca" ] || { cat /tmp/ca.fout; docker compose exec -T caddy sh -c 'printenv CADDY_OPTIE; find /data -type f | head'; docker compose logs caddy | tail -30; exit 1; }
c() { local h="$1"; shift; curl -sS --fail --retry 5 --retry-all-errors --cacert "$ca" --resolve "$h.clean.test:443:127.0.0.1" "$@"; }
pw() { docker compose exec -T "$1" cat "$2" | sed -n 's/^Wachtwoord: //p'; }
for h in office uren ritten mail; do c $h "https://$h.clean.test/api/health"; echo " <- $h"; c $h "https://$h.clean.test/" | grep -qi "<html"; done
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: uren.clean.test' http://127.0.0.1/)" = 308 ] && echo "http gaat naar https"
tok=$(c office https://office.clean.test/api/auth/login --data-urlencode username=eigenaar@clean.test --data-urlencode "password=$(pw office data/EERSTE_WACHTWOORD.txt)" | python3 -c "import json,sys;print(json.load(sys.stdin)['access_token'])")
[ -n "$tok" ] && echo "office: inloggen gelukt"
i=0; hs=(uren ritten mail)
for a in tijd ritten smtp; do
  h=${hs[$i]}; i=$((i+1)); p="$(pw $a /data/EERSTE_WACHTWOORD.txt)"
  t=$(c $h "https://$h.clean.test/api/auth/login" -H 'Content-Type: application/json' -d "$(python3 -c "import json,sys;print(json.dumps({'email':'eigenaar@clean.test','password':sys.argv[1]}))" "$p")" | python3 -c "import json,sys;print(json.load(sys.stdin)['token'])")
  [ -n "$t" ] && echo "$h: inloggen gelukt"
  # de mobiele app heeft een andere herkomst dan de server
  curl -s -i --cacert "$ca" --resolve "$h.clean.test:443:127.0.0.1" -X OPTIONS "https://$h.clean.test/api/auth/me" -H 'Origin: capacitor://localhost' -H 'Access-Control-Request-Method: GET' -H 'Access-Control-Request-Headers: authorization' | grep -qi '^access-control-allow-origin: capacitor://localhost' && echo "$h: iPhone-app toegestaan"
done
# apps mogen niet bij elkaars database
. ./.env
if docker compose exec -T -e PGPASSWORD="$TIJD_DB_PASSWORD" db psql -h 127.0.0.1 -U clean_tijd -d cleanoffice -c 'select 1' >/dev/null 2>&1; then echo "FOUT: databases niet gescheiden"; exit 1; fi
echo "databases zijn gescheiden"
if curl -s -m 3 http://127.0.0.1:5432 >/dev/null 2>&1 || nc -z 127.0.0.1 5432; then echo "FOUT: database van buitenaf bereikbaar"; exit 1; fi
sudo CADDY_OPTIE=local_certs bash install.sh | tail -1 >/dev/null   # bijwerken: maakt eerst een back-up
[ "$(pw office data/EERSTE_WACHTWOORD.txt | wc -c)" -gt 5 ] && echo "bijwerken met behoud van gegevens"
b=/var/backups/clean/$(sudo ls /var/backups/clean | head -1); sudo ls -la "$b"
sudo cat "$b/clean_tijd.dump" | docker compose exec -T db sh -c 'createdb -U postgres hersteltest && pg_restore -U postgres --no-owner -d hersteltest && psql -U postgres -d hersteltest -tc "select count(*) from users"'
echo "back-up is terug te zetten"
