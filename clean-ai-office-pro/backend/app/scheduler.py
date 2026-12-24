"""Eigen taakplanner (APScheduler): vaste momenten voor de AI-medewerkers."""
from datetime import timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from .config import settings
from .core import log, today
from .db import SessionLocal

_scheduler: BackgroundScheduler | None = None


def _job(name: str, fn):
    def run():
        db = SessionLocal()
        try:
            fn(db)
            if name != "ai_team":  # draait elke minuut; logt zelf wat er gebeurt
                log(db, "taakplanner", "taak_uitgevoerd", details={"taak": name})
        except Exception as e:  # nooit de planner laten crashen
            db.rollback()
            log(db, "taakplanner", "taak_mislukt", details={"taak": name, "fout": str(e)[:300]}, level="fout")
        finally:
            db.close()
    run.__name__ = name
    return run


def _briefing(db):
    from .services.briefing import run_briefing
    run_briefing(db)


def _backup(db):
    from .services.it import backup
    backup(db)


def _health(db):
    from .services.it import health
    health(db)


def _reminders(db):
    from .services.finance import propose_reminders
    propose_reminders(db)


def _quality(db):
    from .services.quality import due_rechecks
    due_rechecks(db)


def _inbox(db):
    from .integrations import fetch_inbox
    fetch_inbox(db)


def _week_planning(db):
    from .services import planning
    start = planning.week_start(today()) + timedelta(days=7)
    planning.generate(db, start, 7, actor="taakplanner")
    planning.request_finalize(db, start, start + timedelta(days=6), actor="taakplanner")


def _team(db):
    from .services.team import tick
    tick(db)


def _accounting(db):
    from .services.accounting import auto_sync
    auto_sync(db)


JOBS = [
    ("managementoverzicht", _briefing, CronTrigger(hour=settings.briefing_hour, minute=settings.briefing_minute)),
    ("backup", _backup, CronTrigger(hour=2, minute=15)),
    ("systeemcontrole", _health, CronTrigger(minute=5)),
    ("betalingsherinneringen", _reminders, CronTrigger(day_of_week="mon-fri", hour=9, minute=30)),
    ("hercontroles", _quality, CronTrigger(hour=7, minute=30)),
    ("inbox", _inbox, CronTrigger(minute="*/10")),
    ("weekplanning", _week_planning, CronTrigger(day_of_week="thu", hour=10, minute=0)),
    ("boekhoudkoppeling", _accounting, CronTrigger(minute="*/5")),
    ("ai_team", _team, CronTrigger(minute="*")),
]


def start() -> None:
    global _scheduler
    if _scheduler or not settings.enable_scheduler:
        return
    _scheduler = BackgroundScheduler(timezone=settings.timezone)
    for name, fn, trig in JOBS:
        _scheduler.add_job(_job(name, fn), trig, id=name, replace_existing=True, max_instances=1, coalesce=True)
    _scheduler.start()


def stop() -> None:
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None


def scheduler_running() -> bool:
    return bool(_scheduler and _scheduler.running)


def jobs() -> list[dict]:
    if not _scheduler:
        return [{"id": n, "next_run": None} for n, _, _ in JOBS]
    return [{"id": j.id, "next_run": j.next_run_time.isoformat() if j.next_run_time else None} for j in _scheduler.get_jobs()]


def run_now(job_id: str) -> None:
    for name, fn, _ in JOBS:
        if name == job_id:
            _job(name, fn)()
            return
    raise KeyError(job_id)
