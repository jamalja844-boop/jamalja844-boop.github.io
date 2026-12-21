"""Rapportage verzendcijfers (PDF en Excel) met exact dezelfde getallen als het dashboard (stats.period_stats)."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..core import reports as R
from ..core.audit import log
from ..core.db import get_db, today
from ..core.models import User
from ..core.periods import period_range
from ..core.security import require
from ..stats import KINDS, LABELS, period_stats

router = APIRouter(prefix="/api/reports", tags=["rapportages"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _cols(first: R.Col):
    return [first] + [R.Col(k, LABELS[k], "int", True, 22) for k in KINDS]


def build(db: Session, s: date, e: date, label: str) -> tuple[R.Report, dict]:
    st = period_stats(db, s, e)
    rep = R.Report("Verzendrapport e-mail", label, landscape=True, subject="CLEAN SMTP PRO")
    rep.sections.append(R.KeyValues("Totalen", [(LABELS[k], R.fmt_num(st["totaal"][k], 0)) for k in KINDS]))
    rep.sections.append(R.Text("Alle cijfers zijn werkelijke gebeurtenissen: 'Verzonden' betekent geaccepteerd door de SMTP-server. "
                               "Open-, klik- en spamcijfers worden niet gemeten en daarom niet getoond."))
    rep.sections.append(R.Chart("Verzonden per dag", [d["datum"][5:] for d in st["per_dag"]],
                                [("Verzonden", [d["verzonden"] for d in st["per_dag"]]), ("Mislukt", [d["mislukt"] for d in st["per_dag"]])]))
    rep.sections.append(R.Table("Per dag", _cols(R.Col("datum", "Datum", "date", width=24)), st["per_dag"], sheet="Per dag"))
    rep.sections.append(R.Table("Per SMTP-account", _cols(R.Col("account", "Account")), st["per_account"], sheet="Per account"))
    rep.sections.append(R.Table("Per campagne", _cols(R.Col("campagne", "Campagne")), st["per_campagne"], sheet="Per campagne"))
    rep.signatures = ["Opgesteld door", "Gecontroleerd door"]
    return rep, st


@router.get("/sending")
def sending(kind: str = "maand", ref: date | None = None, start: date | None = None, end: date | None = None, fmt: str = "json",
            user: User = Depends(require("rapporten")), db: Session = Depends(get_db)):
    try:
        s, e, label = period_range(kind, ref or today(), start, end)
    except ValueError as ex:
        raise HTTPException(422, str(ex))
    rep, st = build(db, s, e, label)
    if fmt == "json":
        return {**st, "label": label}
    log(db, user.email, "rapport_gedownload", "rapport", "verzending", after={"periode": label, "formaat": fmt})
    name = f"verzendrapport-{s.isoformat()}-{e.isoformat()}"
    if fmt == "xlsx":
        return Response(R.to_xlsx(rep), media_type=XLSX, headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'})
    if fmt == "pdf":
        return Response(R.to_pdf(rep), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{name}.pdf"'})
    raise HTTPException(422, "Formaat pdf, xlsx of json")
