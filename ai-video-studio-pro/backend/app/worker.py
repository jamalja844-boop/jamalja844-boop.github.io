"""Durable job queue on PostgreSQL (SELECT ... FOR UPDATE SKIP LOCKED) and the worker process.

Run:  python -m app.worker
Several workers may run in parallel (e.g. one per GPU). Jobs whose worker died (no heartbeat for
``AVS_WORKER_STALE_SECONDS``) are re-queued automatically and resume from their checkpoint.
"""

from __future__ import annotations

import asyncio
import logging
import os
import signal
import socket
import traceback
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import session_factory
from app.models import AIModel, Job, JobStatus, Project, Provider, Setting
from app.pipeline.costs import check_budget, estimate_project
from app.pipeline.producer import HANDLERS, Cancelled, JobContext
from app.providers.base import ProviderError
from app.providers.registry import instantiate

log = logging.getLogger("avs.worker")
PROJECT_JOBS = set(HANDLERS)
WORKER_KEY = "worker:"
WORKER_ALIVE_SECONDS = 60  # a worker that has not checked in for this long counts as offline


def mark_alive(db: Session, worker_id: str, job_id: str | None = None) -> None:
    """Record that this worker is alive, so the UI can tell users whether queued jobs will be picked up."""
    key = WORKER_KEY + worker_id
    row = db.get(Setting, key)
    value = {"ts": datetime.now(UTC).isoformat(), "job": job_id}
    if row is None:
        db.add(Setting(key=key, value=value))
    else:
        row.value = value
    db.commit()


def workers_online(db: Session) -> int:
    cutoff = datetime.now(UTC) - timedelta(seconds=WORKER_ALIVE_SECONDS)
    n = 0
    for row in db.scalars(select(Setting).where(Setting.key.startswith(WORKER_KEY))):
        try:
            if datetime.fromisoformat(row.value["ts"]) >= cutoff:
                n += 1
        except (TypeError, KeyError, ValueError):
            continue
    return n


def queue_position(db: Session, job: Job) -> int | None:
    """1-based position among queued jobs that are ready to run, or None if the job is not waiting."""
    if job.status != JobStatus.queued:
        return None
    ahead = db.scalar(text("""
        SELECT count(*) FROM jobs
        WHERE status = 'queued' AND (run_after IS NULL OR run_after <= now()) AND id <> :id
          AND (priority < :p OR (priority = :p AND created_at < :c))"""),
        {"id": job.id, "p": job.priority, "c": job.created_at})
    return int(ahead or 0) + 1


def enqueue(db: Session, kind: str, *, project: Project | None = None, user_id: str | None = None,
            payload: dict | None = None, priority: int = 100) -> Job:
    job = Job(kind=kind, project_id=project.id if project else None, user_id=user_id, payload=payload or {},
              priority=priority, status=JobStatus.queued)
    if project is not None and kind in PROJECT_JOBS:
        active = db.scalar(select(Job).where(Job.project_id == project.id,
                                             Job.status.in_([JobStatus.queued, JobStatus.running])))
        if active:
            raise ValueError(f"Project heeft al een actieve taak ({active.kind}, {active.status})")
        est = estimate_project(db, project)["total"]
        job.cost_estimate = est
        ok, reason = check_budget(db, project, est)
        if not ok:
            job.status = JobStatus.awaiting_approval
            job.error = reason
    db.add(job)
    db.commit()
    return job


def claim(db: Session, worker_id: str) -> Job | None:
    row = db.execute(text("""
        UPDATE jobs SET status = 'running', worker_id = :w, heartbeat_at = now(),
               started_at = COALESCE(started_at, now()), attempts = attempts + 1, updated_at = now()
        WHERE id = (
            SELECT id FROM jobs
            WHERE status = 'queued' AND (run_after IS NULL OR run_after <= now())
            ORDER BY priority, created_at
            FOR UPDATE SKIP LOCKED
            LIMIT 1)
        RETURNING id"""), {"w": worker_id}).first()
    db.commit()
    return db.get(Job, row[0]) if row else None


def requeue_stale(db: Session) -> int:
    cutoff = datetime.now(UTC) - timedelta(seconds=get_settings().worker_stale_seconds)
    res = db.execute(update(Job).where(Job.status == JobStatus.running, Job.heartbeat_at < cutoff)
                     .values(status=JobStatus.queued, worker_id=None, error="Worker gestopt; taak wordt hervat"))
    db.commit()
    return res.rowcount or 0


async def execute(db: Session, job: Job) -> None:
    ctx = JobContext(db, job)
    try:
        if job.kind == "model_install":
            model = db.get(AIModel, job.payload["model_id"])
            provider = db.get(Provider, model.provider_id)
            model.install_state = "installing"
            db.commit()
            ctx.log(f"Model {model.model_ref} installeren via {provider.name}")
            await instantiate(db, provider, model).install_model(model.model_ref)
            model.install_state = "installed"
        else:
            project = db.get(Project, job.project_id)
            if project is None:
                raise ProviderError("Project bestaat niet meer", retryable=False)
            await HANDLERS[job.kind](ctx, project)
        job.status, job.error, job.progress = JobStatus.succeeded, None, 1.0
    except Cancelled:
        job.status = JobStatus.cancelled
        ctx.log("Taak geannuleerd door gebruiker", "warning")
    except Exception as e:  # noqa: BLE001
        db.rollback()
        retryable = getattr(e, "retryable", True)
        job.error = f"{type(e).__name__}: {e}"[:4000]
        ctx.log(f"Fout: {job.error}\n{traceback.format_exc()[-2500:]}", "error")
        if retryable and job.attempts < job.max_attempts:
            job.status = JobStatus.queued
            job.run_after = datetime.now(UTC) + timedelta(seconds=30 * 2 ** (job.attempts - 1))
            ctx.log(f"Nieuwe poging {job.attempts + 1}/{job.max_attempts} gepland", "warning")
        else:
            job.status = JobStatus.failed
            if job.kind == "model_install":
                m = db.get(AIModel, job.payload.get("model_id"))
                if m:
                    m.install_state = "failed"
            elif job.project_id:
                p = db.get(Project, job.project_id)
                if p:
                    p.status = "failed"
    finally:
        if job.status != JobStatus.queued:
            job.finished_at = datetime.now(UTC)
        job.worker_id = None if job.status != JobStatus.running else job.worker_id
        db.commit()


async def heartbeat_loop(job_id: str, stop: asyncio.Event, worker_id: str = "") -> None:
    while not stop.is_set():
        try:
            await asyncio.wait_for(stop.wait(), timeout=15)
        except TimeoutError:
            with session_factory()() as db:
                db.execute(update(Job).where(Job.id == job_id).values(heartbeat_at=datetime.now(UTC)))
                db.commit()
                if worker_id:
                    mark_alive(db, worker_id, job_id)


async def run_one(worker_id: str) -> bool:
    with session_factory()() as db:
        job = claim(db, worker_id)
        if not job:
            return False
        log.info("Job %s (%s) claimed", job.id, job.kind)
        stop = asyncio.Event()
        mark_alive(db, worker_id, job.id)
        hb = asyncio.create_task(heartbeat_loop(job.id, stop, worker_id))
        try:
            await execute(db, job)
        finally:
            stop.set()
            await hb
        log.info("Job %s finished: %s", job.id, job.status)
        return True


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    from app.bootstrap import init_app_state

    init_app_state()
    logging.getLogger("avs").setLevel(logging.INFO)  # migrations load alembic.ini, which sets root to WARN
    worker_id = f"{socket.gethostname()}:{os.getpid()}"
    stopping = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stopping.set)
        except NotImplementedError:  # Windows
            pass
    log.info("Worker %s started", worker_id)
    poll = get_settings().worker_poll_seconds
    while not stopping.is_set():
        with session_factory()() as db:
            mark_alive(db, worker_id)
            n = requeue_stale(db)
            if n:
                log.warning("Re-queued %d stale job(s)", n)
        worked = await run_one(worker_id)
        if not worked:
            try:
                await asyncio.wait_for(stopping.wait(), timeout=poll)
            except TimeoutError:
                pass
    with session_factory()() as db:
        row = db.get(Setting, WORKER_KEY + worker_id)
        if row is not None:
            db.delete(row)
            db.commit()
    log.info("Worker stopped")


if __name__ == "__main__":
    asyncio.run(main())
