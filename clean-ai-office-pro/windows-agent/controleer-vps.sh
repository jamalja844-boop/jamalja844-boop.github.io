#!/bin/bash
# Controleert of een Linux-VPS geschikt is voor Windows-programma's. Wijzigt niets.
. /etc/os-release 2>/dev/null
ram=$(awk '/MemTotal/{printf "%d",$2/1048576+0.5}' /proc/meminfo); disk=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
heeft() { command -v "$1" >/dev/null 2>&1 && echo "ja" || echo "nee"; }
echo "Systeem:      ${PRETTY_NAME:-onbekend} ($(uname -m))"
echo "Processor:    $(nproc) kernen"
echo "Geheugen:     $ram GB"
echo "Vrije opslag: $disk GB"
echo "Soort server: $(systemd-detect-virt 2>/dev/null || true)"
echo "Docker:       $(heeft docker)"
echo "Wine:         $(heeft wine)"
echo
echo "Oordeel:"
echo "- Dit is Linux. Windows-programma's draaien hier alleen via Wine; niet elk programma werkt daarmee."
[ "$(uname -m)" = x86_64 ] || echo "- NIET GESCHIKT: Wine heeft een 64-bits Intel/AMD-processor nodig."
[ "$ram" -ge 4 ] || echo "- Te weinig geheugen: neem minstens 4 GB, liever 8 GB."
[ "$disk" -ge 15 ] || echo "- Te weinig vrije opslag: houd minstens 15 GB vrij."
case "${ID:-}" in debian|ubuntu) echo "- installeren-linux.sh kan op deze versie worden gebruikt." ;; *) echo "- installeren-linux.sh is gemaakt voor Ubuntu en Debian, niet voor dit systeem." ;; esac
echo "- Voor boekhoud- en kantoorprogramma's is een VPS met Windows Server betrouwbaarder."
