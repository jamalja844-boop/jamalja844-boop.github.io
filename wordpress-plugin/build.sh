#!/usr/bin/env bash
# Copies the latest landing page into the plugin and builds loopwave.zip in the site root.
set -euo pipefail
cd "$(dirname "$0")/.."
cp stream.html wordpress-plugin/loopwave/templates/landing.html
rm -f wordpress-plugin/loopwave/templates/dashboard.html
rm -f loopwave.zip
(cd wordpress-plugin && zip -qr ../loopwave.zip loopwave -x '*.DS_Store')
echo "Built loopwave.zip"
