# Architectuur

```
Browser ──► web (Next.js, :3000) ──/api──► api (FastAPI, :8000) ──► PostgreSQL
                                              │  enqueue                ▲
                                              ▼                         │
                                            Redis ──► worker (RQ) ──────┘
                                                        │ orchestrator → 16 agents
                                                        ├─► providers (LLM / image / TTS / YouTube)
                                                        └─► FFmpeg → MEDIA_DIR
MCP-client ──► app.mcp_server (stdio) ──► dezelfde database/orchestrator
```

## Mappen
```
yt-studio/
├─ backend/app/
│  ├─ main.py              FastAPI-app, middleware (Origin/CSRF, security headers), bootstrap-admin
│  ├─ config.py            Settings uit .env
│  ├─ models.py            SQLAlchemy-modellen
│  ├─ security.py          Argon2id, JWT-cookie, Fernet, rollen, audit()
│  ├─ api/                 auth, channels (+OAuth/analytics), projects (+runs/artifacts), admin
│  ├─ orchestrator/        engine.py (runs, retries, goedkeuringen), budget.py, queue.py
│  ├─ agents/              base.py (AgentContext), research/creative/media_agents/ops, PIPELINE
│  ├─ providers/           base, registry, anthropic/openai/gemini/elevenlabs/ollama/local, youtube
│  ├─ media.py             FFmpeg-hulpfuncties
│  ├─ mcp_server.py        MCP-tools
│  └─ cli.py               gen-key, create-admin, check-integrations
├─ backend/alembic/        migraties
├─ backend/tests/          pytest (echte Postgres, gemockte HTTP)
├─ frontend/               Next.js app-router (app/(studio)/…), components/, lib/
└─ skills/<agent>/SKILL.md instructies per agent (geladen als system prompt)
```

## Pipeline en orchestrator
`agents/__init__.py:PIPELINE` bepaalt de volgorde; `REQUIRED` zijn altijd actief, de rest per project aan/uit.

Per stap doet `orchestrator/engine.py:run_pipeline`:
1. **Atomisch claimen** van de run (`UPDATE … WHERE status IN (queued, awaiting_approval, failed)`), zodat twee workers
   nooit dezelfde run uitvoeren.
2. **Kostenschatting** van de stap (`Agent.estimate`). Is er betaalde inzet nodig en is die nog niet goedgekeurd
   (`project.approved_budget_usd`), dan wordt een `Approval(kind="cost")` voor de resterende run aangemaakt en pauzeert de
   run (`awaiting_approval`).
3. **Budgetcontrole**: projectbudget (`budget_usd`) en maandbudget (`MONTHLY_BUDGET_USD`) zijn harde limieten.
4. **Uitvoeren** met retries: `ProviderError(retryable=True)` (429/5xx/timeouts) → exponentiële backoff tot `MAX_RETRIES`.
5. `SkipStep` = eerlijk overslaan (bv. geen LLM geconfigureerd); `AwaitingApproval` = pauzeren.
6. Elke werkelijke uitgave → `CostEntry`; elk belangrijk moment → `RunEvent` (logboek in het dashboard).

Een run is hervatbaar: voltooide stappen worden overgeslagen bij hervatten/opnieuw proberen.

## Datamodel (kern)
`User` · `Channel` (OAuth-token versleuteld) · `Project` (instellingen, budget, besteed) · `Run` → `Step` (output JSON,
kosten, pogingen) · `Artifact` (bestand in `MEDIA_DIR`, pad relatief) · `Approval` (cost/publish) · `CostEntry` ·
`RunEvent` · `AuditLog` · `ProviderCredential` (versleuteld).

## Uitbreiden
- **Nieuwe provider**: implementeer `LLMProvider`/`ImageProvider`/`TTSProvider` in `providers/`, met `MODELS`
  (prijzen!) en `credential_names`; registreer in `providers/registry.py` (`PROVIDERS`, `PREFERENCE`); voeg de
  sleutelnaam toe aan `providers/credentials.py:ALLOWED_CREDENTIALS` en `config.py`; schrijf een test met
  `httpx.MockTransport` in `tests/test_providers.py`.
- **Nieuwe agent**: subclass `Agent` (key, name, capability, `run(ctx)`, optioneel `estimate(ctx)`), voeg toe aan
  `PIPELINE`, maak `skills/<key>/SKILL.md`. Test in `tests/test_pipeline.py`.
- **Schemawijziging**: wijzig `models.py`, daarna `alembic revision --autogenerate -m "…"` en controleer de migratie.
