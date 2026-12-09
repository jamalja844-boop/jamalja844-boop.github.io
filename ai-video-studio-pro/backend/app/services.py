"""Business logic shared by the REST API and the MCP server."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_api_token
from app.models import AIModel, ApiToken, Job, JobLog, JobStatus, Project, Provider, Role, Scene, User
from app.pipeline.costs import STEPS, check_budget, estimate_project
from app.worker import enqueue

PROJECT_FIELDS = ("title", "topic", "script", "language", "style", "duration_seconds", "resolution", "aspect_ratio",
                  "fps", "pipeline", "options", "character", "budget_limit")
SCENE_FIELDS = ("title", "narration", "visual_prompt", "camera", "duration_seconds", "seed", "locked",
                "source_image", "source_video")


class NotFound(Exception):
    pass


class Forbidden(Exception):
    pass


def user_from_api_token(db: Session, raw: str) -> User | None:
    tok = db.scalar(select(ApiToken).where(ApiToken.token_hash == hash_api_token(raw), ApiToken.revoked.is_(False)))
    if not tok or (tok.expires_at and tok.expires_at < datetime.now(UTC)):
        return None
    user = db.get(User, tok.user_id)
    if not user or not user.is_active:
        return None
    tok.last_used_at = datetime.now(UTC)
    db.commit()
    return user


def can_write(user: User) -> bool:
    return user.role in (Role.admin, Role.editor)


def get_project(db: Session, user: User, project_id: str) -> Project:
    p = db.get(Project, project_id)
    if not p:
        raise NotFound("Project niet gevonden")
    if p.owner_id != user.id and user.role != Role.admin:
        raise NotFound("Project niet gevonden")
    return p


def list_projects(db: Session, user: User) -> list[Project]:
    q = select(Project).order_by(Project.updated_at.desc())
    if user.role != Role.admin:
        q = q.where(Project.owner_id == user.id)
    return list(db.scalars(q))


def validate_pipeline(db: Session, pipeline: dict) -> dict:
    caps = {
        "script": {"text"}, "image": {"text_to_image"},
        "video": {"text_to_video", "image_to_video", "video_to_video"}, "tts": {"tts"}, "music": {"music"},
        "transcribe": {"transcribe"}, "upscale": {"upscale"},
    }
    clean = {}
    for step, mid in (pipeline or {}).items():
        if step not in STEPS:
            raise ValueError(f"Onbekende pipelinestap '{step}'")
        if not mid:
            continue
        m = db.get(AIModel, mid)
        if not m:
            raise ValueError(f"Model {mid} bestaat niet")
        if m.capability not in caps[step]:
            raise ValueError(f"Model {m.name} ({m.capability}) past niet bij stap '{step}'")
        clean[step] = mid
    return clean


def default_pipeline(db: Session) -> dict:
    """Pick free (non-paid) enabled models by default; paid models must be chosen explicitly."""
    out = {}
    wanted = {"script": ["text"], "image": ["text_to_image"], "video": ["text_to_video", "image_to_video"],
              "tts": ["tts"], "music": ["music"], "transcribe": ["transcribe"]}
    for step, caps in wanted.items():
        m = db.scalar(select(AIModel).join(Provider).where(
            AIModel.capability.in_(caps), AIModel.enabled.is_(True), Provider.enabled.is_(True),
            Provider.is_paid.is_(False), AIModel.cost_per_unit == 0,
            Provider.kind.notin_(["ffmpeg_local", "espeak"]),
            AIModel.install_state.notin_(["not_installed", "installing", "failed"]),
            # only use models whose provider answered its last health check
            Provider.last_check["ok"].as_boolean().is_(True),
        ).order_by(AIModel.created_at))
        if m:
            out[step] = m.id
    return out


def create_project(db: Session, user: User, data: dict) -> Project:
    if not can_write(user):
        raise Forbidden("Alleen editors en admins kunnen projecten maken")
    values = {k: v for k, v in data.items() if k in PROJECT_FIELDS and v is not None}
    values.setdefault("title", "Nieuw project")
    duration = int(values.get("duration_seconds", 30))
    if not 5 <= duration <= 900:
        raise ValueError("Videolengte moet tussen 5 seconden en 15 minuten liggen")
    if values.get("resolution", "1080p") not in ("720p", "1080p", "4k"):
        raise ValueError("Resolutie moet 720p, 1080p of 4k zijn")
    if values.get("aspect_ratio", "16:9") not in ("16:9", "9:16", "1:1"):
        raise ValueError("Beeldverhouding moet 16:9, 9:16 of 1:1 zijn")
    values["pipeline"] = validate_pipeline(db, values.get("pipeline")) if values.get("pipeline") else \
        default_pipeline(db)
    p = Project(owner_id=user.id, **values)
    db.add(p)
    db.commit()
    return p


def update_project(db: Session, user: User, project: Project, data: dict) -> Project:
    if not can_write(user):
        raise Forbidden("Geen schrijfrechten")
    for k, v in data.items():
        if k in PROJECT_FIELDS and v is not None:
            if k == "pipeline":
                v = validate_pipeline(db, v)
            if k == "duration_seconds" and not 5 <= int(v) <= 900:
                raise ValueError("Videolengte moet tussen 5 seconden en 15 minuten liggen")
            setattr(project, k, v)
    db.commit()
    return project


def _title_on_image(db: Session, scene: Scene) -> bool:
    """Without an image or video model the scene title is drawn on the (non-AI) title card."""
    pipeline = (db.get(Project, scene.project_id).pipeline or {})
    return not (pipeline.get("image") or pipeline.get("video"))


def update_scene(db: Session, user: User, scene: Scene, data: dict) -> Scene:
    if not can_write(user):
        raise Forbidden("Geen schrijfrechten")
    changed_visual = changed_voice = False
    for k, v in data.items():
        if k in SCENE_FIELDS and v is not None:
            if k in ("visual_prompt", "camera", "seed", "source_image", "source_video") and getattr(scene, k) != v:
                changed_visual = True
            if k == "narration" and scene.narration != v:
                changed_voice = True
            if k == "title" and scene.title != v and _title_on_image(db, scene):
                changed_visual = True
            setattr(scene, k, v)
    if changed_visual or changed_voice:
        scene.status = "pending"
        scene.clip_file = None
        if changed_visual:
            scene.video_file = scene.image_file = None
        if changed_voice:
            scene.audio_file = None
    db.commit()
    return scene


def start_job(db: Session, user: User, project: Project, kind: str, payload: dict | None = None) -> Job:
    if not can_write(user):
        raise Forbidden("Geen schrijfrechten")
    if kind not in ("produce", "plan", "scene", "export"):
        raise ValueError("Onbekend taaktype")
    return enqueue(db, kind, project=project, user_id=user.id, payload=payload or {})


def approve_budget(db: Session, user: User, project: Project, amount: float) -> dict:
    if not can_write(user):
        raise Forbidden("Geen schrijfrechten")
    project.budget_limit = float(amount)
    db.commit()
    est = estimate_project(db, project)
    ok, reason = check_budget(db, project, est["total"])
    # Release jobs that were waiting for approval.
    if ok:
        for job in db.scalars(select(Job).where(Job.project_id == project.id,
                                                Job.status == JobStatus.awaiting_approval)):
            job.status, job.error, job.cost_estimate = JobStatus.queued, None, est["total"]
        db.commit()
    return {"approved": ok, "reason": reason, "estimate": est}


def cancel_job(db: Session, job: Job) -> Job:
    if job.status in (JobStatus.queued, JobStatus.awaiting_approval):
        job.status = JobStatus.cancelled
        job.finished_at = datetime.now(UTC)
    elif job.status == JobStatus.running:
        job.cancel_requested = True
    db.commit()
    return job


def resume_job(db: Session, job: Job) -> Job:
    """Re-queue a failed/cancelled job; completed steps are kept (checkpoint), so it continues."""
    if job.status not in (JobStatus.failed, JobStatus.cancelled):
        raise ValueError("Alleen mislukte of geannuleerde taken kunnen worden hervat")
    job.status, job.error, job.cancel_requested, job.run_after = JobStatus.queued, None, False, None
    job.attempts = 0
    job.finished_at = None
    db.commit()
    return job


def job_logs(db: Session, job_id: str, limit: int = 200) -> list[JobLog]:
    return list(db.scalars(select(JobLog).where(JobLog.job_id == job_id).order_by(JobLog.id.desc()).limit(limit)))[::-1]


def file_url(path: str | None) -> str | None:
    if not path:
        return None
    from app.core.security import sign_path

    return f"/api/files/{path}?{sign_path(path)}"


def project_dict(p: Project, with_scenes: bool = True) -> dict:
    d = {k: getattr(p, k) for k in ("id", "title", "topic", "script", "language", "style", "duration_seconds",
                                    "resolution", "aspect_ratio", "fps", "status", "pipeline", "options",
                                    "character", "budget_limit", "cost_estimate", "cost_actual", "output_file")}
    d["created_at"], d["updated_at"] = p.created_at, p.updated_at
    d["output_url"] = file_url(p.output_file)
    d["character_image_url"] = file_url((p.character or {}).get("reference_image"))
    if with_scenes:
        d["scenes"] = [scene_dict(s) for s in p.scenes]
    return d


def scene_dict(s: Scene) -> dict:
    d = {k: getattr(s, k) for k in ("id", "index", "title", "narration", "visual_prompt", "camera",
                                    "duration_seconds", "seed", "source_image", "source_video", "image_file",
                                    "video_file", "audio_file", "clip_file", "audio_seconds", "status", "error",
                                    "locked")}
    for k in ("image_file", "video_file", "audio_file", "clip_file", "source_image"):
        d[k.replace("_file", "") + "_url" if k.endswith("_file") else "source_image_url"] = file_url(getattr(s, k))
    return d


def typical_seconds(db: Session, kind: str) -> float | None:
    """Median wall-clock time of the last finished jobs of this kind on this installation."""
    rows = db.execute(select(Job.started_at, Job.finished_at).where(
        Job.kind == kind, Job.status == JobStatus.succeeded, Job.started_at.is_not(None),
        Job.finished_at.is_not(None)).order_by(Job.finished_at.desc()).limit(10)).all()
    secs = sorted((f - s).total_seconds() for s, f in rows if f > s)
    return round(secs[len(secs) // 2], 1) if secs else None


def job_live(db: Session, j: Job) -> dict:
    """job_dict plus what a waiting user needs: queue position, live workers, recent log lines."""
    from app.worker import queue_position, workers_online

    d = job_dict(j)
    d["queue_position"] = queue_position(db, j)
    d["workers_online"] = workers_online(db)
    d["run_after"] = j.run_after
    d["typical_seconds"] = typical_seconds(db, j.kind)
    d["recent_logs"] = [{"ts": e.ts, "level": e.level, "message": e.message.split("\n", 1)[0][:300]}
                        for e in job_logs(db, j.id, 6)]
    return d


def job_dict(j: Job) -> dict:
    return {k: getattr(j, k) for k in ("id", "project_id", "kind", "status", "step", "progress", "attempts",
                                       "max_attempts", "error", "payload", "cost_estimate", "cost_actual",
                                       "created_at", "started_at", "finished_at", "cancel_requested")}
