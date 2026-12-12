"""MCP-server: stel de Studio beschikbaar aan Claude Code / Claude Desktop via het Model Context Protocol.

Start (stdio):  python -m app.mcp_server
Bewust NIET beschikbaar via MCP: goedkeuren van kosten of publicaties. Dat blijft een menselijke actie
in het dashboard, zodat een AI-assistent nooit zelfstandig geld uitgeeft of openbaar publiceert.
"""
from __future__ import annotations

import os

from mcp.server.fastmcp import FastMCP

from .agents import PIPELINE
from .db import SessionLocal
from .models import Approval, Channel, Project, Run, User
from .orchestrator.engine import create_run
from .orchestrator.queue import enqueue_run

mcp = FastMCP("ai-youtube-studio")


def _actor(db) -> User:
    email = os.environ.get("STUDIO_MCP_USER")
    user = db.query(User).filter_by(email=(email or "").lower()).first() if email else None
    if not user or user.role not in ("admin", "editor") or not user.is_active:
        raise PermissionError("Stel STUDIO_MCP_USER in op het e-mailadres van een actieve editor/beheerder")
    return user


@mcp.tool()
def list_channels() -> list[dict]:
    """Lijst van alle YouTube-kanalen in de studio."""
    with SessionLocal() as db:
        return [{"id": c.id, "name": c.name, "language": c.language, "niche": c.niche,
                 "connected": bool(c.oauth_token_enc)} for c in db.query(Channel).all()]


@mcp.tool()
def list_projects(limit: int = 20) -> list[dict]:
    """Recente videoprojecten met status en kosten."""
    with SessionLocal() as db:
        return [{"id": p.id, "title": p.title, "channel": p.channel.name, "status": p.status,
                 "spent_usd": p.spent_usd} for p in db.query(Project).order_by(Project.id.desc()).limit(limit)]


@mcp.tool()
def create_project(channel_id: int, title: str, topic: str, language: str = "nl", video_format: str = "short",
                   target_duration_sec: int = 45, budget_usd: float = 2.0, manual_script: str | None = None) -> dict:
    """Maak een videoproject aan (start nog niets)."""
    if language not in ("nl", "en", "ar") or video_format not in ("short", "long"):
        raise ValueError("Ongeldige taal of formaat")
    with SessionLocal() as db:
        user = _actor(db)
        if not db.get(Channel, channel_id):
            raise ValueError("Kanaal niet gevonden")
        p = Project(channel_id=channel_id, title=title, topic=topic, language=language, video_format=video_format,
                    target_duration_sec=target_duration_sec, budget_usd=min(budget_usd, 50.0),
                    manual_script=manual_script, created_by=user.id)
        db.add(p)
        db.commit()
        return {"id": p.id, "status": p.status}


@mcp.tool()
def start_run(project_id: int) -> dict:
    """Start de agent-pipeline. Betaalde stappen en publicatie wachten op goedkeuring in het dashboard."""
    with SessionLocal() as db:
        _actor(db)
        p = db.get(Project, project_id)
        if not p:
            raise ValueError("Project niet gevonden")
        if any(r.status in ("queued", "running", "awaiting_approval") for r in p.runs):
            raise ValueError("Er loopt al een run")
        run = create_run(db, p)
        enqueue_run(run.id)
        return {"run_id": run.id}


@mcp.tool()
def run_status(run_id: int) -> dict:
    """Voortgang van een run per agent."""
    with SessionLocal() as db:
        r = db.get(Run, run_id)
        if not r:
            raise ValueError("Run niet gevonden")
        return {"status": r.status, "progress": r.progress, "current_agent": r.current_agent, "error": r.error,
                "steps": [{"agent": s.agent, "status": s.status, "cost_usd": s.cost_usd, "error": s.error}
                          for s in r.steps]}


@mcp.tool()
def pending_approvals() -> list[dict]:
    """Openstaande goedkeuringen (alleen lezen; goedkeuren gebeurt door een mens in het dashboard)."""
    with SessionLocal() as db:
        return [{"id": a.id, "kind": a.kind, "project_id": a.project_id, "amount_usd": a.amount_usd}
                for a in db.query(Approval).filter_by(status="pending")]


@mcp.tool()
def list_agents() -> list[dict]:
    """De 16 gespecialiseerde agents in pipelinevolgorde."""
    return [a.info() for a in PIPELINE]


if __name__ == "__main__":
    mcp.run()
