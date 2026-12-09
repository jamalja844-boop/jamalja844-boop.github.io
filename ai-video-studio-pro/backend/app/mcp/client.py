"""MCP client: connect to external MCP servers (HTTP or stdio), list and call their tools."""

from __future__ import annotations

import json
import tomllib
from typing import Any

import httpx2
from mcp import Client, StdioServerParameters
from mcp.client.streamable_http import streamable_http_client
from sqlalchemy.orm import Session

from app.core.secrets_store import resolve_refs
from app.models import MCPServerConfig


def _target(db: Session, cfg: MCPServerConfig):
    if cfg.transport == "stdio":
        if not cfg.command:
            raise ValueError("stdio-server heeft geen command")
        return StdioServerParameters(command=cfg.command, args=list(cfg.args or []), env=resolve_refs(db, cfg.env))
    if not cfg.url:
        raise ValueError("HTTP-server heeft geen URL")
    headers = resolve_refs(db, cfg.headers)
    if not headers:
        return cfg.url
    return _HttpTransport(cfg.url, headers)


class _HttpTransport:
    """Streamable HTTP with custom headers (e.g. Authorization)."""

    def __init__(self, url: str, headers: dict[str, str]):
        self.url, self.headers = url, headers
        self._client: httpx2.AsyncClient | None = None
        self._cm = None

    async def __aenter__(self):
        self._client = httpx2.AsyncClient(headers=self.headers, timeout=httpx2.Timeout(30, read=300))
        self._cm = streamable_http_client(self.url, http_client=self._client)
        return await self._cm.__aenter__()

    async def __aexit__(self, *exc):
        try:
            return await self._cm.__aexit__(*exc)
        finally:
            await self._client.aclose()


def describe_error(e: BaseException) -> str:
    """Flatten anyio ExceptionGroups into readable leaf messages."""
    if isinstance(e, BaseExceptionGroup):
        return "; ".join(describe_error(x) for x in e.exceptions)
    return f"{type(e).__name__}: {e}"


def _tool_dict(t) -> dict[str, Any]:
    return {"name": t.name, "title": getattr(t, "title", None), "description": t.description or "",
            "input_schema": getattr(t, "input_schema", None) or getattr(t, "inputSchema", None)}


async def list_tools(db: Session, cfg: MCPServerConfig) -> list[dict[str, Any]]:
    async with Client(_target(db, cfg)) as client:
        tools, cursor = [], None
        while True:
            res = await client.list_tools(cursor=cursor)
            tools += [_tool_dict(t) for t in res.tools]
            cursor = res.next_cursor
            if not cursor:
                return tools


async def call_tool(db: Session, cfg: MCPServerConfig, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    if name in (cfg.disabled_tools or []):
        raise ValueError(f"Tool '{name}' is uitgeschakeld")
    async with Client(_target(db, cfg)) as client:
        res = await client.call_tool(name, arguments)
    content = []
    for block in res.content:
        d = block.model_dump(exclude_none=True) if hasattr(block, "model_dump") else {"value": str(block)}
        content.append(d)
    return {"is_error": res.is_error, "structured": res.structured_content, "content": content}


def parse_config(text: str) -> list[dict[str, Any]]:
    """Import MCP server definitions.

    Supports Claude Desktop / Claude Code / Cursor JSON ({"mcpServers": {...}}), VS Code
    ({"servers": {...}}) and Codex TOML ([mcp_servers.<name>]).
    """
    text = text.strip()
    servers: dict[str, dict] = {}
    if text.startswith("{"):
        data = json.loads(text)
        servers = data.get("mcpServers") or data.get("servers") or data.get("mcp_servers") or {}
    else:
        data = tomllib.loads(text)
        servers = data.get("mcp_servers") or {}
    out = []
    for name, s in servers.items():
        url = s.get("url") or s.get("serverUrl") or ""
        transport = "http" if url else "stdio"
        out.append({"name": name, "transport": transport, "url": url, "command": s.get("command", ""),
                    "args": s.get("args", []), "env": s.get("env", {}) or {},
                    "headers": s.get("headers", s.get("http_headers", {})) or {}})
    if not out:
        raise ValueError("Geen MCP-servers gevonden in de configuratie")
    return out


def client_config_snippets(public_url: str, token_placeholder: str = "<JOUW_TOKEN>") -> dict[str, Any]:
    """Configuration to connect external MCP clients to this app's MCP server."""
    url = f"{public_url.rstrip('/')}/mcp"
    return {
        "claude_code_cli": f'claude mcp add --transport http ai-video-studio {url} '
                           f'--header "Authorization: Bearer {token_placeholder}"',
        "claude_json": {"mcpServers": {"ai-video-studio": {"type": "http", "url": url,
                                                           "headers": {"Authorization": f"Bearer {token_placeholder}"}}}},
        "codex_toml": f'[mcp_servers.ai-video-studio]\nurl = "{url}"\n'
                      f'http_headers = {{ "Authorization" = "Bearer {token_placeholder}" }}\n',
        "stdio": {"command": "python", "args": ["-m", "app.mcp.stdio"],
                  "env": {"AVS_MCP_TOKEN": token_placeholder, "AVS_DATABASE_URL": "postgresql+psycopg://..."}},
    }
