"""Taakwachtrij: Redis + RQ in productie; optioneel inline (thread) voor ontwikkeling."""
from __future__ import annotations

import threading

from ..config import get_settings


def enqueue_run(run_id: int) -> str:
    settings = get_settings()
    if settings.run_jobs_inline:
        from .engine import run_pipeline
        threading.Thread(target=run_pipeline, args=(run_id,), daemon=True).start()
        return "inline"
    from redis import Redis
    from rq import Queue, Retry

    q = Queue("studio", connection=Redis.from_url(settings.redis_url))
    job = q.enqueue("app.orchestrator.engine.run_pipeline", run_id, job_timeout=4 * 3600,
                    retry=Retry(max=2, interval=[30, 120]), job_id=None)
    return job.id


def queue_health() -> dict:
    settings = get_settings()
    if settings.run_jobs_inline:
        return {"mode": "inline", "ok": True}
    try:
        from redis import Redis
        from rq import Queue, Worker

        conn = Redis.from_url(settings.redis_url, socket_connect_timeout=2)
        conn.ping()
        return {"mode": "redis", "ok": True, "queued": len(Queue("studio", connection=conn)),
                "workers": len(Worker.all(connection=conn))}
    except Exception as exc:  # noqa: BLE001
        return {"mode": "redis", "ok": False, "detail": str(exc)[:200]}
