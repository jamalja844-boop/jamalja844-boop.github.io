"""Operationele API: klantenbeheer, locaties, personeel, planning, HR en urenregistratie."""
from datetime import date, time, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import COMPANY
from ..core import log, post_chat, today
from ..db import get_db
from ..models import (Absence, Approval, Availability, Customer, Employee, EmployeeNote, Location, ServiceTicket, Shift,
                      TimeEntry, User, Quote, Invoice)
from ..security import current_user, require
from ..services import hr, planning, projects

router = APIRouter(prefix="/api")


# ------------------------------------------------------------------ klanten
class CustomerIn(BaseModel):
    name: str
    type: str = "zakelijk"
    contact_name: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    postal_code: str | None = None
    city: str | None = None
    language: str = "nl"
    agreements: str = ""
    notes: str = ""
    status: str = "actief"
    vat_number: str | None = None
    kvk: str | None = None
    vat_reverse: bool = False


@router.get("/customers")
def customers(q: str | None = None, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    rows = db.query(Customer)
    if q:
        rows = rows.filter(Customer.name.ilike(f"%{q}%") | Customer.city.ilike(f"%{q}%"))
    out = []
    for c in rows.order_by(Customer.name).all():
        d = c.to_dict()
        d["locaties"] = len(c.locations)
        d["uren_per_week"] = round(sum(l.contract_hours_per_week for l in c.locations), 2)
        d["omzet_maand"] = round(sum(l.contract_hours_per_week * l.hourly_rate * 52 / 12 for l in c.locations), 2)
        out.append(d)
    return out


@router.get("/customers/locations-export.csv")
def locations_export(u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Klantlocaties als CSV voor CLEAN RITTENREGISTRATIE PRO (Locaties > Importeren). Alleen adresgegevens en
    bezoekdagen; geen contactpersonen, tarieven of andere persoonsgegevens."""
    import csv
    import io
    from fastapi.responses import Response
    days = ["ma", "di", "wo", "do", "vr", "za", "zo"]
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["externe_id", "klant", "locatie", "adres", "postcode", "plaats", "lat", "lon", "type", "bezoekdagen", "starttijd"])
    for l in db.query(Location).filter_by(active=True).order_by(Location.id):
        w.writerow([f"business:{l.id}", l.customer.name if l.customer else "", l.name, l.address or "", l.postal_code or "",
                    l.city or "", "" if l.lat is None else l.lat, "" if l.lng is None else l.lng, l.building_type or "",
                    ",".join(days[i] for i in (l.visit_days or []) if 0 <= i < 7),
                    l.preferred_start.strftime("%H:%M") if l.preferred_start else ""])
    log(db, u.email, "locaties_geexporteerd", "location", None, {"doel": "rittenregistratie"})
    return Response(buf.getvalue().encode("utf-8-sig"), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="klantlocaties.csv"'})


@router.get("/customers/{cid}")
def customer(cid: int, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c = db.get(Customer, cid)
    if not c:
        raise HTTPException(404)
    return {**c.to_dict(), "locations": [l.to_dict() for l in c.locations],
            "tickets": [t.to_dict() for t in db.query(ServiceTicket).filter_by(customer_id=cid).order_by(ServiceTicket.created_at.desc()).limit(20)],
            "quotes": [q.to_dict() for q in db.query(Quote).filter_by(customer_id=cid).all()],
            "invoices": [i.to_dict() for i in db.query(Invoice).filter_by(customer_id=cid).order_by(Invoice.invoice_date.desc()).all()]}


@router.post("/customers")
def add_customer(body: CustomerIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c = Customer(**body.model_dump())
    db.add(c)
    db.commit()
    log(db, u.email, "klant_toegevoegd", "customer", c.id, {"naam": c.name})
    return c.to_dict()


@router.put("/customers/{cid}")
def update_customer(cid: int, body: CustomerIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c = db.get(Customer, cid)
    if not c:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        if k in ("vat_number", "kvk", "vat_reverse") and k not in body.model_fields_set:
            continue  # oudere apps sturen de btw-velden niet mee: dan blijven ze staan
        setattr(c, k, v)
    db.commit()
    log(db, u.email, "klant_gewijzigd", "customer", c.id)
    return c.to_dict()


class LocationIn(BaseModel):
    customer_id: int
    name: str
    address: str = ""
    postal_code: str | None = None
    city: str = ""
    lat: float | None = None
    lng: float | None = None
    building_type: str = "kantoor"
    surface_m2: float = 0
    visit_days: list[int] = [0, 1, 2, 3, 4]
    preferred_start: time = time(18, 0)
    contract_hours_per_week: float = 0
    hourly_rate: float = 0
    contract_start: date | None = None
    contract_end: date | None = None
    access_notes: str = ""


@router.get("/locations")
def locations(_: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    return [{**l.to_dict(), "customer": l.customer.name} for l in db.query(Location).order_by(Location.name).all()]


@router.post("/locations")
def add_location(body: LocationIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    if body.lat is None:
        body.lat, body.lng = geocode(f"{body.address}, {body.postal_code or ''} {body.city}")
    loc = Location(**body.model_dump())
    loc.work_program = projects.work_program(db, loc)
    db.add(loc)
    db.commit()
    log(db, u.email, "locatie_toegevoegd", "location", loc.id, {"naam": loc.name})
    return loc.to_dict()


class LocationPatch(BaseModel):
    name: str | None = None
    address: str | None = None
    city: str | None = None
    lat: float | None = None
    lng: float | None = None
    surface_m2: float | None = None
    building_type: str | None = None
    access_notes: str | None = None
    active: bool | None = None


@router.patch("/locations/{lid}")
def patch_location(lid: int, body: LocationPatch, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    loc = db.get(Location, lid)
    if not loc:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(loc, k, v)
    db.commit()
    return loc.to_dict()


class ContractChange(BaseModel):
    changes: dict
    reason: str = ""


@router.post("/locations/{lid}/contract-change")
def contract_change(lid: int, body: ContractChange, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Contractwijzigingen (uren, tarief, looptijd) worden pas doorgevoerd na goedkeuring."""
    loc = db.get(Location, lid)
    if not loc:
        raise HTTPException(404)
    a = Approval(action_type="contract_change", requested_by=u.email, title=f"Contractwijziging {loc.name}",
                 summary="; ".join(f"{k}: {getattr(loc, k, '?')} → {v}" for k, v in body.changes.items()) + (f". {body.reason}" if body.reason else ""),
                 payload={"location_id": lid, "changes": body.changes})
    db.add(a)
    db.commit()
    return a.to_dict()


@router.get("/locations/{lid}/work-program")
def work_program(lid: int, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    loc = db.get(Location, lid)
    return {"location": loc.name, "programma": projects.work_program(db, loc)}


def geocode(address: str) -> tuple[float | None, float | None]:
    """Geocodering via de PDOK Locatieserver (officiële, gratis overheidsdienst voor Nederlandse adressen)."""
    import httpx
    try:
        r = httpx.get("https://api.pdok.nl/bzk/locatieserver/search/v3_1/free", params={"q": address, "rows": 1, "fq": "type:adres"},
                      timeout=8)
        doc = r.json()["response"]["docs"][0]
        lng, lat = doc["centroide_ll"].replace("POINT(", "").rstrip(")").split()
        return float(lat), float(lng)
    except Exception:
        return None, None


@router.get("/map")
def map_data(_: User = Depends(current_user), db: Session = Depends(get_db)):
    t = today()
    out = {"kantoor": {"naam": COMPANY["naam"], "lat": COMPANY["lat"], "lng": COMPANY["lng"]}, "locaties": [], "medewerkers": []}
    for l in db.query(Location).filter_by(active=True).all():
        shifts = db.query(Shift).filter(Shift.location_id == l.id, Shift.date == t, Shift.status != "geannuleerd").all()
        out["locaties"].append({"id": l.id, "naam": l.name, "klant": l.customer.name, "adres": f"{l.address}, {l.city}",
                                "lat": l.lat, "lng": l.lng, "uren_week": l.contract_hours_per_week,
                                "vandaag": [{"tijd": f"{s.start_time:%H:%M}-{s.end_time:%H:%M}",
                                             "medewerker": db.get(Employee, s.employee_id).name if s.employee_id else None} for s in shifts]})
    for e in db.query(Employee).filter_by(active=True).all():
        out["medewerkers"].append({"id": e.id, "naam": e.name, "woonplaats": e.home_city, "lat": e.lat, "lng": e.lng})
    return out


# ------------------------------------------------------------------ personeel
class EmployeeIn(BaseModel):
    name: str
    phone: str | None = None
    email: str | None = None
    home_city: str | None = None
    lat: float | None = None
    lng: float | None = None
    language: str = "nl"
    contract_hours_week: float = 20
    hourly_wage: float = 15
    contract_start: date | None = None
    contract_end: date | None = None
    has_car: bool = False
    whatsapp_consent: bool = False
    skills: list[str] = []


@router.get("/employees")
def employees(u: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    out = []
    hr_access = u.role in ("directeur", "hr")
    t = today()
    for e in db.query(Employee).order_by(Employee.name).all():
        d = e.to_dict() if hr_access else {k: v for k, v in e.to_dict().items() if k not in ("hourly_wage",)}
        d["availability"] = [a.to_dict() for a in db.query(Availability).filter_by(employee_id=e.id).all()]
        d["week_uren"] = planning.week_hours(db, e.id, t)
        d["afwezig"] = bool(planning.is_absent(db, e.id, t))
        out.append(d)
    return out


@router.post("/employees")
def add_employee(body: EmployeeIn, u: User = Depends(require("hr")), db: Session = Depends(get_db)):
    e = Employee(**body.model_dump())
    db.add(e)
    db.commit()
    log(db, u.email, "medewerker_toegevoegd", "employee", e.id)
    return e.to_dict()


@router.put("/employees/{eid}")
def update_employee(eid: int, body: EmployeeIn, u: User = Depends(require("hr")), db: Session = Depends(get_db)):
    e = db.get(Employee, eid)
    if not e:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(e, k, v)
    db.commit()
    log(db, u.email, "medewerker_gewijzigd", "employee", e.id)
    return e.to_dict()


class AvailabilityIn(BaseModel):
    slots: list[dict]  # [{"weekday":0,"start_time":"08:00","end_time":"17:00"}]


@router.put("/employees/{eid}/availability")
def set_availability(eid: int, body: AvailabilityIn, u: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    db.query(Availability).filter_by(employee_id=eid).delete()
    for s in body.slots:
        db.add(Availability(employee_id=eid, weekday=int(s["weekday"]), start_time=time.fromisoformat(s["start_time"]),
                            end_time=time.fromisoformat(s["end_time"])))
    db.commit()
    log(db, u.email, "beschikbaarheid_gewijzigd", "employee", eid)
    return {"ok": True}


# ------------------------------------------------------------------ HR
@router.get("/hr/dossier/{eid}")
def dossier(eid: int, u: User = Depends(require("hr")), db: Session = Depends(get_db)):
    e = db.get(Employee, eid)
    if not e:
        raise HTTPException(404)
    log(db, u.email, "dossier_ingezien", "employee", eid)  # inzage wordt altijd gelogd (AVG)
    return {"employee": e.to_dict(), "notes": [n.to_dict() for n in db.query(EmployeeNote).filter_by(employee_id=eid).order_by(EmployeeNote.created_at.desc())],
            "absences": [a.to_dict() for a in db.query(Absence).filter_by(employee_id=eid).order_by(Absence.start_date.desc())]}


class NoteIn(BaseModel):
    category: str = "algemeen"
    content: str


@router.post("/hr/dossier/{eid}/notes")
def add_note(eid: int, body: NoteIn, u: User = Depends(require("hr")), db: Session = Depends(get_db)):
    med = hr.contains_medical(body.content)
    if med:
        raise HTTPException(400, f"Geen medische informatie vastleggen (AVG). Gevonden: {', '.join(med)}")
    n = EmployeeNote(employee_id=eid, category=body.category, content=body.content, created_by=u.email)
    db.add(n)
    db.commit()
    log(db, u.email, "dossier_notitie", "employee", eid)
    return n.to_dict()


class AbsenceIn(BaseModel):
    employee_id: int
    type: str  # verlof|ziek|bijzonder_verlof
    start_date: date
    end_date: date | None = None
    status: str = "goedgekeurd"


@router.post("/hr/absences")
def add_absence(body: AbsenceIn, u: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    if body.type == "ziek":
        return planning.report_sick(db, body.employee_id, body.start_date, body.end_date, actor=u.email)
    a = Absence(**body.model_dump())
    db.add(a)
    db.commit()
    log(db, u.email, "verlof_geregistreerd", "employee", body.employee_id, {"type": body.type})
    return a.to_dict()


@router.post("/hr/absences/{aid}/end")
def end_absence(aid: int, end: date | None = None, u: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    a = db.get(Absence, aid)
    a.end_date = end or today()
    db.commit()
    log(db, u.email, "afwezigheid_beeindigd", "employee", a.employee_id)
    return a.to_dict()


@router.patch("/hr/absences/{aid}")
def review_absence(aid: int, status: str, u: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    a = db.get(Absence, aid)
    if not a:
        raise HTTPException(404, "Aanvraag niet gevonden")
    if status not in ("goedgekeurd", "afgewezen") or a.status != "aangevraagd":
        raise HTTPException(400, "Deze aanvraag is al beoordeeld")
    a.status = status
    db.commit()
    log(db, u.email, f"verlof_{status}", "employee", a.employee_id)
    return a.to_dict()


@router.get("/hr/overview")
def hr_overview(_: User = Depends(require("hr")), db: Session = Depends(get_db)):
    t = today()
    ws = planning.week_start(t) - timedelta(days=7)
    return {"contracten": hr.expiring_contracts(db, 90), "afwezigheid": hr.absences_overview(db),
            "uren_vorige_week": hr.worked_hours(db, ws, ws + timedelta(days=6)),
            "ontbrekende_uren": hr.missing_timesheets(db, t - timedelta(days=14), t)}


class InstructionIn(BaseModel):
    topic: str = "kantoor"
    languages: list[str] = ["nl", "en", "pl", "tr", "ar"]
    custom_text: str | None = None


@router.post("/hr/instructions")
def instructions(body: InstructionIn, _: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    return hr.work_instruction(db, body.topic, body.languages, body.custom_text)


# ------------------------------------------------------------------ planning
@router.get("/planning/shifts")
def shifts(start: date, end: date, _: User = Depends(require("planning")), db: Session = Depends(get_db)):
    rows = db.query(Shift).filter(Shift.date >= start, Shift.date <= end).order_by(Shift.date, Shift.start_time).all()
    emps = {e.id: e.name for e in db.query(Employee).all()}
    locs = {l.id: l for l in db.query(Location).all()}
    return [{**s.to_dict(), "employee": emps.get(s.employee_id), "location": locs[s.location_id].name,
             "city": locs[s.location_id].city, "hours": planning.shift_hours(s),
             "proposed_employee": emps.get(s.proposed_employee_id)} for s in rows]


class GenerateIn(BaseModel):
    start: date
    days: int = 7
    request_approval: bool = True


@router.post("/planning/generate")
def generate(body: GenerateIn, u: User = Depends(require("planning")), db: Session = Depends(get_db)):
    res = planning.generate(db, body.start, min(body.days, 31), actor=u.email)
    if body.request_approval:
        a = planning.request_finalize(db, body.start, body.start + timedelta(days=body.days - 1), actor=u.email)
        res["approval_id"] = a.id if a else None
    post_chat(db, "groep", "planner", f"Planning vanaf {body.start:%d-%m} gemaakt: {res['created']} dienst(en), "
              f"{len(res['unassigned'])} zonder medewerker.")
    return res


@router.get("/planning/conflicts")
def get_conflicts(start: date, end: date, _: User = Depends(require("planning")), db: Session = Depends(get_db)):
    return planning.conflicts(db, start, end)


@router.get("/planning/shifts/{sid}/candidates")
def candidates(sid: int, _: User = Depends(require("planning")), db: Session = Depends(get_db)):
    s = db.get(Shift, sid)
    loc = db.get(Location, s.location_id)
    return planning.rank_candidates(db, loc, s.date, s.start_time, s.end_time, exclude_shift=s.id)


class ShiftIn(BaseModel):
    location_id: int
    date: date
    start_time: time
    end_time: time
    employee_id: int | None = None
    note: str = ""


@router.post("/planning/shifts")
def add_shift(body: ShiftIn, u: User = Depends(require("planning")), db: Session = Depends(get_db)):
    s = Shift(**body.model_dump(), status="concept")
    db.add(s)
    db.commit()
    log(db, u.email, "dienst_toegevoegd", "shift", s.id)
    return s.to_dict()


class ShiftPatch(BaseModel):
    employee_id: int | None = None
    start_time: time | None = None
    end_time: time | None = None
    note: str | None = None
    status: str | None = None
    unassign: bool = False


@router.patch("/planning/shifts/{sid}")
def patch_shift(sid: int, body: ShiftPatch, u: User = Depends(require("planning")), db: Session = Depends(get_db)):
    s = db.get(Shift, sid)
    if not s:
        raise HTTPException(404)
    if body.status == "definitief":
        raise HTTPException(400, "Definitief maken gaat via het Goedkeuringscentrum")
    if s.status == "definitief":
        # Wijziging van een definitief rooster: voorstel ter goedkeuring
        if body.employee_id:
            emp = db.get(Employee, body.employee_id)
            loc = db.get(Location, s.location_id)
            a = Approval(action_type="roster_change", requested_by=u.email,
                         title=f"Wijziging definitief rooster {loc.name} {s.date:%d-%m}",
                         summary=f"Dienst {s.start_time:%H:%M}-{s.end_time:%H:%M} naar {emp.name}",
                         payload={"changes": [{"shift_id": s.id, "to_employee_id": emp.id, "to_name": emp.name,
                                               "location": loc.name, "date": s.date.isoformat(),
                                               "time": f"{s.start_time:%H:%M}-{s.end_time:%H:%M}"}], "whatsapp": []})
            db.add(a)
            db.commit()
            return {"approval_id": a.id, "melding": "Wijziging aangevraagd in het Goedkeuringscentrum"}
        raise HTTPException(400, "Een definitieve dienst kan alleen via een goedkeuring worden gewijzigd")
    data = body.model_dump(exclude_none=True, exclude={"unassign"})
    if body.employee_id:
        emp = db.get(Employee, body.employee_id)
        loc = db.get(Location, s.location_id)
        ok, reason, travel = planning.fits(db, emp, loc, s.date, body.start_time or s.start_time, body.end_time or s.end_time, s.id)
        if not ok:
            raise HTTPException(409, f"{emp.name} kan deze dienst niet doen: {reason}")
        s.travel_minutes = travel
    for k, v in data.items():
        setattr(s, k, v)
    if body.unassign:
        s.employee_id = None
    db.commit()
    log(db, u.email, "dienst_gewijzigd", "shift", s.id, {k: str(v) for k, v in data.items()})
    return s.to_dict()


class RangeIn(BaseModel):
    start: date
    end: date


@router.post("/planning/finalize")
def finalize(body: RangeIn, u: User = Depends(require("planning")), db: Session = Depends(get_db)):
    a = planning.request_finalize(db, body.start, body.end, actor=u.email)
    if not a:
        raise HTTPException(400, "Geen conceptdiensten in deze periode")
    return a.to_dict()


class SickIn(BaseModel):
    employee_id: int
    start: date
    end: date | None = None


@router.post("/planning/sick")
def sick(body: SickIn, u: User = Depends(require("planning")), db: Session = Depends(get_db)):
    return planning.report_sick(db, body.employee_id, body.start, body.end, actor=u.email)


@router.get("/planning/whatsapp")
def whatsapp(start: date, days: int = 7, employee_id: int | None = None, _: User = Depends(require("planning")),
             db: Session = Depends(get_db)):
    return planning.whatsapp_texts(db, start, days, employee_id)


@router.post("/planning/whatsapp/request")
def whatsapp_request(body: RangeIn, u: User = Depends(require("planning")), db: Session = Depends(get_db)):
    msgs = planning.whatsapp_texts(db, body.start, (body.end - body.start).days + 1)
    a = Approval(action_type="whatsapp_send", requested_by="planner",
                 title=f"WhatsApp-planning {body.start:%d-%m} t/m {body.end:%d-%m} naar {len(msgs)} medewerker(s)",
                 summary=f"{sum(1 for m in msgs if not m['consent'])} medewerker(s) zonder WhatsApp-toestemming worden overgeslagen.",
                 payload={"messages": msgs})
    db.add(a)
    db.commit()
    return a.to_dict()


# ------------------------------------------------------------------ urenregistratie
class TimeEntryIn(BaseModel):
    employee_id: int
    location_id: int
    date: date
    hours: float
    note: str = ""


@router.get("/timesheets")
def timesheets(start: date, end: date, _: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    emps = {e.id: e.name for e in db.query(Employee).all()}
    locs = {l.id: l.name for l in db.query(Location).all()}
    return [{**t.to_dict(), "employee": emps.get(t.employee_id), "location": locs.get(t.location_id)}
            for t in db.query(TimeEntry).filter(TimeEntry.date >= start, TimeEntry.date <= end).order_by(TimeEntry.date).all()]


@router.post("/timesheets")
def add_timesheet(body: TimeEntryIn, u: User = Depends(require("personeel:basis")), db: Session = Depends(get_db)):
    if not 0 < body.hours <= 14:
        raise HTTPException(400, "Ongeldig aantal uren")
    t = TimeEntry(**body.model_dump())
    db.add(t)
    db.commit()
    log(db, u.email, "uren_ingediend", "timeentry", t.id)
    return t.to_dict()


@router.patch("/timesheets/{tid}")
def review_timesheet(tid: int, status: str, u: User = Depends(require("administratie")), db: Session = Depends(get_db)):
    t = db.get(TimeEntry, tid)
    if not t:
        raise HTTPException(404, "Urenregel niet gevonden")
    if status not in ("goedgekeurd", "afgekeurd", "ingediend"):
        raise HTTPException(400)
    t.status = status
    db.commit()
    log(db, u.email, f"uren_{status}", "timeentry", tid)
    return t.to_dict()
