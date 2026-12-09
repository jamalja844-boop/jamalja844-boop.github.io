# CLAUDE.md

Guidance for AI coding agents working in this repository.

## What this is

AI Video Studio Pro: FastAPI backend + durable job worker + MCP server/client, React frontend. It turns a topic into an MP4 (script, storyboard, images, clips, voice, music, subtitles) using pluggable AI providers. Product copy and UI text are Dutch; code, comments and commit messages are English.

## Commands

```bash
# backend (needs PostgreSQL; tests use AVS_DATABASE_URL, default postgresql+psycopg://avs:avs@localhost:5432/avs_test)
cd backend && pip install -e ".[dev]"
ruff check . && pytest -q
uvicorn app.main:app --reload     # API on :8000, MCP at /mcp, docs at /api/docs
python -m app.worker              # job worker
alembic revision -m "..."         # new migration (write it by hand; keep downgrade working)

# frontend
cd frontend && npm ci && npm test && npm run build   # build = tsc -b + vite build

# repo
python scripts/version.py [bump patch|minor|major | check vX.Y.Z]
shellcheck -S warning scripts/*.sh
docker compose config --quiet
```

## Layout

- `backend/app/api/` REST routers. `deps.py` has auth (JWT or `avs_` API tokens) and role guards.
- `backend/app/providers/` one module per provider kind; all subclass `BaseProvider` in `base.py` and register in `registry.py`. External plugins load from `backend/plugins/*.py`.
- `backend/app/pipeline/` `planner.py` (storyboard), `producer.py` (job handlers), `assembler.py` (FFmpeg), `costs.py` (estimates and budget guard), `media.py` (ffmpeg/ffprobe helpers).
- `backend/app/worker.py` Postgres queue (`FOR UPDATE SKIP LOCKED`, heartbeat, stale requeue, retries with backoff, per-scene checkpoints).
- `backend/app/mcp/` MCP server (`server.py`, mounted at `/mcp` via the ASGI router in `main.py`; stdio entry `stdio.py`) and client (`client.py`).
- `backend/workflows/` ComfyUI API-format workflows with `{{key|default}}` placeholders.
- `frontend/src/pages/` one file per screen; shared UI in `components/ui.tsx`; API client in `lib/api.ts`.
- `scripts/` install, updater (update/rollback with health check and DB restore), backup, version.

## Rules

- Never put secrets in code, tests, workflows or docs. Runtime secrets live in the encrypted `secrets` table (referenced as `secret:<name>`) or in `.env`; deployment secrets in GitHub Secrets.
- No fake functionality. If something cannot work without a model or key, say so in the UI and fall back to a real local method (FFmpeg, eSpeak) that is labelled as non-AI.
- Paid work must go through `costs.check_budget` / the job's `awaiting_approval` state. Do not add a code path that spends money without an approved budget.
- Check provider APIs and ComfyUI node names against current official docs before changing them; record what was verified in PROJECT_STATUS.md.
- Every schema change needs an Alembic migration with a working downgrade.
- Keep `backend/app/version.py`, `backend/pyproject.toml` and `frontend/package.json` versions in sync (use `scripts/version.py`).
- Update PROJECT_STATUS.md when you verify or change something significant, and be explicit about what was tested against real services versus mocks.
