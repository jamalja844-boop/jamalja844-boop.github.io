#!/bin/bash
# Installeert het hulpprogramma voor Windows-programma's op Ubuntu of Debian, met Wine. Opnieuw uitvoeren werkt het bij.
# Gebruik: sudo bash installeren-linux.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Start dit met sudo."; exit 1; }
command -v apt-get >/dev/null || { echo "Alleen geschikt voor Ubuntu en Debian."; exit 1; }
[ "$(uname -m)" = x86_64 ] || { echo "Wine heeft een 64-bits Intel/AMD-processor nodig."; exit 1; }
hier=$(cd "$(dirname "$0")" && pwd)

dpkg --add-architecture i386
apt-get update
apt-get install -y --no-install-recommends wine wine64 wine32:i386 xvfb x11vnc openbox python3-venv fonts-liberation
id cleanwin >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/cleanwin --shell /usr/sbin/nologin cleanwin
chmod 700 /var/lib/cleanwin

install -d /opt/cleanwin
install -m 644 "$hier/agent.py" "$hier/requirements.txt" /opt/cleanwin/
python3 -c 'import sys; sys.exit("Python 3.11 of nieuwer is nodig") if sys.version_info < (3, 11) else None'
python3 -m venv /opt/cleanwin/venv
/opt/cleanwin/venv/bin/pip install -q -r /opt/cleanwin/requirements.txt

# Draait het dashboard hier in Docker, dan luisteren op het interne Docker-adres; dat is niet bereikbaar vanaf internet.
adres=127.0.0.1; dashboard=http://localhost:8770; na=network.target
docker_ip=$(ip -4 -o addr show docker0 2>/dev/null | awk '{split($4,a,"/"); print a[1]}' || true)
if [ -n "$docker_ip" ]; then adres=$docker_ip; dashboard=http://host.docker.internal:8770; na=docker.service; fi

cat > /etc/systemd/system/cleanwin.service <<UNIT
[Unit]
Description=Clean Business Pro - Windows-programma's
After=$na

[Service]
User=cleanwin
Environment=WINAPPS_DATA=/var/lib/cleanwin/winapps
ExecStart=/opt/cleanwin/venv/bin/python /opt/cleanwin/agent.py --host $adres
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=full
PrivateDevices=yes

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable cleanwin
systemctl restart cleanwin

sleutel=/var/lib/cleanwin/winapps/token.txt
for _ in $(seq 60); do [ -s $sleutel ] && (exec 3<>/dev/tcp/$adres/8770) 2>/dev/null && break; sleep 1; done
(exec 3<>/dev/tcp/$adres/8770) 2>/dev/null || { echo "Het hulpprogramma start niet. Bekijk: journalctl -u cleanwin -n 50"; exit 1; }
echo
echo "Klaar. Vul dit in op het dashboard bij Windows-programma's:"
echo "  Adres:   $dashboard"
echo "  Sleutel: $(cat $sleutel)"
echo "Deel de sleutel met niemand."
[ $adres = 127.0.0.1 ] || echo "Gebruikt u ufw? Sta dan toe: ufw allow from 172.16.0.0/12 to $adres port 8770 proto tcp"
