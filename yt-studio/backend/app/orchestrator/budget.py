"""Kostenbewaking: projectbudget, goedgekeurd budget en maandlimiet."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Approval, CostEntry, Project


class BudgetExceeded(Exception):
    pass


def month_spent(db: Session) -> float:
    now = datetime.now(timezone.utc)
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return float(db.query(func.coalesce(func.sum(CostEntry.cost_usd), 0.0)).filter(CostEntry.created_at >= start)
                 .scalar() or 0.0)


def check_monthly(db: Session, estimate: float) -> None:
    limit = get_settings().monthly_budget_usd
    spent = month_spent(db)
    if spent + estimate > limit:
        raise BudgetExceeded(f"Maandbudget bereikt: ${spent:.2f} besteed + ${estimate:.2f} geschat > ${limit:.2f}. "
                             "Verhoog MONTHLY_BUDGET_USD of wacht tot volgende maand.")


def needs_cost_approval(project: Project, estimate: float) -> bool:
    """Elke betaalde stap moet binnen het door de gebruiker goedgekeurde budget vallen."""
    return estimate > 0 and project.spent_usd + estimate > project.approved_budget_usd + 1e-9


def pending_cost_approval(db: Session, project: Project, run_id: int) -> Approval | None:
    return db.query(Approval).filter_by(project_id=project.id, run_id=run_id, kind="cost", status="pending").first()


def request_cost_approval(db: Session, project: Project, run_id: int, amount: float, breakdown: dict) -> Approval:
    existing = pending_cost_approval(db, project, run_id)
    if existing:
        return existing
    a = Approval(project_id=project.id, run_id=run_id, kind="cost", amount_usd=round(amount, 4),
                 payload={"breakdown": breakdown, "spent_usd": project.spent_usd,
                          "approved_budget_usd": project.approved_budget_usd, "project_cap_usd": project.budget_usd})
    db.add(a)
    db.commit()
    return a
