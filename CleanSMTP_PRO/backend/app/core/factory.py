# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Bouwt de FastAPI-applicatie: gedeelde routes, realtime-websocket, webinterface, taken en eerste eigenaar."""
import logging
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from ..config import APP, settings
from . import backup as bk
from .crypto import data_dir
from .db import Base, SessionLocal, engine
from .models import User
from .realtime import hub
from .routers import admin, auth
from .scheduler import scheduler
from .security import hash_password, user_from_token

log = logging.getLogger("clean")


def add_missing_columns() -> list[str]:
    """Bijwerken zonder gegevensverlies: kolommen die in een nieuwere versie zijn toegevoegd, worden aan bestaande tabellen
    toegevoegd (ALTER TABLE ... ADD COLUMN). Er wordt nooit iets verwijderd of gewijzigd. Kolommen met een vaste
    standaardwaarde krijgen die als DEFAULT; overige worden toegevoegd zonder NOT NULL."""
    import json as _json
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    tables = set(insp.get_table_names())
    added = []
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in tables:
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                typ = col.type.compile(dialect=engine.dialect)
                default = None
                d = col.default
                if d is not None and getattr(d, "is_scalar", False):
                    default = d.arg
                elif d is not None and getattr(d, "is_callable", False) and getattr(d.arg, "__name__", "") in ("list", "dict"):
                    default = [] if d.arg.__name__ == "list" else {}
                sql = f'ALTER TABLE "{table.name}" ADD COLUMN "{col.name}" {typ}'
                if isinstance(default, bool):
                    sql += f" NOT NULL DEFAULT {'TRUE' if default else 'FALSE'}"
                elif isinstance(default, (int, float)):
                    sql += f" NOT NULL DEFAULT {default}"
                elif isinstance(default, str):
                    sql += " NOT NULL DEFAULT '" + default.replace("'", "''") + "'"
                elif isinstance(default, (list, dict)):
                    sql += " DEFAULT '" + _json.dumps(default) + "'"
                conn.execute(text(sql))
                added.append(f"{table.name}.{col.name}")
    if added:
        log.info("Database bijgewerkt, kolommen toegevoegd: %s", ", ".join(added))
    return added


def init_db() -> None:
    Base.metadata.create_all(engine)
    add_missing_columns()
    with SessionLocal() as db:
        if not db.query(User).filter_by(role="eigenaar").first():
            pw = settings.admin_password or (secrets.token_urlsafe(10) + "9a")
            db.add(User(email=settings.admin_email.lower(), name=settings.admin_name, role="eigenaar",
                        password_hash=hash_password(pw), must_change_password=not settings.admin_password))
            db.commit()
            if not settings.admin_password:
                f = data_dir() / "EERSTE_WACHTWOORD.txt"
                f.write_text(f"Eerste login {APP['name']}\nE-mail: {settings.admin_email}\nWachtwoord: {pw}\n"
                             "Wijzig dit wachtwoord direct na de eerste keer inloggen en verwijder dit bestand.\n")


class SecurityHeaders(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        resp = await call_next(request)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        resp.headers.setdefault("Permissions-Policy", APP.get("permissions_policy", "geolocation=(), camera=(self)"))
        if request.url.path.startswith("/api/"):
            resp.headers.setdefault("Cache-Control", "no-store")
        return resp


def create_app(routers: list, web_dir: Path | None = None, extra_jobs=None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db()
        if settings.enable_scheduler:
            @scheduler.daily(settings.backup_hour, "Automatische back-up")
            def _backup():
                bk.create_backup("auto")

            @scheduler.daily(3, "Bewaartermijnen toepassen")
            def _retention():
                with SessionLocal() as db:
                    admin.run_retention(db)
            for job in extra_jobs or []:
                job(scheduler)
            scheduler.start()
        yield
        await scheduler.stop()

    app = FastAPI(title=APP["name"], version=APP["version"], lifespan=lifespan, docs_url="/api/docs",
                  openapi_url="/api/openapi.json")
    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    origins += ["capacitor://localhost", "https://localhost", "http://localhost"]
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"],
                       allow_credentials=False)
    app.add_middleware(SecurityHeaders)
    app.include_router(auth.router)
    app.include_router(admin.router)
    for r in routers:
        app.include_router(r)

    @app.get("/api/health")
    def health():
        return {"ok": True, "app": APP["key"], "versie": APP["version"]}

    @app.websocket("/ws")
    async def ws(websocket: WebSocket, token: str = ""):
        with SessionLocal() as db:
            try:
                user_from_token(db, token)
            except Exception:  # noqa: BLE001
                await websocket.close(code=4401)
                return
        await hub.connect(websocket)
        try:
            while True:
                await websocket.receive_text()
        except WebSocketDisconnect:
            hub.disconnect(websocket)

    if web_dir and (web_dir / "index.html").exists():
        index = web_dir / "index.html"

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith("api/"):
                return JSONResponse({"detail": "Niet gevonden"}, status_code=404)
            f = (web_dir / path).resolve()
            if path and f.is_file() and web_dir.resolve() in f.parents:
                return FileResponse(f)
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
    return app
