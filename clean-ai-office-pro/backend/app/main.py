"""CLEAN AI OFFICE PRO — FastAPI-applicatie."""
import json
import shutil
import sqlite3
import subprocess
from contextlib import asynccontextmanager, closing
from datetime import datetime

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import scheduler
from .config import ensure_dirs, settings
from .core import log
from .db import Base, SessionLocal, engine
from .routers import accountant, ai, bookkeeping, business, clock, core, ops, team, winapps
from .seed import init


# Kolommen die na versie 1.0 zijn toegevoegd aan bestaande tabellen (create_all voegt geen kolommen toe).
UPGRADE_COLUMNS = {
    "invoices": {"lines": "JSON", "vat_rate": "FLOAT", "notes": "TEXT", "reference": "VARCHAR(200)",
                 "email_to": "VARCHAR(200)", "pdf_path": "VARCHAR(300)",
                 "quote_id": "INTEGER REFERENCES quotes(id)", "sent_at": "TIMESTAMP WITH TIME ZONE",
                 "vat_reverse": "BOOLEAN DEFAULT FALSE"},
    "users": {"totp_enabled": "BOOLEAN DEFAULT FALSE", "totp_secret": "TEXT", "totp_last_step": "INTEGER",
              "recovery_codes": "JSON", "permissions": "JSON", "employee_id": "INTEGER",
              "must_change_password": "BOOLEAN DEFAULT FALSE"},
    "customers": {"vat_number": "VARCHAR(20)", "kvk": "VARCHAR(20)", "vat_reverse": "BOOLEAN DEFAULT FALSE"},
    "locations": {"clock_token": "VARCHAR(40)"},
    "time_entries": {"external_id": "VARCHAR(80)"},
    "payments": {"bank_tx_id": "INTEGER"},
    "workflows": {"goal": "TEXT", "summary": "TEXT", "created_by": "VARCHAR(200)"},
    "agent_tasks": {"action": "VARCHAR(40)", "params": "JSON", "depends_on": "JSON",
                    "attempts": "INTEGER NOT NULL DEFAULT 0", "reviewer": "VARCHAR(40)", "review": "JSON",
                    "approval_ids": "JSON", "error": "TEXT", "run_after": "TIMESTAMP WITH TIME ZONE"},
    "service_tickets": {"from_phone": "VARCHAR(30)", "external_id": "VARCHAR(200)"},
}


def backup_before_upgrade() -> None:
    """Maakt een volledige kopie van een bestaande database vóór er tabellen of kolommen bijkomen.
    Lukt dat niet, dan start de nieuwe versie niet en blijft de database ongewijzigd."""
    from sqlalchemy import MetaData, inspect as sa_inspect
    insp = sa_inspect(engine)
    tables = set(insp.get_table_names())
    if "users" not in tables:
        return  # nieuwe, lege installatie
    pending = [t for t in Base.metadata.tables if t not in tables] + [
        c for t, cols in UPGRADE_COLUMNS.items() if t in tables
        for c in cols if c not in {x["name"] for x in insp.get_columns(t)}]
    if not pending:
        return
    base = settings.backups_dir / f"voor-upgrade-{datetime.now():%Y%m%d-%H%M%S}"
    if engine.dialect.name == "sqlite":
        with closing(sqlite3.connect(engine.url.database)) as src, closing(sqlite3.connect(f"{base}.db")) as dst:
            src.backup(dst)
        return
    if shutil.which("pg_dump"):
        r = subprocess.run(["pg_dump", "--format=custom", f"--file={base}.dump",
                            settings.database_url.replace("+psycopg", "")], capture_output=True, timeout=900)
        if r.returncode == 0:
            return
    meta = MetaData()
    meta.reflect(engine)
    with engine.connect() as conn:
        data = {t.name: [dict(r) for r in conn.execute(t.select()).mappings()] for t in meta.sorted_tables}
    base.with_suffix(".json").write_text(json.dumps(data, ensure_ascii=False, default=str), encoding="utf-8")


def upgrade_schema() -> None:
    from sqlalchemy import inspect as sa_inspect, text
    insp = sa_inspect(engine)
    with engine.begin() as conn:
        for table, cols in UPGRADE_COLUMNS.items():
            existing = {c["name"] for c in insp.get_columns(table)}
            for name, ddl in cols.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


def setup_database() -> None:
    ensure_dirs()
    backup_before_upgrade()
    Base.metadata.create_all(engine)
    upgrade_schema()
    db = SessionLocal()
    try:
        init(db)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_database()
    scheduler.start()
    yield
    scheduler.stop()


app = FastAPI(title=settings.app_name, version="1.0.0", lifespan=lifespan,
              description="Digitaal kantoor met AI-medewerkers voor Clean Schoonmaakbedrijf B.V.")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "same-origin"
    return resp


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    db = SessionLocal()
    try:
        log(db, "systeem", "onverwachte_fout", details={"pad": request.url.path, "fout": str(exc)[:500]}, level="fout")
    finally:
        db.close()
    return JSONResponse({"detail": "Er ging iets mis. De IT-medewerker heeft de fout gelogd."}, status_code=500)


@app.get("/api/health")
def health():
    # Openbaar en zonder gegevens; CORS open zodat de mobiele app (capacitor://localhost) kan controleren
    # of het ingevulde serveradres een CLEAN AI OFFICE PRO-server is.
    return JSONResponse({"ok": True, "app": settings.app_name}, headers={"Access-Control-Allow-Origin": "*"})


app.include_router(core.router)
app.include_router(ops.router)
app.include_router(business.router)
app.include_router(ai.router)
app.include_router(team.router)
app.include_router(bookkeeping.router)
app.include_router(accountant.router)
app.include_router(winapps.router)
app.include_router(clock.router)
