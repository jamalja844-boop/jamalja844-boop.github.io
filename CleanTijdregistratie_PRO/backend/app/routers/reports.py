"""Rapportages (PDF/XLSX/CSV) en looneexport per 4-weken- of maandperiode."""
import csv
import io
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import calc
from ..core import reports as R
from ..core.audit import log
from ..core.db import get_db
from ..core.models import User
from ..core.periods import period_range
from ..core.security import has_perm, require
from ..models import Employee, PayrollRun, Shift
from ..services import compute

router = APIRouter(prefix="/api/reports", tags=["rapportages"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

ENTRY_COLS = [R.Col("datum", "Datum", "date", width=17), R.Col("week", "Wk", "int", width=8), R.Col("medewerker", "Medewerker"),
              R.Col("personeelsnummer", "Pers.nr", width=14), R.Col("klant", "Klant"), R.Col("object", "Object"),
              R.Col("gepland_start", "Gepl. begin", width=13), R.Col("start", "Begin", "time", width=11),
              R.Col("eind", "Eind", "time", width=11), R.Col("pauze_min", "Pauze", "int", True, 11),
              R.Col("uren", "Uren", "hours", True, 12), R.Col("overuren", "Overuren", "hours", True, 13),
              R.Col("status", "Status", width=17)]
PAY_COLS = [R.Col("personeelsnummer", "Pers.nr", width=14), R.Col("medewerker", "Medewerker"),
            R.Col("uren", "Uren totaal", "num", True), R.Col("uren_normaal", "Werkdag", "num", True),
            R.Col("uren_zaterdag", "Zaterdag", "num", True), R.Col("uren_zondag", "Zondag", "num", True),
            R.Col("uren_feestdag", "Feestdag", "num", True), R.Col("uren_nacht", "Nacht", "num", True),
            R.Col("overuren", "Overuren", "num", True), R.Col("loon_basis", "Basisloon", "money", True),
            R.Col("toeslagen", "Toeslagen", "money", True), R.Col("reis_km", "Reis km", "km", True),
            R.Col("reiskosten", "Reiskosten", "money", True), R.Col("kosten_totaal", "Totaal", "money", True)]


def _period(kind: str, ref: date | None, start: date | None, end: date | None):
    try:
        return period_range(kind, ref or date.today(), start, end)
    except ValueError as e:
        raise HTTPException(400, str(e))


def payroll_rows(rows: list[dict]) -> list[dict]:
    per = calc.totals(rows, "employee_id")
    names = {r["employee_id"]: (r["medewerker"], r["personeelsnummer"]) for r in rows}
    return [{"employee_id": k, "medewerker": names[k][0], "personeelsnummer": names[k][1], **v}
            for k, v in sorted(per.items(), key=lambda kv: names[kv[0]][0])]


def build(db: Session, kind: str, s: date, e: date, label: str, employee_id: int | None, customer_id: int | None, pay: bool) -> R.Report:
    rows = [r for r in compute(db, s, e, employee_id=employee_id, customer_id=customer_id,
                               statuses=("afgerond", "goedgekeurd")) if not r["lopend"]]
    tot = calc.totals(rows)
    shifts = db.query(Shift).filter(Shift.date >= s, Shift.date <= e, Shift.status == "gepubliceerd")
    if employee_id:
        shifts = shifts.filter(Shift.employee_id == employee_id)
    planned = calc.q2(sum(calc.planned_minutes(x) for x in shifts) / 60)
    kv = [("Periode", label), ("Registraties", str(tot["registraties"])), ("Gewerkte uren", R.fmt_hours(tot["uren"])),
          ("Geplande uren", R.fmt_hours(planned)), ("Verschil gepland/werkelijk", R.fmt_hours(tot["uren"] - planned)),
          ("Overuren", R.fmt_hours(tot["overuren"])), ("Weekend-/feestdaguren", R.fmt_hours(tot["uren_zaterdag"] + tot["uren_zondag"] + tot["uren_feestdag"]))]
    if pay:
        kv += [("Loonkosten (basis + toeslagen + reiskosten)", R.fmt_money(tot["kosten_totaal"]))]
    per_cust = calc.totals(rows, "klant")
    per_emp = payroll_rows(rows)
    cust_rows = [{"klant": k, "uren": v["uren"], "registraties": v["registraties"], "kosten_totaal": v["kosten_totaal"]} for k, v in sorted(per_cust.items())]
    cust_cols = [R.Col("klant", "Klant"), R.Col("registraties", "Registraties", "int", True), R.Col("uren", "Uren", "num", True)]
    if pay:
        cust_cols.append(R.Col("kosten_totaal", "Loonkosten", "money", True))
    emp_cols = PAY_COLS if pay else [c for c in PAY_COLS if c.kind != "money"]
    sections = [R.KeyValues("Samenvatting", kv),
                R.Chart("Uren per medewerker", [r["medewerker"] for r in per_emp], [("Uren", [r["uren"] for r in per_emp])], "uur"),
                R.Table("Per medewerker", emp_cols, per_emp, sheet="Per medewerker"),
                R.Table("Per klant", cust_cols, cust_rows, sheet="Per klant"),
                R.Table("Alle registraties", ENTRY_COLS, rows, sheet="Registraties",
                        note="Alleen afgeronde en goedgekeurde registraties. Uren in uren:minuten (PDF) of decimaal (Excel).")]
    return R.Report("Urenrapportage", label, sections, landscape=True, signatures=["Opgesteld door", "Gecontroleerd door"])


@router.get("/hours")
def hours_report(kind: str = "week", ref: date | None = None, start: date | None = None, end: date | None = None,
                 employee_id: int | None = None, customer_id: int | None = None, format: str = "pdf",
                 user: User = Depends(require("rapporten")), db: Session = Depends(get_db)):
    s, e, label = _period(kind, ref, start, end)
    pay = has_perm(user, "loon:lezen")
    rep = build(db, kind, s, e, label, employee_id, customer_id, pay)
    log(db, user.email, "rapport_gemaakt", "report", "uren", after={"periode": label, "formaat": format})
    name = f"urenrapportage-{s}-{e}"
    if format == "xlsx":
        return Response(R.to_xlsx(rep), media_type=XLSX, headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'})
    if format == "json":
        t = next(x for x in rep.sections if isinstance(x, R.Table) and x.title == "Alle registraties")
        return {"periode": label, "totaal": t.totals(), "regels": len(t.rows)}
    return Response(R.to_pdf(rep), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{name}.pdf"'})


@router.get("/payroll")
def payroll(kind: str = "4weken", ref: date | None = None, start: date | None = None, end: date | None = None,
            format: str = "json", user: User = Depends(require("loon:lezen")), db: Session = Depends(get_db)):
    if kind not in ("4weken", "maand", "aangepast"):
        raise HTTPException(400, "Loonperiode is 4weken, maand of aangepast")
    s, e, label = _period(kind, ref, start, end)
    rows = [r for r in compute(db, s, e, statuses=("goedgekeurd", "afgerond")) if not r["lopend"]]
    not_approved = sum(1 for r in rows if r["status"] != "goedgekeurd")
    pr = payroll_rows(rows)
    run = db.query(PayrollRun).filter_by(date_from=s, date_to=e, status="vastgesteld").first()
    if format == "csv":
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=";")
        w.writerow([c.label for c in PAY_COLS])
        for r in pr:
            w.writerow([str(r.get(c.key, "")).replace(".", ",") if c.kind != "text" else r.get(c.key, "") for c in PAY_COLS])
        log(db, user.email, "looneexport", "payroll", label, after={"formaat": "csv"})
        return Response("\ufeff" + buf.getvalue(), media_type="text/csv",
                        headers={"Content-Disposition": f'attachment; filename="looneexport-{s}-{e}.csv"'})
    if format in ("xlsx", "pdf"):
        rep = R.Report("Looneexport", label, [
            R.KeyValues("Samenvatting", [("Periode", label), ("Medewerkers", str(len(pr))),
                                         ("Nog niet goedgekeurd", str(not_approved)),
                                         ("Status", "vastgesteld" if run else "voorlopig")]),
            R.Table("Looncomponenten per medewerker", PAY_COLS, pr, sheet="Loon")], landscape=True,
            signatures=["Leidinggevende", "Loonadministratie"])
        log(db, user.email, "looneexport", "payroll", label, after={"formaat": format})
        if format == "xlsx":
            return Response(R.to_xlsx(rep), media_type=XLSX, headers={"Content-Disposition": f'attachment; filename="looneexport-{s}-{e}.xlsx"'})
        return Response(R.to_pdf(rep), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="looneexport-{s}-{e}.pdf"'})
    return {"periode": label, "van": s.isoformat(), "tot": e.isoformat(), "regels": pr, "totaal": calc.totals(rows),
            "niet_goedgekeurd": not_approved, "vastgesteld": run.to_dict() if run else None}


class RunIn(BaseModel):
    kind: str
    ref: date


@router.post("/payroll/close")
def close_period(body: RunIn, user: User = Depends(require("loon")), db: Session = Depends(get_db)):
    """Periode vaststellen: alleen als alles goedgekeurd is. Daarna zijn correcties in deze periode geblokkeerd."""
    s, e, label = _period(body.kind, body.ref, None, None)
    if db.query(PayrollRun).filter(PayrollRun.date_from <= e, PayrollRun.date_to >= s, PayrollRun.status == "vastgesteld").first():
        raise HTTPException(409, "Deze periode (of een deel ervan) is al vastgesteld")
    rows = compute(db, s, e)
    open_ = [r for r in rows if r["status"] != "goedgekeurd"]
    if open_:
        raise HTTPException(409, f"{len(open_)} registratie(s) in deze periode zijn nog niet goedgekeurd")
    run = PayrollRun(kind=body.kind, label=label, date_from=s, date_to=e, totals=calc.totals(rows), created_by=user.email)
    db.add(run)
    db.commit()
    log(db, user.email, "loonperiode_vastgesteld", "payroll", run.id, after=run.totals)
    return run.to_dict()


@router.post("/payroll/{rid}/reopen")
def reopen(rid: int, reason: str, user: User = Depends(require("loon")), db: Session = Depends(get_db)):
    if user.role not in ("eigenaar", "administrator"):
        raise HTTPException(403, "Alleen eigenaar of administrator")
    run = db.get(PayrollRun, rid)
    if not run:
        raise HTTPException(404, "Niet gevonden")
    run.status = "heropend"
    db.commit()
    log(db, user.email, "loonperiode_heropend", "payroll", rid, after={"reden": reason}, level="waarschuwing")
    return run.to_dict()


@router.get("/payroll/runs")
def runs(user: User = Depends(require("loon:lezen")), db: Session = Depends(get_db)):
    return [r.to_dict() for r in db.query(PayrollRun).order_by(PayrollRun.date_from.desc())]
