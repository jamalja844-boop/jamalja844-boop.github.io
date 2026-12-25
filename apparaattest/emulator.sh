#!/bin/bash
# Start een gesimuleerde Android-telefoon en voert apparaattest/android.js uit. Gebruik: emulator.sh <app> <apk>
set -euo pipefail
sudo chmod 666 /dev/kvm
sdk="$ANDROID_HOME"; image="system-images;android-35;google_apis;x86_64"
export PATH="$sdk/cmdline-tools/latest/bin:$sdk/emulator:$sdk/platform-tools:$PATH" ANDROID_AVD_HOME="$HOME/.android/avd"
(yes || true) | sdkmanager --install "$image" emulator platform-tools >/dev/null
mkdir -p "$ANDROID_AVD_HOME" telefoon
echo no | avdmanager create avd -n clean -k "$image" -d pixel_7 --force >/dev/null
emulator -avd clean -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 \
  -camera-back virtualscene -camera-front emulated > telefoon/emulator.log 2>&1 &
timeout 420 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
adb shell settings put global window_animation_scale 0
adb shell getprop ro.build.version.release
[ "$1" = tijd ] && { command -v ffmpeg >/dev/null || { sudo apt-get update -q; sudo apt-get install -y -q ffmpeg >/dev/null; }; pip install -q "qrcode[pil]"; }
npm install --no-save --no-audit --no-fund --prefix "$RUNNER_TEMP/pw" playwright@1.56 >/dev/null
NODE_PATH="$RUNNER_TEMP/pw/node_modules" timeout 600 node apparaattest/android.js "$1" "$2" telefoon
