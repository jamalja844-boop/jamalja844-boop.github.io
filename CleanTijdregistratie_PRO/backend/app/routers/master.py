"""Stamgegevens: medewerkers, klanten, locaties (met QR-codes), tarieven."""
import io
from datetime import date

import qrcode
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session

from ..config import settings
from ..core.audit import diff, log
from ..core.config import COMPANY, LOGO
from ..core.db import get_db
from ..core.models import User
from ..core.security import require
from ..models import Customer, Employee, Location, LocationCode, PayRate, Shift, TimeEntry, WageHistory, _qr
from ..services import customer_or_404, emp_or_404, loc_by_code, loc_or_404

router = APIRouter(prefix="/api", tags=["stamgegevens"])


# ------------------------------------------------------------------ medewerkers
class EmployeeIn(BaseModel):
    personnel_number: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=2, max_length=200)
    email: str = ""
    phone: str = ""
    function: str = "Schoonmaakmedewerker"
    contract_hours_week: float = Field(0, ge=0, le=60)
    hourly_wage: float = Field(0, ge=0, le=500)
    travel_km_single: float = Field(0, ge=0, le=500)
    travel_allowance: bool = False
    start_date: date | None = None
    active: bool = True
    note: str = ""


def _emp_dict(e: Employee, with_pay: bool) -> dict:
    d = e.to_dict()
    if not with_pay:
        d.pop("hourly_wage", None)
    return d


@router.get("/employees")
def employees(active: bool | None = None, user: User = Depends(require("medewerkers:lezen")), db: Session = Depends(get_db)):
    from ..core.security import has_perm
    q = db.query(Employee)
    if active is not None:
        q = q.filter(Employee.active.is_(active))
    pay = has_perm(user, "loon:lezen") or has_perm(user, "medewerkers")
    return [_emp_dict(e, pay) for e in q.order_by(Employee.name)]


@router.post("/employees")
def create_employee(body: EmployeeIn, request: Request, user: User = Depends(require("medewerkers")), db: Session = Depends(get_db)):
    if db.query(Employee).filter_by(personnel_number=body.personnel_number).first():
        raise HTTPException(409, "Personeelsnummer bestaat al")
    e = Employee(**body.model_dump())
    db.add(e)
    db.flush()
    db.add(WageHistory(employee_id=e.id, valid_from=body.start_date or date.today(), hourly_wage=body.hourly_wage,
                       changed_by=user.email))
    db.commit()
    log(db, user.email, "medewerker_aangemaakt", "employee", e.id, after=e.to_dict())
    return e.to_dict()


class WageIn(BaseModel):
    valid_from: date | None = None


@router.put("/employees/{eid}")
def update_employee(eid: int, body: EmployeeIn, wage_from: date | None = None, user: User = Depends(require("medewerkers")),
                    db: Session = Depends(get_db)):
    e = emp_or_404(db, eid)
    before = e.to_dict()
    old_wage = float(e.hourly_wage or 0)
    for k, v in body.model_dump().items():
        setattr(e, k, v)
    if abs(old_wage - body.hourly_wage) > 0.0001:
        db.add(WageHistory(employee_id=e.id, valid_from=wage_from or date.today(), hourly_wage=body.hourly_wage,
                           changed_by=user.email))
    db.commit()
    b, a = diff(before, e.to_dict())
    log(db, user.email, "medewerker_gewijzigd", "employee", e.id, before=b, after=a)
    return e.to_dict()


@router.get("/employees/{eid}/wages")
def wage_history(eid: int, user: User = Depends(require("loon:lezen")), db: Session = Depends(get_db)):
    return [w.to_dict() for w in db.query(WageHistory).filter_by(employee_id=eid).order_by(WageHistory.valid_from)]


# ------------------------------------------------------------------ klanten en locaties
class CustomerIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    contact: str = ""
    phone: str = ""
    email: str = ""
    external_ref: str = ""
    active: bool = True


@router.get("/customers")
def customers(user: User = Depends(require("klanten:lezen")), db: Session = Depends(get_db)):
    out = []
    for c in db.query(Customer).order_by(Customer.name):
        d = c.to_dict()
        d["locaties"] = [l.to_dict(exclude=("qr_token",)) for l in db.query(Location).filter_by(customer_id=c.id).order_by(Location.name)]
        out.append(d)
    return out


@router.post("/customers")
def create_customer(body: CustomerIn, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c = Customer(**body.model_dump())
    db.add(c)
    db.commit()
    log(db, user.email, "klant_aangemaakt", "customer", c.id, after=c.to_dict())
    return c.to_dict()


@router.put("/customers/{cid}")
def update_customer(cid: int, body: CustomerIn, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c = customer_or_404(db, cid)
    before = c.to_dict()
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    db.commit()
    b, a = diff(before, c.to_dict())
    log(db, user.email, "klant_gewijzigd", "customer", c.id, before=b, after=a)
    return c.to_dict()


class LocationIn(BaseModel):
    customer_id: int
    name: str = Field(min_length=2, max_length=200)
    address: str = ""
    postal_code: str = ""
    city: str = ""
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    radius_m: int | None = Field(None, ge=20, le=5000)
    instructions: str = ""
    checklist: list[str] = []
    budget_hours_week: float = Field(0, ge=0)
    active: bool = True


@router.get("/locations")
def locations(user: User = Depends(require("klanten:lezen")), db: Session = Depends(get_db)):
    return [{**l.to_dict(exclude=("qr_token",)), "klant": l.customer.name} for l in db.query(Location).order_by(Location.name)]


@router.post("/locations")
def create_location(body: LocationIn, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    customer_or_404(db, body.customer_id)
    loc = Location(**body.model_dump())
    loc.checklist = [s.strip()[:200] for s in body.checklist if s.strip()]
    db.add(loc)
    db.commit()
    log(db, user.email, "locatie_aangemaakt", "location", loc.id, after=loc.to_dict(exclude=("qr_token",)))
    return loc.to_dict(exclude=("qr_token",))


@router.put("/locations/{lid}")
def update_location(lid: int, body: LocationIn, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    loc = loc_or_404(db, lid)
    before = loc.to_dict(exclude=("qr_token",))
    for k, v in body.model_dump().items():
        setattr(loc, k, v)
    loc.checklist = [s.strip()[:200] for s in body.checklist if s.strip()]
    db.commit()
    b, a = diff(before, loc.to_dict(exclude=("qr_token",)))
    log(db, user.email, "locatie_gewijzigd", "location", loc.id, before=b, after=a)
    return loc.to_dict(exclude=("qr_token",))


@router.post("/locations/{lid}/new-qr")
def regenerate_qr(lid: int, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Nieuwe QR-code (de oude werkt direct niet meer, bv. als een foto ervan rondgaat)."""
    loc = loc_or_404(db, lid)
    loc.qr_token = _qr()
    db.commit()
    log(db, user.email, "qr_vernieuwd", "location", loc.id, level="waarschuwing")
    return {"ok": True}


class CodeIn(BaseModel):
    code: str = Field(pattern=r"^[A-Za-z0-9_-]{8,100}$")
    kind: str = Field("qr", pattern="^(qr|nfc)$")


@router.get("/locations/{lid}/codes")
def location_codes(lid: int, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Adres voor op een NFC-sticker en de gekoppelde bestaande stickers."""
    loc = loc_or_404(db, lid)
    return {"url": qr_payload(loc), "codes": [{"id": c.id, "kind": c.kind, "eind": c.code[-6:], "created_at": c.created_at}
                                              for c in db.query(LocationCode).filter_by(location_id=lid).order_by(LocationCode.id)]}


@router.post("/locations/{lid}/codes")
def link_code(lid: int, body: CodeIn, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Bestaande QR- of NFC-sticker koppelen; een sticker hoort altijd bij precies één locatie."""
    loc = loc_or_404(db, lid)
    cur = loc_by_code(db, body.code)
    if cur:
        raise HTTPException(409, "Deze sticker is al aan deze locatie gekoppeld" if cur.id == lid
                            else f"Deze sticker hoort al bij {cur.customer.name} · {cur.name}")
    c = LocationCode(location_id=loc.id, code=body.code, kind=body.kind)
    db.add(c)
    db.commit()
    log(db, user.email, "sticker_gekoppeld", "location", loc.id, after={"soort": body.kind, "eind": body.code[-6:]})
    return {"id": c.id}


@router.delete("/locations/{lid}/codes/{cid}")
def unlink_code(lid: int, cid: int, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c = db.get(LocationCode, cid)
    if not c or c.location_id != lid:
        raise HTTPException(404, "Sticker niet gevonden")
    before = {"soort": c.kind, "eind": c.code[-6:]}
    db.delete(c)
    db.commit()
    log(db, user.email, "sticker_ontkoppeld", "location", lid, before=before, level="waarschuwing")
    return {"ok": True}


def qr_payload(loc: Location) -> str:
    return f"{settings.public_url.rstrip('/')}/scan/{loc.qr_token}"


@router.get("/locations/{lid}/qr.pdf")
def qr_pdf(lid: int, user: User = Depends(require("klanten:lezen")), db: Session = Depends(get_db)):
    """Printbare A4 met logo, klant, locatie en QR-code."""
    loc = loc_or_404(db, lid)
    img = qrcode.make(qr_payload(loc), box_size=12, border=2)
    buf_img = io.BytesIO()
    img.save(buf_img, format="PNG")
    buf_img.seek(0)
    out = io.BytesIO()
    c = canvas.Canvas(out, pagesize=A4)
    w, h = A4
    if LOGO.exists():
        c.drawImage(str(LOGO), (w - 80 * mm) / 2, h - 50 * mm, width=80 * mm, height=31 * mm, mask="auto", preserveAspectRatio=True)
    c.setFillColorRGB(0.043, 0.145, 0.27)
    c.setFont("Helvetica-Bold", 22)
    c.drawCentredString(w / 2, h - 68 * mm, "Scan om in of uit te klokken")
    c.setFont("Helvetica", 15)
    c.drawCentredString(w / 2, h - 80 * mm, loc.customer.name)
    c.setFont("Helvetica-Bold", 17)
    c.drawCentredString(w / 2, h - 90 * mm, loc.name)
    c.setFont("Helvetica", 11)
    c.drawCentredString(w / 2, h - 98 * mm, f"{loc.address} {loc.postal_code} {loc.city}".strip())
    size = 120 * mm
    c.drawImage(ImageReader(buf_img), (w - size) / 2, h - 105 * mm - size, width=size, height=size)
    c.setFont("Helvetica", 10)
    c.setFillColorRGB(0.3, 0.33, 0.4)
    c.drawCentredString(w / 2, 40 * mm, "Open de app en scan deze code, of houd uw telefoon tegen de NFC-sticker (indien aanwezig).")
    c.drawCentredString(w / 2, 34 * mm, "Deze code is alleen geldig voor deze locatie. Niet verwijderen of kopiëren.")
    c.setFont("Helvetica", 8)
    c.drawCentredString(w / 2, 18 * mm, f"{COMPANY['name']} · {COMPANY['address']}, {COMPANY['postal']} {COMPANY['city']} · {COMPANY['phone']}")
    c.drawCentredString(w / 2, 14 * mm, f"Locatiecode {loc.id}-{loc.qr_token[:4]}")
    c.showPage()
    c.save()
    log(db, user.email, "qr_afgedrukt", "location", loc.id)
    return Response(out.getvalue(), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="QR-{loc.name}.pdf"'})


# ------------------------------------------------------------------ tarieven
class RateIn(BaseModel):
    valid_from: date
    saturday_pct: float = Field(0, ge=0, le=500)
    sunday_pct: float = Field(0, ge=0, le=500)
    holiday_pct: float = Field(0, ge=0, le=500)
    night_pct: float = Field(0, ge=0, le=500)
    night_start: str = Field("22:00", pattern=r"^\d{2}:\d{2}$")
    night_end: str = Field("06:00", pattern=r"^\d{2}:\d{2}$")
    overtime_pct: float = Field(0, ge=0, le=500)
    overtime_after_week: float = Field(40, ge=0, le=80)
    overtime_basis: str = Field("contract", pattern="^(contract|vast)$")
    travel_per_km: float = Field(0, ge=0, le=5)
    travel_max_km_day: float = Field(0, ge=0)
    note: str = ""


@router.get("/rates")
def rates(user: User = Depends(require("loon:lezen")), db: Session = Depends(get_db)):
    return [r.to_dict() for r in db.query(PayRate).order_by(PayRate.valid_from.desc())]


@router.post("/rates")
def save_rate(body: RateIn, user: User = Depends(require("loon")), db: Session = Depends(get_db)):
    from ..services import is_locked
    if is_locked(db, body.valid_from):
        raise HTTPException(409, "Deze datum valt in een vastgestelde loonperiode")
    r = db.query(PayRate).filter_by(valid_from=body.valid_from).first()
    before = r.to_dict() if r else None
    if not r:
        r = PayRate(valid_from=body.valid_from)
        db.add(r)
    for k, v in body.model_dump().items():
        setattr(r, k, v)
    r.changed_by = user.email
    db.commit()
    log(db, user.email, "tarieven_opgeslagen", "pay_rate", r.id, before=before, after=r.to_dict())
    return r.to_dict()
