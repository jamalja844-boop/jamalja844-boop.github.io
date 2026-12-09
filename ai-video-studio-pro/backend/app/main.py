"""FastAPI application: REST API, MCP endpoint (/mcp) and (optionally) the built frontend."""

from __future__ import annotations

import contextlib
import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app import services
from app.api import admin, auth, errors, gpu, jobs, mcp_manager, projects, providers
from app.bootstrap import init_app_state
from app.config import get_settings
from app.db import session_factory
from app.mcp.server import mcp
from app.version import __version__

log = logging.getLogger("avs")
_mcp_state: dict = {"app": None}


def _new_mcp_app():
    # A session manager can only run once, so each app start (and each test client) builds a fresh one.
    _mcp_state["app"] = mcp.streamable_http_app(streamable_http_path="/", stateless_http=True, json_response=True)
    return _mcp_state["app"]


class MCPAuth:
    """Reject unauthenticated MCP requests before they reach the protocol layer."""

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers", [])}
            auth = headers.get("authorization", "")
            ok = False
            if auth.lower().startswith("bearer "):
                with session_factory()() as db:
                    ok = services.user_from_api_token(db, auth[7:].strip()) is not None
            if not ok:
                resp = JSONResponse({"error": "Unauthorized: use 'Authorization: Bearer <API-token>'"},
                                    status_code=401, headers={"WWW-Authenticate": "Bearer"})
                await resp(scope, receive, send)
                return
        await _mcp_state["app"](scope, receive, send)


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    init_app_state()
    _new_mcp_app()
    async with mcp.session_manager.run():
        yield


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title="AI Video Studio Pro", version=__version__, lifespan=lifespan,
                  docs_url="/api/docs", openapi_url="/api/openapi.json")
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_credentials=False,
                       allow_methods=["*"], allow_headers=["*"])
    errors.install(app)
    for r in (auth.router, projects.router, jobs.router, providers.router, gpu.router, mcp_manager.router,
              admin.router):
        app.include_router(r)

    @app.get("/api/health")
    def health():
        with session_factory()() as db:
            db.execute(text("select 1"))
        return {"status": "ok", "version": __version__}

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        resp = await call_next(request)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        return resp

    # Serve the built React app when present (single-container deployment).
    dist = Path(__file__).resolve().parents[1] / "static"
    if dist.exists():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            f = (dist / full_path).resolve()
            if full_path and dist in f.parents and f.is_file():
                return FileResponse(f)
            return FileResponse(dist / "index.html")

    return app


class Router:
    """Top-level ASGI app: ``/mcp`` (exact, no redirect) goes to the MCP server, everything else to FastAPI."""

    def __init__(self, api: FastAPI):
        self.api = api
        self.mcp = MCPAuth()

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and (scope["path"] == "/mcp" or scope["path"].startswith("/mcp/")):
            scope = dict(scope)
            scope["path"] = scope["path"][4:] or "/"
            scope["raw_path"] = scope["path"].encode()
            await self.mcp(scope, receive, send)
            return
        await self.api(scope, receive, send)


api = create_app()
app = Router(api)
