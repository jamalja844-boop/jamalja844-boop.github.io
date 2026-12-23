#!/bin/sh
# Verzamelt de programmabestanden voor de testinstaller: alleen bestanden die git kent of zou opnemen (dus geen .env, data of builds).
# Gebruik: installer/verzamel.sh <doelmap>
set -eu
cd "$(dirname "$0")/.."
mkdir -p "$1"
git ls-files -z -co --exclude-standard -- . ':!*.gitignore' ':!*.gitattributes' ':!*.dockerignore' ':!*Dockerfile' ':!mobile' ':!installer' ':!deploy' ':!Installeren.bat' ':!*CLEAN AI OFFICE PRO.bat' ':!scripts/installeren.ps1' ':!scripts/backup-maken.bat' \
  | tar --null -T - -cf - | tar -xf - -C "$1"
find "$1" \( -name '*.bat' -o -name '*.ps1' \) -exec sed -i 's/\r$//; s/$/\r/' {} +
