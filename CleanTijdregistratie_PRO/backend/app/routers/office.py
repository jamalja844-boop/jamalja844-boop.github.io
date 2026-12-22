"""Kantoor: realtime dashboard, registraties (correctie met reden, goedkeuren), planning, taken, verlof, meldingen."""
from datetime import date, datetime, timedelta
from datetime import date as _date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import calc
from ..core.audit import log
from ..core.db import TZ, get_db, now
from ..core.files import file_response
from ..core.models import StoredFile, User
from ..core.realtime import hub
from ..core.security import has_perm, require
from ..models import Break, EntryChange, Employee, LeaveRequest, Location, Notification, Shift, Task, TimeEntry
from ..services import anomalies, compute, emp_or_404, is_locked, live_board, loc_or_404, notify
from .me import _manual_times, overlaps

router = APIRouter(prefix="/api", tags=["kantoor"])


def _strip_pay(user: User, rows: list[dict]) -> list[dict]:
    if has_perm(user, "loon:lezen"):
        return rows
    for r in rows:
        for k in ("uurloon", "loon_basis", "toeslagen", "kosten_totaal"):
            r.pop(k, None)
    return rows


@router.get("/dashboard/live")
def dashboard_live(user: User = Depends(require("dashboard")), db: Session = Depends(get_db)):
    return live_board(db)


@router.get("/dashboard/summary")
def dashboard_summary(start: date, end: date, user: User = Depends(require("dashboard")), db: Session = Depends(get_db)):
    if (end - start).days > 400:
        raise HTTPException(400, "Periode te lang")
    rows = compute(db, start, end)
    shifts = db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status == "gepubliceerd").all()
    planned = calc.q2(sum(calc.planned_minutes(s) for s in shifts) / 60)
    per_emp = calc.totals(rows, "medewerker")
    per_cust = calc.totals(rows, "klant")
    per_day = calc.totals(rows, "datum")
    planned_emp: dict = {}
    for s in shifts:
        if s.employee:
            planned_emp[s.employee.name] = calc.q2(planned_emp.get(s.employee.name, 0) + calc.planned_minutes(s) / 60)
    pay = has_perm(user, "loon:lezen")
    tot = calc.totals(rows)
    if not pay:
        for k in ("loon_basis", "toeslagen", "kosten_totaal"):
            tot.pop(k, None)
    return {"totaal": tot, "gepland_uren": planned,
            "per_medewerker": [{"naam": k, **({kk: vv for kk, vv in v.items() if pay or kk not in ("loon_basis", "toeslagen", "kosten_totaal")}),
                                "gepland": planned_emp.get(k, 0)} for k, v in sorted(per_emp.items())],
            "per_klant": [{"naam": k, "uren": v["uren"], **({"kosten_totaal": v["kosten_totaal"]} if pay else {})} for k, v in sorted(per_cust.items())],
            "per_dag": [{"datum": k, "uren": v["uren"]} for k, v in sorted(per_day.items())],
            "afwijkingen": anomalies(db, start, end)}


# ------------------------------------------------------------------ registraties
@router.get("/entries")
def entries(start: date, end: date, employee_id: int | None = None, customer_id: int | None = None, status: str | None = None,
            user: User = Depends(require("registraties:lezen")), db: Session = Depends(get_db)):
    if (end - start).days > 400:
        raise HTTPException(400, "Periode te lang")
    rows = compute(db, start, end, employee_id=employee_id, customer_id=customer_id,
                   statuses=(status,) if status else ("actief", "afgerond", "ingediend", "goedgekeurd"))
    return {"regels": _strip_pay(user, rows), "totaal": calc.totals(rows) if has_perm(user, "loon:lezen") else
            {k: v for k, v in calc.totals(rows).items() if k not in ("loon_basis", "toeslagen", "kosten_totaal")}}


@router.get("/entries/{eid}")
def entry_detail(eid: int, user: User = Depends(require("registraties:lezen")), db: Session = Depends(get_db)):
    e = db.get(TimeEntry, eid)
    if not e:
        raise HTTPException(404, "Registratie niet gevonden")
    d = e.to_dict()
    d["pauzes"] = [b.to_dict() for b in e.breaks]
    d["medewerker"], d["locatie"], d["klant"] = e.employee.name, e.location.name, e.location.customer.name
    d["wijzigingen"] = [c.to_dict() for c in db.query(EntryChange).filter_by(entry_id=eid).order_by(EntryChange.id)]
    d["fotos"] = [f.to_dict(exclude=("path",)) for f in db.query(StoredFile).filter_by(owner_type="time_entry", owner_id=eid)]
    return d


@router.get("/files/{fid}")
def office_file(fid: int, user: User = Depends(require("registraties:lezen")), db: Session = Depends(get_db)):
    f = db.get(StoredFile, fid)
    if not f or f.owner_type not in ("time_entry", "week_sheet"):
        raise HTTPException(404, "Bestand niet gevonden")
    return file_response(f)


class Correction(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)
    location_id: int | None = None
    date: _date | None = None
    start: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    end: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    pause_min: int | None = Field(None, ge=0, le=480)
    remarks: str | None = None
    clear_breaks: bool = False


def _snapshot(e: TimeEntry) -> dict:
    return {"location_id": e.location_id, "work_date": e.work_date.isoformat(), "start_at": e.start_at.isoformat(),
            "end_at": e.end_at.isoformat() if e.end_at else None, "pause_min": e.pause_min, "remarks": e.remarks,
            "status": e.status, "pauzes": [(b.start_at.isoformat(), b.end_at.isoformat() if b.end_at else None) for b in e.breaks]}


@router.patch("/entries/{eid}")
def correct(eid: int, body: Correction, user: User = Depends(require("registraties")), db: Session = Depends(get_db)):
    """Correctie door kantoor (bv. vergeten uitklokken). Reden verplicht; oude en nieuwe waarden worden bewaard."""
    e = db.get(TimeEntry, eid)
    if not e:
        raise HTTPException(404, "Registratie niet gevonden")
    if is_locked(db, e.work_date) or (body.date and is_locked(db, body.date)):
        raise HTTPException(409, "Periode is vastgesteld voor de loonadministratie; correctie niet meer mogelijk")
    if e.status == "goedgekeurd" and not has_perm(user, "goedkeuren"):
        raise HTTPException(403, "Goedgekeurde registraties kunnen alleen door een leidinggevende worden gecorrigeerd")
    before = _snapshot(e)
    if body.location_id:
        e.location_id = loc_or_404(db, body.location_id).id
    d = body.date or e.work_date
    if body.start or body.end or body.date:
        s_str = body.start or e.start_at.astimezone(TZ).strftime("%H:%M")
        end_ref = e.end_at or now()
        e_str = body.end or end_ref.astimezone(TZ).strftime("%H:%M")
        s, en = _manual_times(d, s_str, e_str)
        if en > now() + timedelta(minutes=1):
            raise HTTPException(400, "Eindtijd ligt in de toekomst")
        if overlaps(db, e.employee_id, s, en, exclude_id=e.id):
            raise HTTPException(409, "Overlapt met een andere registratie")
        e.work_date, e.start_at = d, s
        if body.end or e.end_at:
            e.end_at = en
            if e.status == "actief":
                e.status = "afgerond"
    if body.pause_min is not None:
        e.pause_min = body.pause_min
    if body.remarks is not None:
        e.remarks = body.remarks[:2000]
    if body.clear_breaks:
        e.breaks.clear()
    for b in e.breaks:
        if e.end_at and (b.start_at >= e.end_at or b.start_at < e.start_at):
            raise HTTPException(400, "Een geregistreerde pauze valt buiten de nieuwe tijden; kies 'pauzes wissen' en geef de pauze in minuten op")
        if e.end_at and (b.end_at is None or b.end_at > e.end_at):
            b.end_at = e.end_at
    db.add(EntryChange(entry_id=e.id, actor=user.email, reason=body.reason, before=before, after=_snapshot(e)))
    db.commit()
    log(db, user.email, "registratie_gecorrigeerd", "time_entry", e.id, before=before, after=_snapshot(e))
    notify(db, "Uw registratie is aangepast", f"{e.work_date:%d-%m-%Y}: {body.reason}", employee_id=e.employee_id)
    hub.publish("registratie", id=e.id, actie="correctie")
    return entry_detail(eid, user, db)


class Decision(BaseModel):
    approve: bool
    reason: str = ""


@router.post("/entries/{eid}/decide")
def decide_manual(eid: int, body: Decision, user: User = Depends(require("goedkeuren")), db: Session = Depends(get_db)):
    e = db.get(TimeEntry, eid)
    if not e or e.status != "ingediend":
        raise HTTPException(404, "Geen ingediende registratie")
    before = _snapshot(e)
    e.status = "afgerond" if body.approve else "afgekeurd"
    e.approved_by, e.approved_at = user.email, now()
    db.add(EntryChange(entry_id=e.id, actor=user.email, reason=("Goedgekeurd" if body.approve else f"Afgekeurd: {body.reason}"),
                       before=before, after=_snapshot(e)))
    db.commit()
    log(db, user.email, "handmatig_goedgekeurd" if body.approve else "handmatig_afgekeurd", "time_entry", e.id)
    notify(db, f"Handmatige uren {e.work_date:%d-%m} {'goedgekeurd' if body.approve else 'afgekeurd'}", body.reason, employee_id=e.employee_id)
    return {"id": e.id, "status": e.status}


class OfficeEntry(BaseModel):
    employee_id: int
    location_id: int
    date: date
    start: str = Field(pattern=r"^\d{2}:\d{2}$")
    end: str = Field(pattern=r"^\d{2}:\d{2}$")
    pause_min: int = Field(0, ge=0, le=480)
    reason: str = Field(min_length=3)
    remarks: str = ""


@router.post("/entries")
def office_create(body: OfficeEntry, user: User = Depends(require("registraties")), db: Session = Depends(get_db)):
    emp = emp_or_404(db, body.employee_id)
    loc = loc_or_404(db, body.location_id)
    if is_locked(db, body.date):
        raise HTTPException(409, "Periode is vastgesteld")
    s, e = _manual_times(body.date, body.start, body.end)
    if e > now():
        raise HTTPException(400, "Eindtijd ligt in de toekomst")
    if overlaps(db, emp.id, s, e):
        raise HTTPException(409, "Overlapt met een bestaande registratie")
    t = TimeEntry(employee_id=emp.id, location_id=loc.id, work_date=body.date, start_at=s, end_at=e, pause_min=body.pause_min,
                  source="correctie", status="afgerond", manual_reason=body.reason, remarks=body.remarks)
    db.add(t)
    db.flush()
    db.add(EntryChange(entry_id=t.id, actor=user.email, reason=f"Aangemaakt door kantoor: {body.reason}", before={}, after=_snapshot(t)))
    db.commit()
    log(db, user.email, "registratie_aangemaakt_kantoor", "time_entry", t.id, after=_snapshot(t))
    return {"id": t.id}


# ------------------------------------------------------------------ planning
class ShiftIn(BaseModel):
    employee_id: int | None = None
    location_id: int
    date: date
    start: str = Field(pattern=r"^\d{2}:\d{2}$")
    end: str = Field(pattern=r"^\d{2}:\d{2}$")
    pause_min: int = Field(0, ge=0, le=240)
    task: str = ""


def _shift_dict(s: Shift) -> dict:
    return {**s.to_dict(), "medewerker": s.employee.name if s.employee else None, "locatie": s.location.name,
            "klant": s.location.customer.name, "gepland_uren": calc.q2(calc.planned_minutes(s) / 60)}


def _check_conflict(db: Session, body: ShiftIn, exclude: int | None = None):
    if not body.employee_id:
        return None
    s0, e0 = _manual_times(body.date, body.start, body.end)
    for o in db.query(Shift).filter(Shift.employee_id == body.employee_id, Shift.date >= body.date - timedelta(days=1),
                                    Shift.date <= body.date + timedelta(days=1), Shift.status != "geannuleerd"):
        if o.id == exclude:
            continue
        s1, e1 = _manual_times(o.date, o.start, o.end)
        if s0 < e1 and s1 < e0:
            return f"Overlapt met dienst {o.date:%d-%m} {o.start}-{o.end} bij {o.location.name}"
    lv = db.query(LeaveRequest).filter(LeaveRequest.employee_id == body.employee_id, LeaveRequest.status.in_(("goedgekeurd", "gemeld")),
                                       LeaveRequest.date_from <= body.date).all()
    for l in lv:
        if l.date_to is None or l.date_to >= body.date:
            return f"Medewerker heeft {('verlof' if l.kind != 'ziek' else 'een ziekmelding')} op deze datum"
    return None


@router.get("/shifts")
def shifts(start: date, end: date, employee_id: int | None = None, user: User = Depends(require("planning:lezen")),
           db: Session = Depends(get_db)):
    q = db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status != "geannuleerd")
    if employee_id:
        q = q.filter(Shift.employee_id == employee_id)
    return [_shift_dict(s) for s in q.order_by(Shift.date, Shift.start)]


@router.post("/shifts")
def create_shift(body: ShiftIn, force: bool = False, user: User = Depends(require("planning")), db: Session = Depends(get_db)):
    loc_or_404(db, body.location_id)
    if body.employee_id:
        emp_or_404(db, body.employee_id)
    c = _check_conflict(db, body)
    if c and not force:
        raise HTTPException(409, c)
    s = Shift(**body.model_dump(), status="concept", created_by=user.email)
    db.add(s)
    db.commit()
    log(db, user.email, "dienst_concept", "shift", s.id, after=s.to_dict())
    hub.publish("planning")
    return _shift_dict(s)


@router.put("/shifts/{sid}")
def update_shift(sid: int, body: ShiftIn, force: bool = False, user: User = Depends(require("planning")), db: Session = Depends(get_db)):
    """Wijzigen (ook via slepen in de kalender). Een gepubliceerde dienst wordt weer 'concept' tot opnieuw gepubliceerd,
    zodat een rooster pas definitief wijzigt na uitdrukkelijke publicatie."""
    s = db.get(Shift, sid)
    if not s:
        raise HTTPException(404, "Dienst niet gevonden")
    c = _check_conflict(db, body, exclude=sid)
    if c and not force:
        raise HTTPException(409, c)
    before = s.to_dict()
    was_pub = s.status == "gepubliceerd"
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    if was_pub:
        s.status = "concept"
    db.commit()
    log(db, user.email, "dienst_gewijzigd", "shift", s.id, before=before, after=s.to_dict())
    hub.publish("planning")
    return {**_shift_dict(s), "was_gepubliceerd": was_pub}


@router.delete("/shifts/{sid}")
def cancel_shift(sid: int, user: User = Depends(require("planning")), db: Session = Depends(get_db)):
    s = db.get(Shift, sid)
    if not s:
        raise HTTPException(404, "Dienst niet gevonden")
    if s.status == "gepubliceerd" and s.employee_id:
        notify(db, "Dienst geannuleerd", f"{s.date:%d-%m} {s.start}-{s.end} {s.location.name}", employee_id=s.employee_id)
    s.status = "geannuleerd"
    db.commit()
    log(db, user.email, "dienst_geannuleerd", "shift", s.id)
    hub.publish("planning")
    return {"ok": True}


class Publish(BaseModel):
    start: date
    end: date
    shift_ids: list[int] | None = None


@router.post("/shifts/publish")
def publish(body: Publish, user: User = Depends(require("planning")), db: Session = Depends(get_db)):
    """Definitief maken van het rooster (uitdrukkelijke actie van de planner). Medewerkers krijgen een melding in de app."""
    q = db.query(Shift).filter(Shift.date >= body.start, Shift.date <= body.end, Shift.status == "concept")
    if body.shift_ids:
        q = q.filter(Shift.id.in_(body.shift_ids))
    items = q.all()
    emps = set()
    for s in items:
        s.status, s.published_at = "gepubliceerd", now()
        if s.employee_id:
            emps.add(s.employee_id)
    db.commit()
    for e in emps:
        notify(db, "Nieuwe of gewijzigde planning", f"Bekijk uw diensten van {body.start:%d-%m} t/m {body.end:%d-%m}", employee_id=e, link="/app/planning")
    log(db, user.email, "rooster_gepubliceerd", "shift", None, after={"aantal": len(items), "van": str(body.start), "tot": str(body.end)})
    return {"gepubliceerd": len(items)}


@router.post("/shifts/copy-week")
def copy_week(src_monday: date, dst_monday: date, user: User = Depends(require("planning")), db: Session = Depends(get_db)):
    if src_monday.weekday() or dst_monday.weekday():
        raise HTTPException(400, "Geef maandagen op")
    n = 0
    for s in db.query(Shift).filter(Shift.date >= src_monday, Shift.date <= src_monday + timedelta(days=6), Shift.status != "geannuleerd"):
        nd = s.date + (dst_monday - src_monday)
        db.add(Shift(employee_id=s.employee_id, location_id=s.location_id, date=nd, start=s.start, end=s.end,
                     pause_min=s.pause_min, task=s.task, status="concept", created_by=user.email))
        n += 1
    db.commit()
    log(db, user.email, "week_gekopieerd", "shift", None, after={"van": str(src_monday), "naar": str(dst_monday), "aantal": n})
    return {"aangemaakt": n}


# ------------------------------------------------------------------ taken
class TaskIn(BaseModel):
    location_id: int | None = None
    employee_id: int | None = None
    title: str = Field(min_length=2, max_length=200)
    description: str = ""
    due_date: date | None = None


@router.get("/tasks")
def tasks(open_only: bool = True, user: User = Depends(require("planning:lezen")), db: Session = Depends(get_db)):
    q = db.query(Task)
    if open_only:
        q = q.filter(Task.done_at.is_(None))
    return [{**t.to_dict(), "locatie": db.get(Location, t.location_id).name if t.location_id else "",
             "medewerker": db.get(Employee, t.employee_id).name if t.employee_id else ""} for t in q.order_by(Task.due_date)]


@router.post("/tasks")
def create_task(body: TaskIn, user: User = Depends(require("planning")), db: Session = Depends(get_db)):
    if not body.location_id and not body.employee_id:
        raise HTTPException(400, "Kies een locatie of medewerker")
    t = Task(**body.model_dump(), created_by=user.email)
    db.add(t)
    db.commit()
    if t.employee_id:
        notify(db, "Nieuwe taak", t.title, employee_id=t.employee_id)
    return t.to_dict()


# ------------------------------------------------------------------ verlof en ziekte
@router.get("/leave")
def leave(status: str | None = None, user: User = Depends(require("verlof:lezen")), db: Session = Depends(get_db)):
    q = db.query(LeaveRequest)
    if status:
        q = q.filter(LeaveRequest.status == status)
    return [{**l.to_dict(), "medewerker": db.get(Employee, l.employee_id).name} for l in q.order_by(LeaveRequest.date_from.desc()).limit(500)]


@router.post("/leave/{lid}/decide")
def decide_leave(lid: int, body: Decision, user: User = Depends(require("verlof")), db: Session = Depends(get_db)):
    l = db.get(LeaveRequest, lid)
    if not l or l.status != "aangevraagd":
        raise HTTPException(404, "Geen openstaande aanvraag")
    l.status, l.decided_by, l.decided_at = ("goedgekeurd" if body.approve else "afgewezen"), user.email, now()
    db.commit()
    log(db, user.email, f"verlof_{l.status}", "leave", l.id)
    notify(db, f"Verlofaanvraag {l.status}", body.reason, employee_id=l.employee_id)
    return l.to_dict()


@router.get("/notifications")
def office_notifications(user: User = Depends(require("dashboard")), db: Session = Depends(get_db)):
    return [n.to_dict() for n in db.query(Notification).filter(Notification.employee_id.is_(None)).order_by(Notification.id.desc()).limit(100)]
