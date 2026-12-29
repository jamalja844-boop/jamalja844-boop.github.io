#!/usr/bin/env bash
# Installeert CLEAN CRM PRO op een eigen server (Ubuntu 22.04/24.04 of Debian 12/13).
# Opnieuw uitvoeren mag altijd: bestaande gegevens, sleutels en andere websites blijven staan.
#   sudo bash install.sh --domein crm.voorbeeld.nl --email info@voorbeeld.nl
set -Eeuo pipefail
HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; BRON="$(dirname "$HIER")"
MAP=/opt/cleancrm; DOMEIN=""; EMAIL=""; PROXY=auto; POORT=""; HTTPS=ja
rood=$'\e[31m'; groen=$'\e[32m'; vet=$'\e[1m'; uit=$'\e[0m'; [ -t 1 ] || { rood=""; groen=""; vet=""; uit=""; }
stap() { printf '\n%s%s%s\n' "$vet" "$*" "$uit"; }; ok() { printf '  %s✓%s %s\n' "$groen" "$uit" "$*"; }; let_op() { printf '  ! %s\n' "$*"; }; fout() { printf '\n%sGestopt:%s %s\n' "$rood" "$uit" "$*" >&2; exit 1; }
trap 'fout "er ging iets mis op regel $LINENO. Er is niets verwijderd. Los de melding hierboven op en voer het script opnieuw uit."' ERR
gebruik() { cat <<T
Gebruik: sudo bash install.sh --domein crm.uwbedrijf.nl --email u@uwbedrijf.nl [opties]
  --map PAD        installatiemap (standaard /opt/cleancrm)
  --proxy KEUZE    auto, nginx, caddy, caddy-bestaand of geen (standaard auto)
  --poort NUMMER   interne poort op 127.0.0.1 (standaard 3180 of de eerstvolgende vrije)
  --zonder-https   vraag geen certificaat aan (alleen als iets anders https regelt)
T
}
while [ $# -gt 0 ]; do case "$1" in
  --domein) DOMEIN="${2:-}"; shift 2 ;; --email) EMAIL="${2:-}"; shift 2 ;; --map) MAP="${2:-}"; shift 2 ;; --proxy) PROXY="${2:-}"; shift 2 ;; --poort) POORT="${2:-}"; shift 2 ;;
  --zonder-https) HTTPS=nee; shift ;; -h|--help) gebruik; exit 0 ;; *) gebruik; fout "onbekende optie: $1" ;; esac; done
[ "$(id -u)" = 0 ] || fout "voer dit script uit met sudo."
[ -f "$BRON/web/Dockerfile" ] || fout "de map web/ met de programmacode staat niet naast de map deploy/."
. /etc/os-release; case "${ID:-}" in ubuntu|debian) ;; *) fout "dit script ondersteunt Ubuntu en Debian. Deze server draait ${PRETTY_NAME:-iets anders}." ;; esac

ENVB="$MAP/.env"; lees() { [ -f "$ENVB" ] && sed -n "s/^$1=//p" "$ENVB" | tail -1 || true; }
if [ -z "$DOMEIN" ]; then DOMEIN="$(lees CRM_DOMEIN)"; fi; if [ -z "$EMAIL" ]; then EMAIL="$(lees CRM_EMAIL)"; fi
if [ -z "$DOMEIN" ] && [ -t 0 ]; then read -rp "Webadres voor het CRM (bijvoorbeeld crm.uwbedrijf.nl): " DOMEIN; fi
if [ -z "$EMAIL" ] && [ -t 0 ]; then read -rp "E-mailadres voor het beveiligingscertificaat: " EMAIL; fi
DOMEIN="${DOMEIN,,}"; [[ "$DOMEIN" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || fout "geef een geldig webadres op met --domein, zonder https:// ervoor."
[[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || fout "geef een geldig e-mailadres op met --email."
[[ "$MAP" =~ ^/[A-Za-z0-9._/-]+$ ]] || fout "gebruik voor --map een volledig pad zonder spaties."

stap "1. De server controleren"
GEH=$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo); mkdir -p "$MAP"; VRIJ=$(df -Pm "$MAP" | awk 'NR==2{print $4}'); KERNEN=$(nproc)
[ "$VRIJ" -ge 12000 ] || fout "er is $VRIJ MB vrij op de schijf. Er is minimaal 12 GB nodig."
[ "$GEH" -ge 3500 ] && ok "$KERNEN processorkernen, $GEH MB geheugen, $((VRIJ/1024)) GB vrij" || let_op "$GEH MB geheugen. Aanbevolen is 4 GB of meer; het maken van video's en de installatie kunnen trager gaan."

bezet() { ss -ltnH "sport = :$1" 2>/dev/null | grep -q .; }; heb() { command -v "$1" >/dev/null 2>&1; }
# Zoekt een Caddy-webserver die er al is, los of in Docker (zoals bij de andere Clean-apps). Vult CADDYF (instellingenbestand) en CADDYC (container).
zoek_caddy() { CADDYF=""; CADDYC=""; local c; if heb docker && docker info >/dev/null 2>&1; then for c in $(docker ps --filter publish=443 --format '{{.Names}}'); do [ "$c" = cleancrm-https-1 ] && continue; if docker exec "$c" caddy version >/dev/null 2>&1; then CADDYF="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/etc/caddy/Caddyfile"}}{{.Source}}{{end}}{{end}}' "$c")"; [ -z "$CADDYF" ] && { CADDYF="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/etc/caddy"}}{{.Source}}{{end}}{{end}}' "$c")"; [ -n "$CADDYF" ] && CADDYF="$CADDYF/Caddyfile"; }; [ -n "$CADDYF" ] && [ -f "$CADDYF" ] && { CADDYC="$c"; return 0; }; fi; done; fi; if heb caddy && pgrep -x caddy >/dev/null && [ -f /etc/caddy/Caddyfile ]; then CADDYF=/etc/caddy/Caddyfile; return 0; fi; return 1; }
# Welke webserver? Een eerdere keuze blijft gelden. Draait er al een webserver, dan blijft die de baas.
if [ "$PROXY" = auto ]; then PROXY="$(lees CRM_PROXY)"; PROXY="${PROXY:-auto}"; fi
if [ "$PROXY" = auto ]; then if ! bezet 80 && ! bezet 443; then PROXY=caddy; elif heb nginx && [ -d /etc/nginx/sites-enabled ] && pgrep -x nginx >/dev/null; then PROXY=nginx; elif zoek_caddy; then PROXY=caddy-bestaand; else PROXY=geen; fi; fi
case "$PROXY" in nginx) heb nginx || fout "nginx is niet geïnstalleerd."
    if grep -RlsE "^[^#]*server_name[^;]*[[:space:]]${DOMEIN//./\\.}([[:space:]]|;)" /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null | grep -v '/cleancrm.conf$' | grep -q .; then fout "nginx gebruikt $DOMEIN al voor een andere website. Kies een ander adres."; fi
    nginx -t >/dev/null 2>&1 || { nginx -t || true; fout "de huidige instelling van nginx bevat al een fout. Los die eerst op; er is niets gewijzigd."; }; ok "Bestaande webserver gevonden: nginx. Uw andere websites blijven ongewijzigd" ;;
  caddy-bestaand) zoek_caddy || fout "er is geen draaiende Caddy-webserver met een instellingenbestand gevonden."; if sed '/# CLEAN CRM PRO begin/,/# CLEAN CRM PRO einde/d' "$CADDYF" | grep -qE "^[^#]*(^|[[:space:],/])${DOMEIN//./\\.}([[:space:],:]|\{|$)"; then fout "Caddy gebruikt $DOMEIN al voor iets anders. Kies een ander adres."; fi; ok "Bestaande webserver gevonden: Caddy${CADDYC:+ (container $CADDYC)}. Uw andere apps blijven ongewijzigd" ;;
  caddy) ok "Geen andere webserver gevonden; het CRM regelt https zelf" ;; geen) let_op "Er draait een andere webserver op poort 80 of 443" ;; *) fout "kies voor --proxy: auto, nginx, caddy, caddy-bestaand of geen." ;; esac

stap "2. Benodigde programma's"
MIS=(); for p in curl openssl tar; do heb $p || MIS+=("$p"); done; if [ ${#MIS[@]} -gt 0 ]; then apt-get update -qq; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${MIS[@]}" ca-certificates >/dev/null; fi
if ! heb docker; then let_op "Docker wordt geïnstalleerd via de officiële bron van Docker"; curl -fsSL https://get.docker.com -o /tmp/get-docker.$$; sh /tmp/get-docker.$$ >/dev/null; rm -f /tmp/get-docker.$$; fi
docker info >/dev/null 2>&1 || systemctl enable --now docker >/dev/null 2>&1 || true; docker info >/dev/null 2>&1 || fout "Docker is aanwezig maar draait niet. Start het met: systemctl start docker"
docker compose version >/dev/null 2>&1 || fout "de aanvulling 'docker compose' ontbreekt. Installeer docker-compose-plugin."; ok "Docker $(docker version --format '{{.Server.Version}}')"

stap "3. Installatiemap en sleutels"
install -d -m 755 "$MAP" "$MAP/deploy"; install -d -m 750 -o 10001 -g 10001 "$MAP/data" "$MAP/backups"
NIEUW=ja; if [ -f "$ENVB" ]; then NIEUW=nee; cp -a "$ENVB" "$ENVB.vorige"; fi
if [ -z "$POORT" ]; then POORT="$(lees CRM_POORT)"; fi; if [ -z "$POORT" ]; then POORT=3180; while bezet "$POORT"; do POORT=$((POORT+1)); done; fi
[[ "$POORT" =~ ^[0-9]{4,5}$ ]] || fout "gebruik voor --poort een getal tussen 1024 en 65535."
houd() { local v; v="$(lees "$1")"; [ -n "$v" ] && printf %s "$v" || printf %s "$2"; }
if [ "$NIEUW" = ja ] && docker volume inspect cleancrm_db >/dev/null 2>&1; then fout "er bestaat al een CRM-database op deze server, maar $ENVB met de sleutels ontbreekt. Zet eerst dat bestand terug."; fi
SCHEMA=https; if [ "$HTTPS" = nee ] && [ "${DOMEIN##*.}" = test ]; then SCHEMA=http; fi
umask 077; { echo "# CLEAN CRM PRO. Bewaar een kopie van dit bestand op een veilige plek buiten deze server."; echo "# Zonder APP_ENCRYPTION_KEY zijn documenten, wachtwoorden en back-ups niet meer te lezen."
  echo "CRM_DOMEIN=$DOMEIN"; echo "CRM_EMAIL=$EMAIL"; echo "CRM_MAP=$MAP"; echo "CRM_PROXY=$PROXY"; if [ -n "$(lees CRM_NETWERK)" ]; then echo "CRM_NETWERK=$(lees CRM_NETWERK)"; fi; echo "CRM_POORT=$POORT"; echo "APP_URL=$SCHEMA://$DOMEIN"; echo "APP_ENV=$(houd APP_ENV production)"
  echo "APP_ENCRYPTION_KEY=$(houd APP_ENCRYPTION_KEY "$(openssl rand -hex 32)")"; echo "DB_WACHTWOORD=$(houd DB_WACHTWOORD "$(openssl rand -hex 24)")"; echo "REDIS_WACHTWOORD=$(houd REDIS_WACHTWOORD "$(openssl rand -hex 24)")"; echo "SETUP_TOKEN=$(houd SETUP_TOKEN "$(openssl rand -hex 8)")"
  echo "CRM_IMAGE=$(houd CRM_IMAGE huidig)"; echo "COMPOSE_PROJECT_NAME=cleancrm"; } > "$ENVB.nieuw"; mv "$ENVB.nieuw" "$ENVB"; chmod 600 "$ENVB"; umask 022
[ "$NIEUW" = ja ] && ok "Nieuwe sleutels gemaakt in $ENVB" || ok "Bestaande sleutels en gegevens behouden"
install -m 644 "$HIER/docker-compose.yml" "$HIER/Caddyfile" "$MAP/deploy/"; ln -sfn "$ENVB" "$MAP/deploy/.env"; install -m 755 "$HIER/cleancrm" /usr/local/bin/cleancrm; printf 'CRM_MAP=%q\nCRM_BRON=%q\n' "$MAP" "$BRON" > /etc/cleancrm.conf

stap "4. Het programma bouwen (dit duurt een paar minuten)"
cleancrm bouw "$(lees CRM_IMAGE)" || { trap - ERR; exit 1; }

stap "5. Starten"
if [ "$PROXY" = caddy ]; then echo "COMPOSE_PROFILES=https" >> "$ENVB"; fi
cleancrm start || { trap - ERR; exit 1; }; ok "Database, webserver en achtergrondserver draaien"

stap "6. Webadres $DOMEIN"
if [ "$PROXY" = nginx ]; then
  F=/etc/nginx/sites-available/cleancrm.conf
  if [ -e /etc/nginx/sites-enabled/cleancrm.conf ] && grep -q "server_name $DOMEIN;" "$F" && grep -q "127.0.0.1:$POORT;" "$F"; then ok "De bestaande instelling van nginx blijft staan"; else
    tar -czf "$MAP/nginx-voor-installatie-$(date +%Y%m%d-%H%M%S).tar.gz" -C /etc nginx; ok "Reservekopie van de nginx-instellingen gemaakt in $MAP"
    sed -e "s/@DOMEIN@/$DOMEIN/g" -e "s/@POORT@/$POORT/g" "$HIER/nginx.conf.sjabloon" > "$F"; [ -e /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' "$F"; ln -sfn "$F" /etc/nginx/sites-enabled/cleancrm.conf
    if ! nginx -t >/tmp/nginx-test.$$ 2>&1; then rm -f /etc/nginx/sites-enabled/cleancrm.conf "$F"; cat /tmp/nginx-test.$$; rm -f /tmp/nginx-test.$$; fout "nginx accepteert de instelling niet. Uw andere websites zijn niet gewijzigd."; fi; rm -f /tmp/nginx-test.$$; nginx -s reload; ok "Nginx stuurt $DOMEIN door naar het CRM"; fi
  if [ "$HTTPS" = ja ] && ! grep -q 'listen .*443' "$F"; then heb certbot || { apt-get update -qq; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq certbot python3-certbot-nginx >/dev/null; }
    if certbot --nginx -d "$DOMEIN" -m "$EMAIL" --agree-tos --redirect -n; then ok "Certificaat aangevraagd; verlengen gaat vanzelf"; else let_op "Het certificaat is niet gelukt. Controleer of $DOMEIN naar deze server verwijst en voer dit script opnieuw uit."; fi; fi
elif [ "$PROXY" = caddy-bestaand ]; then
  if [ -n "$CADDYC" ]; then NET="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$CADDYC" | awk '{print $1}')"; [ -n "$NET" ] && [ "$NET" != host ] && DOEL=cleancrm-web:3100 || { NET=""; DOEL="127.0.0.1:$POORT"; }; else NET=""; DOEL="127.0.0.1:$POORT"; fi
  if [ -n "$NET" ]; then sed -i '/^CRM_NETWERK=/d' "$ENVB"; echo "CRM_NETWERK=$NET" >> "$ENVB"; cleancrm netwerk; fi
  caddy_doe() { if [ -n "$CADDYC" ]; then docker exec "$CADDYC" caddy "$1" --config /etc/caddy/Caddyfile --adapter caddyfile; else caddy "$1" --config "$CADDYF" --adapter caddyfile; fi; }
  KOPIE="$MAP/Caddyfile-voor-installatie-$(date +%Y%m%d-%H%M%S)"; cp -a "$CADDYF" "$KOPIE"; ok "Reservekopie van de Caddy-instellingen gemaakt: $KOPIE"
  # De inhoud wordt in hetzelfde bestand geschreven; een nieuw bestand zou de container niet zien.
  { sed '/# CLEAN CRM PRO begin/,/# CLEAN CRM PRO einde/d' "$KOPIE"; printf '# CLEAN CRM PRO begin (gemaakt door install.sh)\n%s {\n\tencode zstd gzip\n\trequest_body {\n\t\tmax_size 60MB\n\t}\n\treverse_proxy %s {\n\t\theader_up X-Real-IP {remote_host}\n\t\tflush_interval -1\n\t}\n}\n# CLEAN CRM PRO einde\n' "$DOMEIN" "$DOEL"; } > "$KOPIE.nieuw"; cat "$KOPIE.nieuw" > "$CADDYF"; rm -f "$KOPIE.nieuw"
  if caddy_doe validate >/tmp/caddy-test.$$ 2>&1 && caddy_doe reload >>/tmp/caddy-test.$$ 2>&1; then rm -f /tmp/caddy-test.$$; ok "Caddy stuurt $DOMEIN door naar het CRM en regelt https"; else cat "$KOPIE" > "$CADDYF"; caddy_doe reload >/dev/null 2>&1 || true; tail -3 /tmp/caddy-test.$$; rm -f /tmp/caddy-test.$$; fout "Caddy accepteert de instelling niet. De oude instellingen zijn teruggezet; uw andere apps draaien door."; fi
elif [ "$PROXY" = caddy ]; then ok "Caddy regelt https vanzelf zodra $DOMEIN naar deze server verwijst"
else let_op "Er draait al een webserver. Stuur $DOMEIN door naar http://127.0.0.1:$POORT en geef de kop X-Real-IP mee."; let_op "Een voorbeeld staat in $HIER/nginx.conf.sjabloon"; fi

stap "Klaar"
echo "  Webadres:         $SCHEMA://$DOMEIN"
if curl -fsS "http://127.0.0.1:$POORT/api/v1/auth/state" 2>/dev/null | grep -q '"setupRequired":true'; then echo "  Installatiecode:  $(lees SETUP_TOKEN)"; echo "  Open het webadres en maak met deze code het eerste beheerdersaccount."; fi
echo "  Beheer:           typ 'cleancrm' voor alle opdrachten (status, back-up, herstel, bijwerken)"
echo "  Belangrijk:       bewaar een kopie van $ENVB buiten deze server."
