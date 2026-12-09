from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import admin_only, current_user
from app.core.audit import audit
from app.db import get_db
from app.mcp import client as mcp_client
from app.mcp.server import mcp as own_server
from app.models import MCPServerConfig, User

router = APIRouter(prefix="/api/mcp", tags=["mcp"])


class ServerIn(BaseModel):
    name: str
    transport: str = "http"
    url: str = ""
    command: str = ""
    args: list[str] = []
    env: dict[str, str] = {}
    headers: dict[str, str] = {}
    enabled: bool = True
    disabled_tools: list[str] = []


class ImportIn(BaseModel):
    config: str


class CallIn(BaseModel):
    tool: str
    arguments: dict[str, Any] = {}


def out(s: MCPServerConfig) -> dict:
    redact = {k: (v if str(v).startswith("secret:") else "••••") for k, v in (s.headers or {}).items()}
    renv = {k: (v if str(v).startswith("secret:") else "••••") for k, v in (s.env or {}).items()}
    return {"id": s.id, "name": s.name, "transport": s.transport, "url": s.url, "command": s.command, "args": s.args,
            "env": renv, "headers": redact, "enabled": s.enabled, "tools": s.tools,
            "disabled_tools": s.disabled_tools, "last_status": s.last_status}


def _get(db: Session, sid: str) -> MCPServerConfig:
    s = db.get(MCPServerConfig, sid)
    if not s:
        raise HTTPException(404, "MCP-server niet gevonden")
    return s


def _check(body: ServerIn) -> None:
    if body.transport not in ("http", "stdio"):
        raise HTTPException(400, "transport moet http of stdio zijn")
    if body.transport == "http" and not body.url.startswith(("http://", "https://")):
        raise HTTPException(400, "Ongeldige URL")
    if body.transport == "stdio" and not body.command:
        raise HTTPException(400, "command ontbreekt")


@router.get("/servers")
def list_servers(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [out(s) for s in db.scalars(select(MCPServerConfig).order_by(MCPServerConfig.name))]


@router.post("/servers", status_code=201)
def create_server(body: ServerIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    _check(body)
    s = MCPServerConfig(**body.model_dump())
    db.add(s)
    audit(db, user.id, "mcp.server.created", name=s.name)
    db.commit()
    return out(s)


@router.put("/servers/{sid}")
def update_server(sid: str, body: ServerIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    _check(body)
    s = _get(db, sid)
    data = body.model_dump()
    # Keep stored secrets when the UI sends back the redacted placeholder.
    for field in ("headers", "env"):
        old = getattr(s, field) or {}
        data[field] = {k: (old.get(k, "") if v == "••••" else v) for k, v in data[field].items()}
    for k, v in data.items():
        setattr(s, k, v)
    db.commit()
    return out(s)


@router.delete("/servers/{sid}")
def delete_server(sid: str, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    db.delete(_get(db, sid))
    db.commit()
    return {"ok": True}


@router.post("/import")
def import_config(body: ImportIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    try:
        entries = mcp_client.parse_config(body.config)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, f"Configuratie niet leesbaar: {e}") from None
    created, skipped = [], []
    for e in entries:
        if db.scalar(select(MCPServerConfig).where(MCPServerConfig.name == e["name"])):
            skipped.append(e["name"])
            continue
        db.add(MCPServerConfig(**e))
        created.append(e["name"])
    audit(db, user.id, "mcp.import", created=created)
    db.commit()
    return {"created": created, "skipped": skipped}


@router.post("/servers/{sid}/test")
async def test_server(sid: str, _: User = Depends(admin_only), db: Session = Depends(get_db)):
    s = _get(db, sid)
    try:
        tools = await mcp_client.list_tools(db, s)
        s.tools = tools
        s.last_status = {"ok": True, "detail": f"{len(tools)} tools"}
    except BaseException as e:  # noqa: BLE001 - ExceptionGroup from anyio task groups
        s.last_status = {"ok": False, "detail": mcp_client.describe_error(e)[:500]}
    db.commit()
    return out(s)


@router.post("/servers/{sid}/call")
async def call(sid: str, body: CallIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    s = _get(db, sid)
    if not s.enabled:
        raise HTTPException(400, "Server is uitgeschakeld")
    audit(db, user.id, "mcp.tool.call", server=s.name, tool=body.tool)
    db.commit()
    try:
        return await mcp_client.call_tool(db, s, body.tool, body.arguments)
    except BaseException as e:  # noqa: BLE001
        raise HTTPException(502, f"Tool-aanroep mislukt: {mcp_client.describe_error(e)}") from None


@router.get("/own")
async def own(request: Request, _: User = Depends(current_user)):
    """This app's own MCP server: endpoint, tools and ready-to-paste client configuration."""
    tools = await own_server.list_tools()
    base = str(request.base_url).rstrip("/")
    return {"endpoint": f"{base}/mcp", "tools": [{"name": t.name, "description": t.description} for t in tools],
            "snippets": mcp_client.client_config_snippets(base)}
