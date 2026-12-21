# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Eenvoudige taakplanner (asyncio) voor back-ups, herinneringen, bewaartermijnen en wachtrijen."""
import asyncio
import logging
from datetime import datetime
from typing import Callable

log = logging.getLogger("clean.scheduler")


class Job:
    def __init__(self, name: str, func: Callable[[], None], every_seconds: int | None = None, at_hour: int | None = None):
        self.name, self.func, self.every, self.at_hour = name, func, every_seconds, at_hour
        self.last_run: datetime | None = None
        self.last_error: str | None = None


class Scheduler:
    def __init__(self):
        self.jobs: list[Job] = []
        self.task: asyncio.Task | None = None

    def every(self, seconds: int, name: str):
        def deco(f):
            self.jobs.append(Job(name, f, every_seconds=seconds))
            return f
        return deco

    def daily(self, hour: int, name: str):
        def deco(f):
            self.jobs.append(Job(name, f, at_hour=hour))
            return f
        return deco

    def _due(self, job: Job, now: datetime) -> bool:
        if job.every:
            return job.last_run is None or (now - job.last_run).total_seconds() >= job.every
        return now.hour == job.at_hour and (job.last_run is None or job.last_run.date() != now.date())

    async def run_job(self, job: Job):
        job.last_run = datetime.now()
        try:
            await asyncio.to_thread(job.func)
            job.last_error = None
        except Exception as e:  # noqa: BLE001
            job.last_error = str(e)[:500]
            log.exception("Taak %s mislukt", job.name)

    async def loop(self):
        while True:
            now = datetime.now()
            for job in self.jobs:
                if self._due(job, now):
                    await self.run_job(job)
            await asyncio.sleep(20)

    def start(self):
        if not self.task:
            self.task = asyncio.create_task(self.loop())

    async def stop(self):
        if self.task:
            self.task.cancel()
            self.task = None

    def status(self):
        return [{"naam": j.name, "laatst": j.last_run.isoformat() if j.last_run else None, "fout": j.last_error}
                for j in self.jobs]


scheduler = Scheduler()
