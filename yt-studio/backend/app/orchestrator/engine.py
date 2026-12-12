"""AI Orchestrator: voert de agent-pipeline uit met voortgang, retries, kostenbewaking en goedkeuringen.

Een run is hervatbaar: voltooide stappen worden overgeslagen. Na een goedkeuring wordt de run opnieuw
ingepland en gaat hij verder bij de eerste niet-voltooide stap.
"""
from __future__ import annotations

import logging
import time
import traceback

from sqlalchemy import update

from ..agents import AGENTS, pipeline_for
from ..agents.base import AgentContext, AwaitingApproval, SkipStep
from ..config import get_settings
from ..db import SessionLocal, utcnow
from ..models import Project, Run, RunEvent, Step
from ..providers.base import ProviderError
from . import budget

log = logging.getLogger("studio.orchestrator")
RESUMABLE = ("queued", "awaiting_approval", "failed")


def create_run(db, project: Project) -> Run:
    run = Run(project_id=project.id, status="queued")
    db.add(run)
    db.flush()
    for i, agent in enumerate(pipeline_for(project.agents_enabled)):
        db.add(Step(run_id=run.id, agent=agent.key, order=i))
    project.status = "queued"
    db.commit()
    db.refresh(run)
    return run


def _event(db, run: Run, level: str, message: str, agent: str | None = None, data: dict | None = None) -> None:
    db.add(RunEvent(run_id=run.id, level=level, agent=agent, message=message, data=data or {}))
    db.commit()
    getattr(log, "warning" if level == "warning" else ("error" if level == "error" else "info"))(
        "run=%s agent=%s %s", run.id, agent, message)


def estimate_remaining(db, run: Run, project: Project, outputs: dict) -> dict:
    """Schat kosten van resterende stappen die nu al te schatten zijn."""
    out = {}
    for st in run.steps:
        if st.status in ("completed", "skipped"):
            continue
        agent = AGENTS[st.agent]
        ctx = AgentContext(db, project, project.channel, run, st, outputs, lambda *a: None)
        try:
            if agent.skip_reason(ctx):
                continue
            out[st.agent] = round(agent.estimate(ctx), 4)
        except (KeyError, ProviderError):
            continue  # afhankelijk van output die nog niet bestaat; wordt later geschat
    return out


def run_pipeline(run_id: int) -> str:
    settings = get_settings()
    db = SessionLocal()
    try:
        # Atomaire claim: voorkomt dat twee workers dezelfde run tegelijk uitvoeren.
        claimed = db.execute(update(Run).where(Run.id == run_id, Run.status.in_(RESUMABLE))
                             .values(status="running", error=None)).rowcount
        db.commit()
        if not claimed:
            return "not-claimed"
        run = db.get(Run, run_id)
        project = run.project
        project.status = "running"
        run.started_at = run.started_at or utcnow()
        db.commit()
        _event(db, run, "info", "Run gestart/hervat")

        outputs = {s.agent: s.output for s in run.steps if s.status == "completed" and s.output}
        steps = sorted(run.steps, key=lambda s: s.order)

        # Kostenschatting vooraf -> één goedkeuring voor de hele run waar mogelijk.
        est = estimate_remaining(db, run, project, outputs)
        total_est = sum(est.values())
        if project.spent_usd + total_est > project.budget_usd + 1e-9:
            return _fail(db, run, project, steps[0], f"Geschatte kosten ${total_est:.2f} overschrijden het "
                         f"projectbudget (${project.budget_usd:.2f}, al besteed ${project.spent_usd:.2f}). "
                         "Verhoog het budget of kies goedkopere modellen.")
        if budget.needs_cost_approval(project, total_est):
            a = budget.request_cost_approval(db, project, run.id, total_est * 1.15, est)
            return _pause(db, run, project, None, f"Goedkeuring nodig voor geschatte kosten ${a.amount_usd:.2f}")

        for idx, step in enumerate(steps):
            db.refresh(run)
            if run.status == "cancelled":
                _event(db, run, "warning", "Run geannuleerd door gebruiker")
                project.status = "cancelled"
                db.commit()
                return "cancelled"
            if step.status in ("completed", "skipped"):
                continue
            agent = AGENTS[step.agent]
            run.current_agent = agent.key
            ctx = AgentContext(db, project, project.channel, run, step, outputs,
                               lambda level, msg, data=None, _a=agent.key: _event(db, run, level, msg, _a, data))
            reason = agent.skip_reason(ctx)
            if reason:
                step.status, step.error, step.finished_at = "skipped", reason, utcnow()
                _event(db, run, "warning", f"Overgeslagen: {reason}", agent.key)
                run.progress = round((idx + 1) / len(steps) * 100, 1)
                db.commit()
                continue

            # Kostenbewaking per stap
            try:
                estimate = agent.estimate(ctx)
            except ProviderError as exc:
                return _fail(db, run, project, step, str(exc))
            try:
                budget.check_monthly(db, estimate)
            except budget.BudgetExceeded as exc:
                return _fail(db, run, project, step, str(exc))
            if project.spent_usd + estimate > project.budget_usd + 1e-9:
                return _fail(db, run, project, step, f"Projectbudget (${project.budget_usd:.2f}) zou worden "
                             f"overschreden door {agent.name} (geschat ${estimate:.2f}).")
            if budget.needs_cost_approval(project, estimate):
                a = budget.request_cost_approval(db, project, run.id, max(estimate * 1.15, 0.01), {agent.key: estimate})
                step.status = "awaiting_approval"
                return _pause(db, run, project, agent.key, f"Kostengoedkeuring nodig: ${a.amount_usd:.2f}")

            step.status, step.started_at, step.error = "running", utcnow(), None
            db.commit()
            _event(db, run, "info", f"{agent.name} gestart (geschat ${estimate:.4f})", agent.key)

            while True:
                step.attempts += 1
                db.commit()
                try:
                    result = agent.run(ctx)
                    break
                except AwaitingApproval as exc:
                    step.status = "awaiting_approval"
                    return _pause(db, run, project, agent.key, str(exc))
                except SkipStep as exc:
                    result = None
                    step.status, step.error = "skipped", str(exc)
                    break
                except ProviderError as exc:
                    db.rollback()
                    if exc.retryable and step.attempts < settings.max_retries:
                        delay = settings.retry_base_delay_seconds * (2 ** (step.attempts - 1))
                        _event(db, run, "warning", f"Fout (poging {step.attempts}), opnieuw over {delay:.0f}s: {exc}",
                               agent.key)
                        time.sleep(delay)
                        continue
                    return _fail(db, run, project, step, str(exc))
                except Exception as exc:  # onverwachte fout: nooit stil falen
                    db.rollback()
                    _event(db, run, "error", "Onverwachte fout", agent.key,
                           {"traceback": traceback.format_exc()[-3000:]})
                    return _fail(db, run, project, step, f"Interne fout: {type(exc).__name__}: {exc}")

            if step.status != "skipped":
                step.status, step.output = "completed", result
                outputs[agent.key] = result
            step.finished_at = utcnow()
            run.progress = round((idx + 1) / len(steps) * 100, 1)
            db.commit()
            _event(db, run, "info", f"{agent.name} voltooid (kosten ${step.cost_usd:.4f})", agent.key)

        run.status, run.current_agent, run.progress, run.finished_at = "completed", None, 100.0, utcnow()
        published = (outputs.get("publishing") or {}).get("published")
        project.status = "published" if published else "completed"
        db.commit()
        _event(db, run, "info", "Run voltooid")
        return "completed"
    finally:
        db.close()


def _pause(db, run: Run, project: Project, agent: str | None, message: str) -> str:
    run.status = "awaiting_approval"
    project.status = "awaiting_approval"
    db.commit()
    _event(db, run, "info", message, agent)
    return "awaiting_approval"


def _fail(db, run: Run, project: Project, step: Step, message: str) -> str:
    step.status, step.error, step.finished_at = "failed", message[:4000], utcnow()
    run.status, run.error, run.finished_at = "failed", message[:4000], utcnow()
    project.status = "failed"
    db.commit()
    _event(db, run, "error", message, step.agent)
    return "failed"


def retry_run(db, run: Run) -> None:
    for s in run.steps:
        if s.status == "failed":
            s.status, s.error, s.attempts = "pending", None, 0
    run.status, run.error, run.finished_at = "queued", None, None
    db.commit()
