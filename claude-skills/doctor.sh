#!/usr/bin/env bash
# doctor.sh — systeemcontrole (alleen lezen). Roept de skill system-check aan.
# Gebruik: doctor.sh [--short] [--json rapport.json]
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec bash "$HERE/skills/system-check/scripts/check.sh" "$@"
