"""MCP server: lets Claude Code, Codex and other MCP clients create, generate, edit and export video projects.

Transports:
  * Streamable HTTP at ``/mcp`` on the API server (auth: ``Authorization: Bearer avs_...`` personal token)
  * stdio: ``python -m app.mcp.stdio`` (auth: env ``AVS_MCP_TOKEN``)
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from mcp.server import MCPServer
from mcp.server.mcpserver import Context

from app import services
from app.db import session_factory
from app.models import AIModel, Job, Provider, Scene
from app.pipeline.costs import estimate_project
from app.pipeline.producer import absolute
from app.version import __version__

mcp = MCPServer(
    "AI Video Studio Pro",
    version=__version__,
    instructions=(
        "Tools to produce AI videos. Typical flow: list_models -> create_project -> generate_storyboard "
        "(optional, to review/edit scenes) -> estimate_cost -> approve_budget (only if paid models are used) -> "
        "produce_video -> get_job until succeeded -> get_project for output_url. Edit scenes with update_scene "
        "and regenerate them with regenerate_scene, then export_video."
    ),
)


class AuthError(Exception):
    pass


def _user(db, ctx: Context | None):
    token = None
    headers = None
    if ctx is not None:
        try:
            headers = ctx.headers
        except Exception:  # noqa: BLE001
            headers = None
    if headers:
        auth = headers.get("authorization") or headers.get("Authorization") or ""
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
    if token is None:
        token = os.environ.get("AVS_MCP_TOKEN")
    if not token:
        raise AuthError("Geen API-token. Maak er een aan in Instellingen > API-tokens.")
    user = services.user_from_api_token(db, token)
    if not user:
        raise AuthError("Ongeldig of verlopen API-token")
    return user


def _with_db(fn):
    """Run a tool with a DB session + authenticated user; convert domain errors to clear messages."""

    async def inner(ctx: Context | None, *args, **kwargs):
        with session_factory()() as db:
            user = _user(db, ctx)
            try:
                return fn(db, user, *args, **kwargs)
            except (services.NotFound, services.Forbidden, ValueError) as e:
                raise ValueError(str(e)) from e

    return inner


def _public_url(path: str | None) -> str | None:
    if not path:
        return None
    base = os.environ.get("AVS_PUBLIC_URL", "").rstrip("/")
    return f"{base}{services.file_url(path)}"


@mcp.tool()
async def list_models(ctx: Context) -> list[dict[str, Any]]:
    """List configured AI models with capability, provider, cost per unit and whether they are paid."""

    def run(db, user):
        rows = db.query(AIModel, Provider).join(Provider).filter(AIModel.enabled.is_(True), Provider.enabled.is_(True))
        return [{"id": m.id, "name": m.name, "capability": m.capability, "provider": p.name, "provider_kind": p.kind,
                 "cost_per_unit": m.cost_per_unit, "cost_unit": m.cost_unit, "paid": p.is_paid or m.cost_per_unit > 0}
                for m, p in rows]

    return await _with_db(run)(ctx)


@mcp.tool()
async def list_projects(ctx: Context) -> list[dict[str, Any]]:
    """List your video projects (id, title, status, duration, output)."""
    return await _with_db(lambda db, u: [
        {"id": p.id, "title": p.title, "status": p.status, "duration_seconds": p.duration_seconds,
         "resolution": p.resolution, "output_url": _public_url(p.output_file)} for p in services.list_projects(db, u)
    ])(ctx)


@mcp.tool()
async def create_project(ctx: Context, topic: str, duration_seconds: int = 30, language: str = "nl",
                         style: str = "cinematic", resolution: str = "1080p", aspect_ratio: str = "16:9",
                         title: str | None = None, script: str | None = None,
                         character_name: str | None = None, character_description: str | None = None,
                         pipeline: dict[str, str] | None = None, subtitles: str = "burn",
                         music: bool = True) -> dict[str, Any]:
    """Create a video project.

    duration_seconds: 5..900 (max 15 minutes). resolution: 720p|1080p|4k. aspect_ratio: 16:9|9:16|1:1.
    pipeline: optional map of step -> model id (steps: script, image, video, tts, music, transcribe, upscale);
    omitted steps use free local defaults. subtitles: burn|soft|none.
    """

    def run(db, user):
        data = {"title": title or f"Nieuw project: {topic[:60]}", "topic": topic, "duration_seconds": duration_seconds,
                "language": language, "style": style, "resolution": resolution, "aspect_ratio": aspect_ratio,
                "script": script or "", "pipeline": pipeline,
                "options": {"subtitles": subtitles, "music": music},
                "character": {"name": character_name, "description": character_description}
                if character_description else {}}
        p = services.create_project(db, user, data)
        return services.project_dict(p)

    return await _with_db(run)(ctx)


@mcp.tool()
async def get_project(ctx: Context, project_id: str) -> dict[str, Any]:
    """Project details with all scenes and output_url when exported."""

    def run(db, user):
        d = services.project_dict(services.get_project(db, user, project_id))
        d["output_url"] = _public_url(d["output_file"])
        return d

    return await _with_db(run)(ctx)


@mcp.tool()
async def update_project(ctx: Context, project_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    """Change project settings (title, topic, script, language, style, duration_seconds, resolution,
    aspect_ratio, pipeline, options, character)."""
    return await _with_db(lambda db, u: services.project_dict(
        services.update_project(db, u, services.get_project(db, u, project_id), changes)))(ctx)


@mcp.tool()
async def update_scene(ctx: Context, project_id: str, scene_index: int, narration: str | None = None,
                       visual_prompt: str | None = None, duration_seconds: float | None = None,
                       camera: str | None = None, locked: bool | None = None) -> dict[str, Any]:
    """Edit a scene (index starts at 1). Changed scenes are regenerated on the next produce/regenerate."""

    def run(db, user):
        p = services.get_project(db, user, project_id)
        scene = next((s for s in p.scenes if s.index == scene_index - 1), None)
        if not scene:
            raise ValueError("Scène bestaat niet")
        data = {"narration": narration, "visual_prompt": visual_prompt, "duration_seconds": duration_seconds,
                "camera": camera, "locked": locked}
        return services.scene_dict(services.update_scene(db, user, scene, data))

    return await _with_db(run)(ctx)


@mcp.tool()
async def estimate_cost(ctx: Context, project_id: str) -> dict[str, Any]:
    """Estimated cost (USD) of producing the project with its selected models, per step."""
    return await _with_db(lambda db, u: estimate_project(db, services.get_project(db, u, project_id)))(ctx)


@mcp.tool()
async def approve_budget(ctx: Context, project_id: str, max_usd: float) -> dict[str, Any]:
    """Approve a spending limit for paid models on this project. Only call after the user agreed to the amount."""
    return await _with_db(lambda db, u: services.approve_budget(
        db, u, services.get_project(db, u, project_id), max_usd))(ctx)


def _job(db, user, project_id, kind, payload=None):
    p = services.get_project(db, user, project_id)
    return services.job_dict(services.start_job(db, user, p, kind, payload))


@mcp.tool()
async def generate_storyboard(ctx: Context, project_id: str) -> dict[str, Any]:
    """Queue script + storyboard generation (replaces existing scenes). Poll get_job for progress."""
    return await _with_db(lambda db, u: _job(db, u, project_id, "plan"))(ctx)


@mcp.tool()
async def produce_video(ctx: Context, project_id: str) -> dict[str, Any]:
    """Queue full production: storyboard (if missing), images/video, voice, music, subtitles, MP4 export.
    If the job status is 'awaiting_approval', paid models exceed the approved budget (see error)."""
    return await _with_db(lambda db, u: _job(db, u, project_id, "produce"))(ctx)


@mcp.tool()
async def regenerate_scene(ctx: Context, project_id: str, scene_index: int, parts: list[str] | None = None,
                           reassemble: bool = True) -> dict[str, Any]:
    """Regenerate one scene (index from 1). parts: any of voice, visual, clip. Re-exports when reassemble."""

    def run(db, user):
        p = services.get_project(db, user, project_id)
        scene = next((s for s in p.scenes if s.index == scene_index - 1), None)
        if not scene:
            raise ValueError("Scène bestaat niet")
        return _job(db, user, project_id, "scene", {"scene_id": scene.id, "parts": parts or ["voice", "visual", "clip"],
                                                    "reassemble": reassemble})

    return await _with_db(run)(ctx)


@mcp.tool()
async def export_video(ctx: Context, project_id: str) -> dict[str, Any]:
    """Re-assemble all scene clips into the final MP4 (music, subtitles, resolution)."""
    return await _with_db(lambda db, u: _job(db, u, project_id, "export"))(ctx)


@mcp.tool()
async def get_job(ctx: Context, job_id: str, include_logs: bool = False) -> dict[str, Any]:
    """Status of a job: queued|running|succeeded|failed|cancelled|awaiting_approval, step, progress 0..1."""

    def run(db, user):
        job = db.get(Job, job_id)
        if not job:
            raise ValueError("Taak niet gevonden")
        if job.project_id:
            services.get_project(db, user, job.project_id)
        d = services.job_dict(job)
        if include_logs:
            d["logs"] = [f"{entry.ts:%H:%M:%S} {entry.level}: {entry.message}" for entry in services.job_logs(db, job_id, 50)]
        return d

    return await _with_db(run)(ctx)


@mcp.tool()
async def cancel_job(ctx: Context, job_id: str) -> dict[str, Any]:
    """Cancel a queued or running job."""

    def run(db, user):
        job = db.get(Job, job_id)
        if not job:
            raise ValueError("Taak niet gevonden")
        if job.project_id:
            services.get_project(db, user, job.project_id)
        return services.job_dict(services.cancel_job(db, job))

    return await _with_db(run)(ctx)


@mcp.tool()
async def get_scene_file(ctx: Context, project_id: str, scene_index: int, kind: str = "clip") -> dict[str, Any]:
    """URL of a scene asset: kind = image|video|audio|clip."""

    def run(db, user):
        p = services.get_project(db, user, project_id)
        scene: Scene | None = next((s for s in p.scenes if s.index == scene_index - 1), None)
        if not scene:
            raise ValueError("Scène bestaat niet")
        path = getattr(scene, f"{kind}_file", None)
        exists = bool(path and Path(absolute(path)).exists())
        return {"url": _public_url(path) if exists else None, "status": scene.status}

    return await _with_db(run)(ctx)
