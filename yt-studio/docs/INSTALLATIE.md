# Installatie

## Optie A — Docker Compose (aanbevolen)

Vereist: Docker 24+ met Compose v2.

```bash
cd yt-studio
cp .env.example .env
docker compose run --rm --no-deps api python -m app.cli gen-key
```

Zet de twee gegenereerde regels (`JWT_SECRET`, `ENCRYPTION_KEY`) in `.env`, vul `ADMIN_EMAIL`,
`ADMIN_PASSWORD` (≥ 10 tekens, hoofdletter en cijfer) en `POSTGRES_PASSWORD` in, en start:

```bash
docker compose up -d --build
docker compose ps            # api/postgres/redis 'healthy', worker en web 'Up'
```

Dashboard: http://localhost:3000 (poort wijzigen met `WEB_PORT=8080 docker compose up -d`).

Services: `postgres`, `redis`, `api` (FastAPI; draait bij start `alembic upgrade head`), `worker`
(RQ, voert de productieruns uit), `web` (Next.js, proxyt `/api` naar de API — alleen poort 3000 hoeft open).
Mediabestanden staan in het volume `media`, de database in `pgdata`.

### Productie
- Zet de studio achter HTTPS (bv. Caddy/Traefik/nginx) en zet `COOKIE_SECURE=true`.
- Zet `FRONTEND_URL` en `CORS_ORIGINS` op je eigen domein (meerdere origins kommagescheiden).
- Maak back-ups van de volumes `pgdata` en `media`. **Bewaar `ENCRYPTION_KEY`**: zonder deze sleutel zijn
  opgeslagen API-sleutels en OAuth-tokens onbruikbaar.

## Optie B — Lokaal ontwikkelen

Vereist: Python 3.12+, Node 22, PostgreSQL 16, Redis 7, `ffmpeg`, `espeak-ng`, `fonts-noto-core`.

```bash
# Backend
cd yt-studio/backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
python -m app.cli gen-key > .env
cat >> .env <<'ENV'
DATABASE_URL=postgresql+psycopg://studio:studio@localhost:5432/studio
REDIS_URL=redis://localhost:6379/0
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=Kies-Een-Sterk-Wachtwoord-1
RUN_JOBS_INLINE=true
ENV
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# Frontend (tweede terminal)
cd yt-studio/frontend
npm ci
npm run dev        # http://localhost:3000
```

`RUN_JOBS_INLINE=true` voert runs in een thread uit (geen worker nodig). Met `false` start je zelf een worker:
`rq worker studio --url redis://localhost:6379/0`.

### Tests
```bash
cd yt-studio/backend
createdb studio_test          # eenmalig; tests gebruiken postgresql://studio:studio@localhost/studio_test
pytest -q                     # 39 tests: security, providers (gemockt), media, volledige pipeline, MCP
ruff check app tests
cd ../frontend && npm run lint && npm run build
```

## API-sleutels en integraties
Via **AI-modellen & integraties** in het dashboard (versleuteld in de database) of in `.env` (heeft voorrang).
Controleer wat echt werkt: `python -m app.cli check-integrations --live`. Zie [INTEGRATIES.md](INTEGRATIES.md).

## YouTube koppelen (uploaden en analytics)
1. Google Cloud Console → nieuw project → schakel **YouTube Data API v3** en **YouTube Analytics API** in.
2. *OAuth consent screen* → External → voeg je eigen Google-account toe als testgebruiker.
3. *Credentials* → OAuth client ID → **Web application** → Authorized redirect URI:
   `http://localhost:3000/api/youtube/oauth/callback` (of je eigen domein).
4. Zet `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` en `GOOGLE_REDIRECT_URI` (gelijk aan stap 3).
5. Optioneel een **API-sleutel** als `YOUTUBE_API_KEY` voor niche- en concurrentieonderzoek.
6. Kanalen → **Koppel YouTube**. Tokens worden versleuteld opgeslagen.

Let op: niet-geverifieerde Google-apps uploaden volgens het YouTube-beleid standaard als *privé*;
voor openbare uploads is een audit van je Google-project nodig.

## MCP-server (Claude Desktop / Claude Code)
```json
{ "mcpServers": { "ai-youtube-studio": {
  "command": "/pad/naar/yt-studio/backend/.venv/bin/python",
  "args": ["-m", "app.mcp_server"],
  "cwd": "/pad/naar/yt-studio/backend",
  "env": { "STUDIO_MCP_USER": "jij@voorbeeld.nl" } } } }
```
Tools: `list_channels`, `list_projects`, `create_project`, `start_run`, `run_status`, `pending_approvals`,
`list_agents`. Goedkeuren kan bewust **niet** via MCP — alleen een mens in het dashboard.
