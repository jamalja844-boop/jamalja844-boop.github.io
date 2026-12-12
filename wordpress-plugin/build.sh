#!/usr/bin/env bash
# Copies the latest stream.html/app.html into the plugin and builds loopwave.zip in the site root.
set -euo pipefail
cd "$(dirname "$0")/.."
cp stream.html wordpress-plugin/loopwave/templates/landing.html
# The plugin fills in its own Client ID from the WordPress settings, so ship it empty.
sed -E 's/const GOOGLE_CLIENT_ID="[^"]*";/const GOOGLE_CLIENT_ID="";/' app.html > wordpress-plugin/loopwave/templates/dashboard.html
rm -f loopwave.zip
(cd wordpress-plugin && zip -qr ../loopwave.zip loopwave -x '*.DS_Store')
echo "Built loopwave.zip"
