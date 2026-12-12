from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..agents import AGENTS, pipeline_for
from ..config import get_settings
from ..db import get_db, utcnow
from ..models import (
    LANGUAGES,
    Approval,
    Artifact,
    Channel,
    Project,
    Run,
    RunEvent,
    Step,
    User,
)
from ..orchestrator.engine import create_run, estimate_remaining, retry_run
from ..orchestrator.queue import enqueue_run
from ..providers.registry import PROVIDERS, parse_selection
from ..security import audit, get_current_user, require_editor

router = APIRouter(prefix="/api", tags=["projects"])
ACTIVE = ("queued", "running", "awaiting_approval")


class ProjectIn(BaseModel):
    channel_id: int
    title: str = Field(min_length=1, max_length=255)
    topic: str = Field(min_length=3, max_length=4000)
    language: str = "nl"
    video_format: str = "short"
    target_duration_sec: int = Field(default=45, ge=10, le=3600)
    manual_script: str | None = Field(default=None, max_length=50000)
    model_selection: dict[str, str] = {}
    agents_enabled: list[str] = []
    budget_usd: float = Field(default=5.0, ge=0, le=1000)


def validate_project(body: ProjectIn, db: Session) -> None:
    if body.language not in LANGUAGES:
        raise HTTPException(400, "Ongeldige taal")
    if body.video_format not in ("short", "long"):
        raise HTTPException(400, "Formaat moet 'short' of 'long' zijn")
    if body.video_format == "short" and body.target_duration_sec > 180:
        raise HTTPException(400, "Shorts zijn maximaal 180 seconden")
    if not db.get(Channel, body.channel_id):
        raise HTTPException(404, "Kanaal niet gevonden")
    for a in body.agents_enabled:
        if a not in AGENTS:
            raise HTTPException(400, f"Onbekende agent: {a}")
    for key, sel in body.model_selection.items():
        name, _ = parse_selection(sel)
        if name and name not in PROVIDERS:
            raise HTTPException(400, f"Onbekende provider '{name}' voor '{key}'")


def project_out(p: Project) -> dict:
    last = max(p.runs, key=lambda r: r.id) if p.runs else None
    return {"id": p.id, "channel_id": p.channel_id, "channel_name": p.channel.name, "title": p.title,
            "topic": p.topic, "language": p.language, "video_format": p.video_format,
            "target_duration_sec": p.target_duration_sec, "manual_script": p.manual_script,
            "model_selection": p.model_selection or {}, "agents_enabled": p.agents_enabled or [],
            "budget_usd": p.budget_usd, "approved_budget_usd": p.approved_budget_usd, "spent_usd": p.spent_usd,
            "status": p.status, "youtube_video_id": p.youtube_video_id, "created_at": p.created_at.isoformat(),
            "last_run": {"id": last.id, "status": last.status, "progress": last.progress,
                         "current_agent": last.current_agent} if last else None}


def get_project(db: Session, project_id: int) -> Project:
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project niet gevonden")
    return p


@router.get("/projects")
def list_projects(channel_id: int | None = None, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Project)
    if channel_id:
        q = q.filter(Project.channel_id == channel_id)
    return [project_out(p) for p in q.order_by(Project.id.desc()).limit(200).all()]


@router.post("/projects", status_code=201)
def create_project(body: ProjectIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    validate_project(body, db)
    p = Project(**body.model_dump(), created_by=user.id)
    db.add(p)
    db.flush()
    audit(db, user, "project_created", "project", p.id)
    db.commit()
    return project_out(p)


@router.get("/projects/{project_id}")
def read_project(project_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return project_out(get_project(db, project_id))


@router.put("/projects/{project_id}")
def update_project(project_id: int, body: ProjectIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = get_project(db, project_id)
    if p.status in ACTIVE:
        raise HTTPException(409, "Project wordt verwerkt; annuleer de run eerst")
    validate_project(body, db)
    for k, v in body.model_dump().items():
        setattr(p, k, v)
    audit(db, user, "project_updated", "project", p.id)
    db.commit()
    return project_out(p)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = get_project(db, project_id)
    if p.status in ACTIVE:
        raise HTTPException(409, "Project wordt verwerkt; annuleer de run eerst")
    audit(db, user, "project_deleted", "project", p.id, title=p.title)
    db.delete(p)
    db.commit()


@router.get("/projects/{project_id}/estimate")
def estimate(project_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Kostenschatting voor een nieuwe run (zonder iets uit te voeren of te bewaren)."""
    p = get_project(db, project_id)
    run = Run(project_id=p.id, status="draft")
    run.steps = [Step(agent=a.key, order=i, status="pending") for i, a in enumerate(pipeline_for(p.agents_enabled))]
    breakdown = estimate_remaining(db, run, p, {})
    db.rollback()  # niets van de schatting bewaren
    unknown = [s.agent for s in run.steps if s.agent not in breakdown and AGENTS[s.agent].paid_possible]
    return {"breakdown": breakdown, "total_usd": round(sum(breakdown.values()), 4),
            "not_yet_estimable": unknown, "note": "Media-stappen worden pas exact geschat zodra het storyboard bekend is."}


@router.post("/projects/{project_id}/runs", status_code=201)
def start_run(project_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = get_project(db, project_id)
    if any(r.status in ACTIVE for r in p.runs):
        raise HTTPException(409, "Er loopt al een run voor dit project")
    run = create_run(db, p)
    audit(db, user, "run_started", "run", run.id, project_id=p.id)
    db.commit()
    enqueue_run(run.id)
    return {"id": run.id, "status": run.status}


@router.get("/projects/{project_id}/runs")
def list_runs(project_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = get_project(db, project_id)
    return [{"id": r.id, "status": r.status, "progress": r.progress, "created_at": r.created_at.isoformat(),
             "error": r.error} for r in sorted(p.runs, key=lambda r: -r.id)]


def run_out(db: Session, r: Run, events_after: int = 0) -> dict:
    events = (db.query(RunEvent).filter(RunEvent.run_id == r.id, RunEvent.id > events_after)
              .order_by(RunEvent.id).limit(500).all())
    approvals = db.query(Approval).filter_by(run_id=r.id).order_by(Approval.id).all()
    return {
        "id": r.id, "project_id": r.project_id, "status": r.status, "progress": r.progress,
        "current_agent": r.current_agent, "error": r.error, "created_at": r.created_at.isoformat(),
        "started_at": r.started_at.isoformat() if r.started_at else None,
        "finished_at": r.finished_at.isoformat() if r.finished_at else None,
        "steps": [{"id": s.id, "agent": s.agent, "name": AGENTS[s.agent].name, "order": s.order, "status": s.status,
                   "attempts": s.attempts, "output": s.output, "error": s.error, "provider": s.provider,
                   "model": s.model, "cost_usd": s.cost_usd,
                   "started_at": s.started_at.isoformat() if s.started_at else None,
                   "finished_at": s.finished_at.isoformat() if s.finished_at else None} for s in r.steps],
        "events": [{"id": e.id, "level": e.level, "agent": e.agent, "message": e.message, "data": e.data,
                    "created_at": e.created_at.isoformat()} for e in events],
        "approvals": [{"id": a.id, "kind": a.kind, "status": a.status, "amount_usd": a.amount_usd} for a in approvals],
    }


@router.get("/runs/{run_id}")
def read_run(run_id: int, events_after: int = 0, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.get(Run, run_id)
    if not r:
        raise HTTPException(404, "Run niet gevonden")
    return run_out(db, r, events_after)


@router.post("/runs/{run_id}/cancel")
def cancel_run(run_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    r = db.get(Run, run_id)
    if not r:
        raise HTTPException(404, "Run niet gevonden")
    if r.status not in ACTIVE:
        raise HTTPException(409, "Run is niet actief")
    r.status, r.finished_at = "cancelled", utcnow()
    r.project.status = "cancelled"
    for a in db.query(Approval).filter_by(run_id=r.id, status="pending"):
        a.status, a.decided_by, a.decided_at, a.note = "rejected", user.id, utcnow(), "Run geannuleerd"
    audit(db, user, "run_cancelled", "run", r.id)
    db.commit()
    return {"ok": True}


@router.post("/runs/{run_id}/retry")
def retry(run_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    r = db.get(Run, run_id)
    if not r:
        raise HTTPException(404, "Run niet gevonden")
    stale = r.status == "running" and r.started_at and utcnow() - r.started_at > timedelta(hours=4)
    if r.status not in ("failed",) and not stale:
        raise HTTPException(409, "Alleen mislukte (of vastgelopen) runs kunnen opnieuw worden geprobeerd")
    if stale:
        for s in r.steps:
            if s.status == "running":
                s.status = "failed"
    retry_run(db, r)
    audit(db, user, "run_retried", "run", r.id)
    db.commit()
    enqueue_run(r.id)
    return {"ok": True}


@router.get("/projects/{project_id}/artifacts")
def list_artifacts(project_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    get_project(db, project_id)
    arts = db.query(Artifact).filter_by(project_id=project_id).order_by(Artifact.id.desc()).limit(300).all()
    return [{"id": a.id, "kind": a.kind, "mime": a.mime, "meta": a.meta, "step_id": a.step_id,
             "created_at": a.created_at.isoformat(), "url": f"/api/artifacts/{a.id}/file"} for a in arts]


@router.get("/artifacts/{artifact_id}/file")
def artifact_file(artifact_id: int, download: bool = False, _: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    a = db.get(Artifact, artifact_id)
    if not a:
        raise HTTPException(404, "Bestand niet gevonden")
    root = get_settings().media_dir.resolve()
    path = (root / a.path).resolve()
    if root not in path.parents or not path.exists():  # bescherming tegen path traversal
        raise HTTPException(404, "Bestand niet gevonden")
    return FileResponse(path, media_type=a.mime, filename=path.name if download else None)
