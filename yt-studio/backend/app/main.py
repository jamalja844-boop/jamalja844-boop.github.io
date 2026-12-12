from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api import admin, auth, channels, projects
from .config import get_settings
from .db import SessionLocal
from .models import User
from .security import hash_password

logging.basicConfig(level=logging.INFO, format='{"t":"%(asctime)s","lvl":"%(levelname)s","log":"%(name)s","msg":"%(message)s"}')
log = logging.getLogger("studio")


def bootstrap_admin() -> None:
    s = get_settings()
    if not (s.admin_email and s.admin_password):
        return
    with SessionLocal() as db:
        if db.query(User).count() == 0:
            db.add(User(email=s.admin_email.lower(), password_hash=hash_password(s.admin_password), role="admin",
                        full_name="Beheerder"))
            db.commit()
            log.info("Eerste beheerder aangemaakt: %s", s.admin_email)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.validate_secrets()
    settings.media_dir.mkdir(parents=True, exist_ok=True)
    bootstrap_admin()
    yield


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title=s.app_name, version="1.0.0", lifespan=lifespan,
                  docs_url=None if s.is_production else "/api/docs", openapi_url=None if s.is_production else "/api/openapi.json")
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type", "Authorization"])

    @app.middleware("http")
    async def security(request: Request, call_next):
        # CSRF-bescherming: state-wijzigende verzoeken moeten van een toegestane origin komen.
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = request.headers.get("origin")
            if origin:
                host = urlparse(origin).netloc
                allowed = {urlparse(o).netloc for o in s.cors_origins} | {request.headers.get("host", "")}
                if host not in allowed:
                    return JSONResponse({"detail": "Origin niet toegestaan"}, status_code=403)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response

    for r in (auth.router, channels.router, projects.router, admin.router):
        app.include_router(r)
    return app


app = create_app()
