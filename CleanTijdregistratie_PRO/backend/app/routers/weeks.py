"""Weekbriefjes: opbouw, PDF/Excel, ondertekening, goedkeuring en (alleen op verzoek van de beheerder) verzenden."""
import base64
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import calc
from ..config import SETTINGS_DEFAULTS
from ..core import reports as R
from ..core.audit import get_setting, log
from ..core.crypto import load_bytes
from ..core.db import TZ, get_db, now
from ..core.files import save_bytes
from ..core.models import OutgoingMail, StoredFile, User
from ..core.security import has_perm, require
from ..models import Employee, TimeEntry, WeekSheet
from ..services import compute, emp_or_404, notify

router = APIRouter(prefix="/api/weeks", tags=["weekbriefjes"])
DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"]


def week_range(year: int, week: int) -> tuple[date, date]:
    try:
        s = date.fromisocalendar(year, week, 1)
    except ValueError:
        raise HTTPException(400, "Ongeldige week")
    return s, s + timedelta(days=6)


def sheet_payload(db: Session, emp: Employee, year: int, week: int, with_pay: bool) -> dict:
    s, e = week_range(year, week)
    rows = compute(db, s, e, employee_id=emp.id, statuses=("afgerond", "goedgekeurd", "ingediend", "actief"))
    if not with_pay:
        for r in rows:
            for k in ("uurloon", "loon_basis", "toeslagen", "kosten_totaal"):
                r.pop(k, None)
    ws = db.query(WeekSheet).filter_by(employee_id=emp.id, year=year, week=week).first()
    for r in rows:
        d = date.fromisoformat(r["datum"])
        r["dag"] = DAGEN[d.weekday()]
    tot = calc.totals([r for r in rows if r["status"] != "ingediend"])
    return {"medewerker": {"id": emp.id, "naam": emp.name, "personeelsnummer": emp.personnel_number},
            "jaar": year, "week": week, "van": s.isoformat(), "tot": e.isoformat(),
            "regels": rows, "totaal": tot if with_pay else {k: v for k, v in tot.items() if k not in ("loon_basis", "toeslagen", "kosten_totaal")},
            "klanten": sorted({r["klant"] for r in rows}),
            "status": ws.status if ws else "open", "id": ws.id if ws else None, "opmerkingen": ws.remarks if ws else "",
            "ondertekend_op": ws.employee_signed_at.isoformat() if ws and ws.employee_signed_at else None,
            "goedgekeurd_door": ws.manager_name if ws else "", "goedgekeurd_op": ws.manager_signed_at.isoformat() if ws and ws.manager_signed_at else None,
            "afkeurreden": ws.reject_reason if ws else "", "wacht_op_goedkeuring_handmatig": sum(1 for r in rows if r["status"] == "ingediend")}


COLS = [R.Col("dag", "Dag", width=19), R.Col("datum", "Datum", "date", width=19), R.Col("klant", "Klant"), R.Col("object", "Object"),
        R.Col("start", "Begin", "time", width=13), R.Col("eind", "Eind", "time", width=13), R.Col("pauze_min", "Pauze (min)", "int", True, 16),
        R.Col("uren", "Uren", "hours", True, 14), R.Col("overuren", "Overuren", "hours", True, 15), R.Col("opmerkingen", "Opmerkingen")]


def build_report(db: Session, emp: Employee, year: int, week: int) -> R.Report:
    p = sheet_payload(db, emp, year, week, with_pay=False)
    ws = db.query(WeekSheet).filter_by(employee_id=emp.id, year=year, week=week).first()
    rows = [r for r in p["regels"] if r["status"] != "ingediend"]
    t = p["totaal"]
    kv = R.KeyValues("Samenvatting", [
        ("Medewerker", f"{emp.name} ({emp.personnel_number})"), ("Week", f"{week} - {year} ({R.fmt_cell(p['van'], 'date')} t/m {R.fmt_cell(p['tot'], 'date')})"),
        ("Klanten", ", ".join(p["klanten"]) or "-"), ("Totaal uren", R.fmt_hours(t["uren"])),
        ("Waarvan zaterdag / zondag / feestdag", f"{R.fmt_hours(t['uren_zaterdag'])} / {R.fmt_hours(t['uren_zondag'])} / {R.fmt_hours(t['uren_feestdag'])}"),
        ("Nachturen", R.fmt_hours(t["uren_nacht"])), ("Overuren", R.fmt_hours(t["overuren"])), ("Status", p["status"]),
    ])
    sections = [kv, R.Table("Dagelijkse tijden", COLS, rows, sheet="Weekbriefje")]
    if ws and ws.remarks:
        sections.append(R.Text(f"<b>Opmerkingen medewerker:</b> {ws.remarks}"))
    rep = R.Report(f"Weekbriefje week {week}", f"Week {week} {year}", sections, subject=emp.name,
                   signatures=[f"Medewerker: {emp.name}", f"Leidinggevende: {ws.manager_name if ws and ws.manager_name else ''}"])
    # handtekeningen als afbeeldingen meesturen
    if ws:
        for fid, label in ((ws.employee_signature_id, "Handtekening medewerker"), (ws.manager_signature_id, "Handtekening leidinggevende")):
            f = db.get(StoredFile, fid) if fid else None
            if f:
                rep.photos.append((f"{label} ({f.created_at.astimezone(TZ):%d-%m-%Y %H:%M})", load_bytes(f.path)))
    return rep


@router.get("")
def overview(year: int, week: int, user: User = Depends(require("registraties:lezen")), db: Session = Depends(get_db)):
    s, e = week_range(year, week)
    rows = compute(db, s, e)
    per = calc.totals(rows, "employee_id")
    sheets = {w.employee_id: w for w in db.query(WeekSheet).filter_by(year=year, week=week)}
    out = []
    for emp in db.query(Employee).filter(Employee.active.is_(True)).order_by(Employee.name):
        t = per.get(emp.id)
        ws = sheets.get(emp.id)
        if not t and not ws:
            continue
        out.append({"employee_id": emp.id, "naam": emp.name, "personeelsnummer": emp.personnel_number,
                    "uren": t["uren"] if t else 0, "overuren": t["overuren"] if t else 0, "status": ws.status if ws else "open",
                    "id": ws.id if ws else None, "mail_id": ws.mail_id if ws else None})
    return out


@router.get("/{eid}/{year}/{week}")
def one(eid: int, year: int, week: int, user: User = Depends(require("registraties:lezen")), db: Session = Depends(get_db)):
    return sheet_payload(db, emp_or_404(db, eid), year, week, with_pay=has_perm(user, "loon:lezen"))


def _can_export(user: User, emp_id: int) -> bool:
    return has_perm(user, "registraties:lezen") or (user.person_id == emp_id and has_perm(user, "eigen"))


@router.get("/{eid}/{year}/{week}/pdf")
def pdf(eid: int, year: int, week: int, user: User = Depends(require("registraties:lezen", )), db: Session = Depends(get_db)):
    emp = emp_or_404(db, eid)
    return Response(R.to_pdf(build_report(db, emp, year, week)), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="weekbriefje-{emp.personnel_number}-{year}-{week}.pdf"'})


@router.get("/{eid}/{year}/{week}/xlsx")
def xlsx(eid: int, year: int, week: int, user: User = Depends(require("registraties:lezen")), db: Session = Depends(get_db)):
    emp = emp_or_404(db, eid)
    return Response(R.to_xlsx(build_report(db, emp, year, week)),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="weekbriefje-{emp.personnel_number}-{year}-{week}.xlsx"'})


class Approve(BaseModel):
    signature_png_b64: str | None = Field(None, max_length=600_000)
    approve: bool = True
    reason: str = ""


@router.post("/{eid}/{year}/{week}/decide")
def decide(eid: int, year: int, week: int, body: Approve, user: User = Depends(require("goedkeuren")), db: Session = Depends(get_db)):
    emp = emp_or_404(db, eid)
    ws = db.query(WeekSheet).filter_by(employee_id=eid, year=year, week=week).first()
    cfg = get_setting(db, "urenbriefjes", SETTINGS_DEFAULTS["urenbriefjes"])
    if not ws:
        if cfg.get("handtekening_medewerker_verplicht", True):
            raise HTTPException(409, "De medewerker heeft dit weekbriefje nog niet ondertekend")
        ws = WeekSheet(employee_id=eid, year=year, week=week, status="ondertekend")
        db.add(ws)
        db.flush()
    if ws.status not in ("ondertekend", "open"):
        raise HTTPException(409, f"Weekbriefje is {ws.status}")
    if ws.status == "open" and cfg.get("handtekening_medewerker_verplicht", True):
        raise HTTPException(409, "De medewerker heeft dit weekbriefje nog niet ondertekend")
    s, e = week_range(year, week)
    entries = db.query(TimeEntry).filter(TimeEntry.employee_id == eid, TimeEntry.work_date >= s, TimeEntry.work_date <= e).all()
    if not body.approve:
        ws.status, ws.reject_reason = "afgekeurd", body.reason[:1000] or "Geen reden opgegeven"
        db.commit()
        log(db, user.email, "weekbriefje_afgekeurd", "week_sheet", ws.id, after={"reden": ws.reject_reason})
        notify(db, f"Weekbriefje week {week} afgekeurd", ws.reject_reason, employee_id=eid, link=f"/app/week/{year}/{week}")
        return sheet_payload(db, emp, year, week, True)
    if any(x.end_at is None for x in entries):
        raise HTTPException(409, "Er loopt nog een registratie in deze week")
    if any(x.status == "ingediend" for x in entries):
        raise HTTPException(409, "Beoordeel eerst de handmatige uren van deze week")
    if cfg.get("handtekening_leidinggevende_verplicht", True) and not body.signature_png_b64:
        raise HTTPException(400, "Zet uw handtekening om goed te keuren")
    if body.signature_png_b64:
        f = save_bytes(db, base64.b64decode(body.signature_png_b64.split(",")[-1]), f"handtekening-lg-{year}-{week}-{eid}.png",
                       "week_sheet", ws.id, "handtekening_leidinggevende", user.email, "image/png", commit=False)
        ws.manager_signature_id = f.id
    for x in entries:
        if x.status == "afgerond":
            x.status, x.approved_by, x.approved_at = "goedgekeurd", user.email, now()
    ws.status, ws.manager_name, ws.manager_signed_at, ws.reject_reason = "goedgekeurd", user.name, now(), ""
    db.flush()
    ws.totals = sheet_payload(db, emp, year, week, True)["totaal"]
    db.commit()
    log(db, user.email, "weekbriefje_goedgekeurd", "week_sheet", ws.id, after=ws.totals)
    notify(db, f"Weekbriefje week {week} goedgekeurd", employee_id=eid, link=f"/app/week/{year}/{week}")
    return sheet_payload(db, emp, year, week, True)


@router.post("/{eid}/{year}/{week}/prepare-mail")
def prepare_mail(eid: int, year: int, week: int, user: User = Depends(require("mail")), db: Session = Depends(get_db)):
    """Maakt een concept-e-mail met PDF en Excel naar het ingestelde adres (standaard uren@...).
    Verzenden gebeurt pas als de beheerder in 'Uitgaande e-mail' op Verzenden drukt."""
    emp = emp_or_404(db, eid)
    ws = db.query(WeekSheet).filter_by(employee_id=eid, year=year, week=week).first()
    if not ws or ws.status not in ("goedgekeurd", "verzonden"):
        raise HTTPException(409, "Alleen goedgekeurde weekbriefjes kunnen worden verzonden")
    cfg = get_setting(db, "urenbriefjes", SETTINGS_DEFAULTS["urenbriefjes"])
    rep = build_report(db, emp, year, week)
    base = f"weekbriefje-{emp.personnel_number}-{year}-{week:02d}"
    fp = save_bytes(db, R.to_pdf(rep), base + ".pdf", "week_sheet", ws.id, "export", user.email, "application/pdf", commit=False)
    fx = save_bytes(db, R.to_xlsx(rep), base + ".xlsx", "week_sheet", ws.id, "export", user.email, commit=False)
    m = OutgoingMail(to=cfg.get("ontvanger") or "uren@cleanschoonmaakbedrijf.nl",
                     subject=f"Weekbriefje {emp.name} ({emp.personnel_number}) week {week}-{year}",
                     body=f"Bijgaand het goedgekeurde weekbriefje van {emp.name}, week {week} {year}.\n"
                          f"Totaal: {R.fmt_hours(ws.totals.get('uren', 0))} uur.\nGoedgekeurd door {ws.manager_name}.\n",
                     attachments=[{"filename": fp.filename, "file_id": fp.id}, {"filename": fx.filename, "file_id": fx.id}],
                     ref=f"weekbriefje:{ws.id}", created_by=user.email)
    db.add(m)
    db.flush()
    ws.mail_id = m.id
    db.commit()
    log(db, user.email, "weekbriefje_mail_klaargezet", "week_sheet", ws.id, after={"mail_id": m.id, "aan": m.to})
    return m.to_dict()
