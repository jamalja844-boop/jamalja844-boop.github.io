#!/usr/bin/env bash
# Runs once when the Codespace / dev container is created.
set -euo pipefail
sudo apt-get update
sudo apt-get install -y --no-install-recommends ffmpeg espeak-ng fonts-dejavu-core jq shellcheck
pip install --user -e "backend[dev]"
(cd frontend && npm ci)
cat <<'EOF'

Ready. Start the app in two terminals:
  cd backend && uvicorn app.main:app --reload --host 0.0.0.0   # API + MCP on :8000
  cd backend && python -m app.worker                            # video worker
  cd frontend && npm run dev -- --host                          # web app on :5173
The first visit asks you to create the admin account.
Tests: cd backend && AVS_DATABASE_URL=postgresql+psycopg://avs:avs@db:5432/avs_test pytest -q
EOF
