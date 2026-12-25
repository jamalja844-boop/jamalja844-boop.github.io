#!/bin/bash
# Installeert en start een app op een gesimuleerde iPhone en iPad; faalt als de app binnen 15 seconden afsluit.
# Gebruik: ios-simulator.sh <App.app> <uitvoer zonder extensie>
set -euo pipefail
app="$1"; out="$2"
id=$(/usr/libexec/PlistBuddy -c "Print CFBundleIdentifier" "$app/Info.plist")
runtime=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; r=[x for x in json.load(sys.stdin)['runtimes'] if x['isAvailable'] and x['name'].startswith('iOS')]; print(r[-1]['identifier'])")
test_op() {
  local type dev pid
  type=$(xcrun simctl list devicetypes -j | python3 -c "import json,sys; t=[x for x in json.load(sys.stdin)['devicetypes'] if x['name'].startswith('$1')]; print(t[-1]['identifier'])")
  dev=$(xcrun simctl create "clean-$2" "$type" "$runtime")
  xcrun simctl bootstatus "$dev" -b >/dev/null
  xcrun simctl install "$dev" "$app"
  pid=$(xcrun simctl launch "$dev" "$id" | awk '{print $NF}')
  sleep 15
  xcrun simctl io "$dev" screenshot "$out-$2.png"
  ps -p "$pid" >/dev/null || { echo "FOUT: $id is afgesloten op $1"; exit 1; }
  echo "OK: $id draait op $1 ($runtime)"
  xcrun simctl delete "$dev" 2>/dev/null || { xcrun simctl shutdown "$dev"; xcrun simctl delete "$dev"; }
}
test_op "iPhone" iphone
test_op "iPad" ipad
