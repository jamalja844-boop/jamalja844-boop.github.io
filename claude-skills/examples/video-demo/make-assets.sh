#!/usr/bin/env bash
# Genereert rechtenvrij testmateriaal (foto's, muziek, voice-over) in assets/.
# Vervang deze bestanden door je eigen foto's, voice-over en (rechtenvrije) muziek.
set -euo pipefail
cd "$(dirname "$0")"
python3 ../../skills/ffmpeg-studio/scripts/make_fixtures.py assets --langs nl
