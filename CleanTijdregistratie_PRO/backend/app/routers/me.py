"""Medewerker-app: eigen status, in-/uitklokken (knop of QR), pauze, offline synchronisatie, handmatige uren,
foto's, planning, taken, checklist, verlof, ziekmelding (zonder medische gegevens), weekbriefjes, meldingen."""
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import calc
from ..core.audit import log
from ..core.db import TZ, get_db, now
from ..core.files import file_response, remove_file, save_bytes, save_upload
from ..core.models import StoredFile, User
from ..core.security import require
from ..models import (ClientAction, Employee, LeaveRequest, Location, Notification, Shift, Task, TimeEntry, WeekSheet)
from ..services import (active_entry, clock_in, clock_out, compute, end_break, full_checklist, is_locked, loc_by_code,
                        nfc_tap, notify, reg_settings, start_break)
from .weeks import sheet_payload

router = APIRouter(prefix="/api/me", tags=["medewerker"])


def me_emp(user: User = Depends(require("eigen")), db: Session = Depends(get_db)) -> Employee:
    if not user.person_id:
        raise HTTPException(403, "Uw account is nog niet aan een medewerker gekoppeld. Neem contact op met kantoor.")
    e = db.get(Employee, user.person_id)
    if not e or not e.active:
        raise HTTPException(403, "Medewerker niet actief")
    return e


def entry_view(db: Session, e: TimeEntry | None) -> dict | None:
    if not e:
        return None
    br = [{"start": b.start_at.astimezone(TZ).isoformat(), "eind": b.end_at.astimezone(TZ).isoformat() if b.end_at else None}
          for b in e.breaks]
    # zelfde minutentelling als weekbriefje en loon
    done = next((r for r in compute(db, e.work_date, e.work_date, employee_id=e.employee_id) if r["id"] == e.id), None) if e.end_at else None
    return {"id": e.id, "gewerkt_min": round(done["uren"] * 60) if done else None, "locatie": e.location.name, "klant": e.location.customer.name, "adres": e.location.address,
            "start": e.start_at.astimezone(TZ).isoformat(), "eind": e.end_at.astimezone(TZ).isoformat() if e.end_at else None,
            "pauzes": br, "op_pauze": any(b.end_at is None for b in e.breaks), "status": e.status,
            "checklist_items": e.location.checklist or [], "checklist": e.checklist or {}, "instructies": e.location.instructions,
            "locatiecontrole": e.location_check}


@router.get("/status")
def status(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    today = datetime.now(TZ).date()
    rows = compute(db, today - timedelta(days=today.weekday()), today, employee_id=emp.id)
    shifts = (db.query(Shift).filter(Shift.employee_id == emp.id, Shift.date == today, Shift.status == "gepubliceerd")
              .order_by(Shift.start).all())
    cfg = reg_settings(db)
    return {"medewerker": {"id": emp.id, "naam": emp.name, "personeelsnummer": emp.personnel_number},
            "actief": entry_view(db, active_entry(db, emp.id)),
            "uren_vandaag": calc.q2(sum(r["uren"] for r in rows if r["datum"] == today.isoformat())),
            "uren_week": calc.q2(sum(r["uren"] for r in rows)),
            "diensten_vandaag": [{"id": s.id, "start": s.start, "eind": s.end, "location_id": s.location_id,
                                  "locatie": s.location.name, "klant": s.location.customer.name, "adres": s.location.address,
                                  "taak": s.task} for s in shifts],
            "locatiecontrole": cfg.get("locatiecontrole", "uit"),
            "nfc_dubbel_seconden": cfg.get("nfc_dubbele_scan_seconden", 60),
            "ongelezen_meldingen": db.query(Notification).filter(Notification.employee_id == emp.id, Notification.read_at.is_(None)).count()}


@router.get("/scan/{token}")
def scan(token: str, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    """QR gescand: toon de juiste locatie en of de medewerker hier in- of uitklokt."""
    loc = loc_by_code(db, token)
    if not loc or not loc.active:
        raise HTTPException(404, "Deze QR- of NFC-sticker is niet (meer) aan een locatie gekoppeld. Neem contact op met kantoor.")
    cur = active_entry(db, emp.id)
    actie = "inklokken" if not cur else ("uitklokken" if cur.location_id == loc.id else "andere_locatie")
    return {"location_id": loc.id, "locatie": loc.name, "klant": loc.customer.name, "adres": f"{loc.address} {loc.city}".strip(),
            "instructies": loc.instructions, "actie": actie, "actief": entry_view(db, cur)}


class ClockIn(BaseModel):
    location_id: int | None = None
    qr_token: str | None = None
    via: str = Field("qr", pattern="^(qr|nfc)$")
    lat: float | None = None
    lon: float | None = None
    accuracy: float | None = None
    remarks: str = ""


@router.post("/clock-in")
def do_clock_in(body: ClockIn, emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")),
                db: Session = Depends(get_db)):
    loc, source = None, "app"
    if body.qr_token:
        loc, source = loc_by_code(db, body.qr_token), body.via
    elif body.location_id:
        loc = db.get(Location, body.location_id)
    if not loc:
        raise HTTPException(404, "Locatie niet gevonden")
    e = clock_in(db, emp, loc, source, None, body.lat, body.lon, body.accuracy, body.remarks)
    log(db, user.email, "ingeklokt", "time_entry", e.id, after={"locatie": loc.name, "bron": source})
    return entry_view(db, e)


class ClockOut(BaseModel):
    qr_token: str | None = None
    lat: float | None = None
    lon: float | None = None
    accuracy: float | None = None
    remarks: str = ""
    checklist: dict | None = None


@router.post("/clock-out")
def do_clock_out(body: ClockOut, emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")),
                 db: Session = Depends(get_db)):
    cur = active_entry(db, emp.id)
    if body.qr_token and cur:
        loc = loc_by_code(db, body.qr_token)
        if not loc or loc.id != cur.location_id:
            raise HTTPException(409, f"Deze sticker hoort niet bij {cur.location.name}. Scan de sticker van de locatie waar u bent ingeklokt.")
    e = clock_out(db, emp, None, False, body.lat, body.lon, body.accuracy, body.remarks, body.checklist)
    log(db, user.email, "uitgeklokt", "time_entry", e.id)
    rows = [r for r in compute(db, e.work_date, e.work_date, employee_id=emp.id) if r["id"] == e.id]
    return {**entry_view(db, e), "berekening": rows[0] if rows else None}


@router.post("/break/start")
def break_start(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    return entry_view(db, start_break(db, emp))


@router.post("/break/end")
def break_end(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    return entry_view(db, end_break(db, emp))


class OfflineAction(BaseModel):
    id: str = Field(min_length=8, max_length=64)
    kind: str = Field(pattern="^(clock_in|clock_out|break_start|break_end|nfc_tap)$")
    at: datetime
    age_s: float | None = Field(None, ge=-1e6, le=1e8, allow_inf_nan=False)  # leeftijd van de scan volgens het toestel zelf
    location_id: int | None = None
    qr_token: str | None = None
    serial: str = Field("", max_length=40)
    lat: float | None = None
    lon: float | None = None
    accuracy: float | None = None
    remarks: str = ""
    checklist: dict | None = None


@router.post("/sync")
def sync(actions: list[OfflineAction], emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")),
         db: Session = Depends(get_db)):
    """Verwerkt acties die het toestel offline heeft opgeslagen, in volgorde van tijdstip. Elke actie heeft een uniek
    id, zodat opnieuw versturen nooit dubbele registraties oplevert. Bron wordt 'offline' (zichtbaar voor kantoor)."""
    results = []
    for a in sorted(actions, key=lambda x: x.at):
        done = db.get(ClientAction, a.id)
        if done:
            mine = db.get(TimeEntry, (done.result or {}).get("entry_id") or 0) if done.employee_id == emp.id else None
            results.append({"id": a.id, "ok": True, "dubbel": True, **(done.result or {}),
                            **({"registratie": entry_view(db, mine)} if a.kind == "nfc_tap" and mine else {})})
            continue
        actie = None
        try:
            if a.kind == "clock_in":
                loc = (loc_by_code(db, a.qr_token) if a.qr_token else db.get(Location, a.location_id or 0))
                if not loc:
                    raise HTTPException(404, "Locatie niet gevonden")
                e = clock_in(db, emp, loc, "offline", a.at, a.lat, a.lon, a.accuracy, a.remarks)
            elif a.kind == "clock_out":
                e = clock_out(db, emp, a.at, True, a.lat, a.lon, a.accuracy, a.remarks, a.checklist)
            elif a.kind == "nfc_tap":
                at = a.at if a.at.tzinfo else a.at.replace(tzinfo=TZ)
                age = a.age_s if a.age_s is not None else (now() - at).total_seconds()
                e, actie = nfc_tap(db, emp, a.qr_token or "", a.serial, age, a.lat, a.lon, a.accuracy, a.checklist)
                if actie != "dubbel":
                    log(db, user.email, actie, "time_entry", e.id, after={"locatie": e.location.name, "bron": "nfc"})
            elif a.kind == "break_start":
                e = start_break(db, emp, a.at, True)
            else:
                e = end_break(db, emp, a.at, True)
            res = {"entry_id": e.id, **({"actie": actie} if actie else {})}
            db.add(ClientAction(id=a.id, employee_id=emp.id, kind=a.kind, result=res))
            db.commit()
            results.append({"id": a.id, "ok": True, **res, **({"registratie": entry_view(db, e)} if actie else {})})
        except HTTPException as ex:
            db.rollback()
            results.append({"id": a.id, "ok": False, "fout": ex.detail})
            if a.kind == "nfc_tap":
                log(db, user.email, "nfc_scan_geweigerd", "employee", emp.id, after={"reden": ex.detail}, level="waarschuwing")
    if any(a.kind != "nfc_tap" for a in actions):
        log(db, user.email, "offline_gesynchroniseerd", "employee", emp.id, after={"acties": len(results),
                                                                                    "fouten": sum(1 for r in results if not r["ok"])})
    return results


class ManualIn(BaseModel):
    location_id: int
    date: date
    start: str = Field(pattern=r"^\d{2}:\d{2}$")
    end: str = Field(pattern=r"^\d{2}:\d{2}$")
    pause_min: int = Field(0, ge=0, le=240)
    reason: str = Field(min_length=3, max_length=1000)
    remarks: str = ""


def _manual_times(d: date, start: str, end: str):
    s = datetime.combine(d, calc.hhmm(start), TZ)
    e = datetime.combine(d, calc.hhmm(end), TZ)
    if e <= s:
        e += timedelta(days=1)  # nachtdienst
    return s, e


def overlaps(db: Session, employee_id: int, s: datetime, e: datetime, exclude_id: int | None = None) -> bool:
    q = db.query(TimeEntry).filter(TimeEntry.employee_id == employee_id, TimeEntry.status != "afgekeurd",
                                   TimeEntry.start_at < e, (TimeEntry.end_at.is_(None)) | (TimeEntry.end_at > s))
    if exclude_id:
        q = q.filter(TimeEntry.id != exclude_id)
    return db.query(q.exists()).scalar()


@router.post("/manual")
def manual(body: ManualIn, emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    """Handmatige uren (bv. telefoon vergeten). Altijd status 'ingediend': telt pas mee na goedkeuring."""
    cfg = reg_settings(db)
    today = datetime.now(TZ).date()
    if body.date > today or body.date < today - timedelta(days=int(cfg.get("handmatig_max_dagen_terug", 14))):
        raise HTTPException(400, "Datum valt buiten de toegestane periode voor handmatige invoer")
    if is_locked(db, body.date):
        raise HTTPException(409, "Deze periode is al vastgesteld voor de loonadministratie")
    loc = db.get(Location, body.location_id)
    if not loc:
        raise HTTPException(404, "Locatie niet gevonden")
    s, e = _manual_times(body.date, body.start, body.end)
    if e > now():
        raise HTTPException(400, "Eindtijd ligt in de toekomst")
    if overlaps(db, emp.id, s, e):
        raise HTTPException(409, "Overlapt met een bestaande registratie")
    t = TimeEntry(employee_id=emp.id, location_id=loc.id, work_date=body.date, start_at=s, end_at=e, pause_min=body.pause_min,
                  source="handmatig", status="ingediend", manual_reason=body.reason, remarks=body.remarks)
    db.add(t)
    db.commit()
    log(db, user.email, "handmatige_uren_ingediend", "time_entry", t.id, after={"datum": str(body.date), "van": body.start, "tot": body.end})
    return {"id": t.id, "status": t.status}


@router.get("/entries")
def my_entries(start: date, end: date, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    if (end - start).days > 400:
        raise HTTPException(400, "Periode te lang")
    rows = compute(db, start, end, employee_id=emp.id, statuses=("actief", "afgerond", "ingediend", "goedgekeurd", "afgekeurd"))
    for r in rows:
        for k in ("uurloon", "loon_basis", "toeslagen", "kosten_totaal"):
            r.pop(k, None)  # loonkosten zijn niet voor de medewerker-app
    return {"regels": rows, "totaal": calc.totals(rows)}


@router.post("/entries/{eid}/photo")
async def entry_photo(eid: int, file: UploadFile = File(...), note: str = Form(""), emp: Employee = Depends(me_emp),
                      user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    e = db.get(TimeEntry, eid)
    if not e or e.employee_id != emp.id:
        raise HTTPException(404, "Registratie niet gevonden")
    f = await save_upload(db, file, "time_entry", e.id, "werkfoto", user.email, note[:500], video=True)
    if not f.mime.startswith(("image/", "video/")):
        remove_file(db, f)
        raise HTTPException(415, "Alleen foto's en video's")
    return {"id": f.id, "filename": f.filename}


@router.get("/entries/{eid}/photos")
def entry_photos(eid: int, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    e = db.get(TimeEntry, eid)
    if not e or e.employee_id != emp.id:
        raise HTTPException(404, "Registratie niet gevonden")
    return [f.to_dict(exclude=("path",)) for f in db.query(StoredFile).filter_by(owner_type="time_entry", owner_id=eid)]


@router.get("/files/{fid}")
def my_file(fid: int, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    f = db.get(StoredFile, fid)
    ok = False
    if f and f.owner_type == "time_entry":
        e = db.get(TimeEntry, f.owner_id)
        ok = bool(e and e.employee_id == emp.id)
    elif f and f.owner_type == "week_sheet":
        ws = db.get(WeekSheet, f.owner_id)
        ok = bool(ws and ws.employee_id == emp.id)
    if not ok:
        raise HTTPException(404, "Bestand niet gevonden")
    return file_response(f)


@router.get("/shifts")
def my_shifts(start: date, end: date, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    q = (db.query(Shift).filter(Shift.employee_id == emp.id, Shift.date >= start, Shift.date <= end, Shift.status == "gepubliceerd")
         .order_by(Shift.date, Shift.start))
    return [{"id": s.id, "datum": s.date.isoformat(), "start": s.start, "eind": s.end, "pauze_min": s.pause_min,
             "location_id": s.location_id, "locatie": s.location.name, "klant": s.location.customer.name,
             "adres": f"{s.location.address} {s.location.city}".strip(), "taak": s.task} for s in q]


@router.get("/locations")
def my_locations(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    """Locaties waarvoor de medewerker de komende/afgelopen 2 weken is ingepland (voor kiezen zonder QR)."""
    today = datetime.now(TZ).date()
    ids = {s.location_id for s in db.query(Shift).filter(Shift.employee_id == emp.id, Shift.date >= today - timedelta(days=14),
                                                         Shift.date <= today + timedelta(days=14))}
    return [{"id": l.id, "naam": l.name, "klant": l.customer.name, "adres": l.address}
            for l in db.query(Location).filter(Location.id.in_(ids), Location.active.is_(True)).order_by(Location.name)]


@router.get("/tasks")
def my_tasks(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    cur = active_entry(db, emp.id)
    q = db.query(Task).filter(Task.done_at.is_(None))
    q = q.filter((Task.employee_id == emp.id) | ((Task.employee_id.is_(None)) & (Task.location_id == (cur.location_id if cur else -1))))
    return [{**t.to_dict(), "locatie": db.get(Location, t.location_id).name if t.location_id else ""} for t in q.order_by(Task.due_date)]


class TaskDone(BaseModel):
    note: str = ""


@router.post("/tasks/{tid}/done")
def task_done(tid: int, body: TaskDone, emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")),
              db: Session = Depends(get_db)):
    t = db.get(Task, tid)
    cur = active_entry(db, emp.id)
    if not t or not (t.employee_id == emp.id or (t.employee_id is None and cur and t.location_id == cur.location_id)):
        raise HTTPException(404, "Taak niet gevonden")
    t.done_at, t.done_by, t.done_note = now(), emp.name, body.note[:1000]
    db.commit()
    log(db, user.email, "taak_afgerond", "task", t.id)
    return t.to_dict()


class CheckIn(BaseModel):
    checklist: dict
    entry_id: int | None = None


@router.put("/checklist")
def save_checklist(body: CheckIn, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    cur = db.get(TimeEntry, body.entry_id) if body.entry_id else active_entry(db, emp.id)
    if not cur or cur.employee_id != emp.id:
        raise HTTPException(409, "U bent niet ingeklokt")
    # na automatisch uitklokken via NFC mag de lijst nog kort worden aangevuld, zolang kantoor niet heeft goedgekeurd
    if cur.end_at and (cur.status != "afgerond" or cur.end_at < now() - timedelta(hours=2)):
        raise HTTPException(409, "Deze werklijst kan niet meer worden gewijzigd")
    cur.checklist = full_checklist(cur, body.checklist)
    db.commit()
    return cur.checklist


class LeaveIn(BaseModel):
    kind: str = Field(pattern="^(vakantie|bijzonder|onbetaald)$")
    date_from: date
    date_to: date
    hours: float = Field(0, ge=0, le=500)
    note: str = Field("", max_length=1000)


@router.get("/leave")
def my_leave(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    return [l.to_dict() for l in db.query(LeaveRequest).filter_by(employee_id=emp.id).order_by(LeaveRequest.date_from.desc())]


@router.post("/leave")
def request_leave(body: LeaveIn, emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    if body.date_to < body.date_from:
        raise HTTPException(400, "Einddatum vóór begindatum")
    l = LeaveRequest(employee_id=emp.id, **body.model_dump(), status="aangevraagd")
    db.add(l)
    db.commit()
    log(db, user.email, "verlof_aangevraagd", "leave", l.id)
    return l.to_dict()


class SickIn(BaseModel):
    date_from: date
    note: str = Field("", max_length=300, description="Alleen praktische info voor de planning. GEEN medische informatie.")


@router.post("/sick")
def report_sick(body: SickIn, emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")), db: Session = Depends(get_db)):
    """Ziekmelding. Volgens de AVG mag de werkgever niet vragen naar aard of oorzaak van de ziekte;
    het formulier vraagt daarom alleen de datum en eventueel praktische info (bv. 'sleutel ligt bij receptie')."""
    open_ = db.query(LeaveRequest).filter_by(employee_id=emp.id, kind="ziek", status="gemeld").first()
    if open_:
        raise HTTPException(409, "Er staat al een ziekmelding open")
    l = LeaveRequest(employee_id=emp.id, kind="ziek", date_from=body.date_from, note=body.note, status="gemeld")
    db.add(l)
    db.commit()
    log(db, user.email, "ziek_gemeld", "leave", l.id)
    return l.to_dict()


@router.post("/sick/{lid}/recovered")
def recovered(lid: int, d: date | None = None, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    l = db.get(LeaveRequest, lid)
    if not l or l.employee_id != emp.id or l.kind != "ziek" or l.status != "gemeld":
        raise HTTPException(404, "Ziekmelding niet gevonden")
    l.status, l.date_to = "hersteld", d or datetime.now(TZ).date()
    db.commit()
    return l.to_dict()


@router.get("/weeks/{year}/{week}")
def my_week(year: int, week: int, emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    return sheet_payload(db, emp, year, week, with_pay=False)


class SignIn(BaseModel):
    signature_png_b64: str = Field(min_length=100, max_length=600_000)
    remarks: str = ""


@router.post("/weeks/{year}/{week}/sign")
def sign_week(year: int, week: int, body: SignIn, emp: Employee = Depends(me_emp), user: User = Depends(require("eigen")),
              db: Session = Depends(get_db)):
    import base64
    ws = db.query(WeekSheet).filter_by(employee_id=emp.id, year=year, week=week).first()
    if not ws:
        ws = WeekSheet(employee_id=emp.id, year=year, week=week)
        db.add(ws)
        db.flush()
    if ws.status not in ("open", "afgekeurd"):
        raise HTTPException(409, f"Weekbriefje is al {ws.status}")
    start = date.fromisocalendar(year, week, 1)
    if db.query(TimeEntry).filter(TimeEntry.employee_id == emp.id, TimeEntry.end_at.is_(None),
                                  TimeEntry.work_date >= start, TimeEntry.work_date <= start + timedelta(days=6)).first():
        raise HTTPException(409, "Er loopt nog een registratie in deze week. Klok eerst uit.")
    try:
        data = base64.b64decode(body.signature_png_b64.split(",")[-1])
    except Exception:  # noqa: BLE001
        raise HTTPException(400, "Ongeldige handtekening")
    f = save_bytes(db, data, f"handtekening-{emp.personnel_number}-{year}-{week}.png", "week_sheet", ws.id,
                   "handtekening_medewerker", user.email, "image/png", commit=False)
    ws.employee_signature_id, ws.employee_signed_at, ws.status = f.id, now(), "ondertekend"
    ws.remarks, ws.reject_reason = body.remarks[:2000], ""
    db.commit()
    log(db, user.email, "weekbriefje_ondertekend", "week_sheet", ws.id)
    notify(db, f"Weekbriefje {emp.name} week {week} ondertekend", "Klaar voor goedkeuring", link=f"/weekbriefjes?jaar={year}&week={week}")
    return sheet_payload(db, emp, year, week, with_pay=False)


@router.get("/notifications")
def notifications(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    return [n.to_dict() for n in db.query(Notification).filter_by(employee_id=emp.id).order_by(Notification.id.desc()).limit(100)]


@router.post("/notifications/read")
def read_all(emp: Employee = Depends(me_emp), db: Session = Depends(get_db)):
    for n in db.query(Notification).filter(Notification.employee_id == emp.id, Notification.read_at.is_(None)):
        n.read_at = now()
    db.commit()
    return {"ok": True}
