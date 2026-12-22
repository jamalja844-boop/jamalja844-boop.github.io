"""Vloot: voertuigen (RDW, kentekenbewijs-OCR), documentenvak, bestuurders, favorieten, hardwaremodules."""
import re
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from .. import ocr, rdw
from ..core.audit import diff, log
from ..core.crypto import token_hash
from ..core.db import get_db, now
from ..core.files import file_response, remove_file, save_upload
from ..core.models import StoredFile, User
from ..core.security import client_ip, require
from ..models import Driver, Favorite, HardwareDevice, OdometerReading, Trip, Vehicle, VehicleDocument
from ..services import get_or_404, last_km, private_km_year, reminders

router = APIRouter(prefix="/api", tags=["vloot"])

FORBIDDEN = re.compile(r"tenaamstellingscode|\b\d{10}\b", re.I)


def _no_code(v: str) -> str:
    if v and FORBIDDEN.search(v):
        raise ValueError("Sla geen tenaamstellingscode op (10 cijfers). Laat deze weg.")
    return v


class VehicleIn(BaseModel):
    plate: str = Field(min_length=6, max_length=10)
    brand: str = ""
    model: str = ""
    vehicle_type: str = "Personenauto"
    fuel: str = ""
    color: str = ""
    vin: str = Field("", max_length=17)
    first_admission: date | None = None
    apk_expiry: date | None = None
    catalog_price: float | None = None
    co2: int | None = None
    seats: int | None = None
    mass_empty: int | None = None
    ownership: str = Field("eigendom", pattern="^(eigendom|lease|huur|prive)$")
    lessor: str = ""
    contract_number: str = ""
    lease_end: date | None = None
    insurer: str = ""
    policy_number: str = ""
    insurance_expiry: date | None = None
    fuel_card: str = Field("", max_length=8)
    available_from: date | None = None
    available_until: date | None = None
    driver_id: int | None = None
    start_km: int = Field(0, ge=0)
    service_due_date: date | None = None
    service_due_km: int | None = None
    bijtelling_pct: float | None = Field(None, ge=0, le=100)
    no_private_use: bool = False
    rdw: dict = {}
    active: bool = True
    note: str = ""

    @field_validator("plate")
    @classmethod
    def _plate(cls, v):
        p = ocr.normalize_plate(v)
        if len(p) != 6:
            raise ValueError("Kenteken moet 6 letters/cijfers hebben")
        return p

    @field_validator("note", "contract_number", "policy_number", "lessor", "insurer")
    @classmethod
    def _codes(cls, v):
        return _no_code(v)

    @field_validator("fuel_card")
    @classmethod
    def _card(cls, v):
        if v and not re.fullmatch(r"\d{0,8}", v):
            raise ValueError("Bewaar van de tankpas alleen de laatste cijfers")
        return v


def vehicle_view(db: Session, v: Vehicle) -> dict:
    d = v.to_dict()
    d["bestuurder"] = v.driver.name if v.driver else None
    d["laatste_km"] = last_km(db, v)
    d["prive_km_dit_jaar"] = private_km_year(db, v, now().year)
    return d


@router.get("/vehicles")
def vehicles(user: User = Depends(require("voertuigen:lezen")), db: Session = Depends(get_db)):
    return [vehicle_view(db, v) for v in db.query(Vehicle).order_by(Vehicle.active.desc(), Vehicle.plate)]


@router.get("/vehicles/{vid}")
def vehicle(vid: int, user: User = Depends(require("voertuigen:lezen")), db: Session = Depends(get_db)):
    v = get_or_404(db, Vehicle, vid, "Voertuig")
    out = vehicle_view(db, v)
    out["documenten"] = [x.to_dict() for x in db.query(VehicleDocument).filter_by(vehicle_id=vid).order_by(VehicleDocument.kind)]
    out["km_standen"] = [r.to_dict() for r in db.query(OdometerReading).filter_by(vehicle_id=vid).order_by(OdometerReading.id.desc()).limit(50)]
    out["herinneringen"] = [r for r in reminders(db) if r["onderwerp"] == v.plate]
    return out


@router.post("/vehicles")
def create_vehicle(body: VehicleIn, request: Request, user: User = Depends(require("voertuigen")), db: Session = Depends(get_db)):
    if db.query(Vehicle).filter_by(plate=body.plate).first():
        raise HTTPException(409, "Dit kenteken bestaat al")
    v = Vehicle(**body.model_dump())
    if body.rdw:
        v.rdw_checked_at = now()
    db.add(v)
    db.commit()
    log(db, user.email, "voertuig_aangemaakt", "vehicle", v.id, after={"kenteken": v.plate}, ip=client_ip(request))
    return vehicle_view(db, v)


@router.put("/vehicles/{vid}")
def update_vehicle(vid: int, body: VehicleIn, request: Request, user: User = Depends(require("voertuigen")), db: Session = Depends(get_db)):
    v = get_or_404(db, Vehicle, vid, "Voertuig")
    before = v.to_dict()
    other = db.query(Vehicle).filter(Vehicle.plate == body.plate, Vehicle.id != vid).first()
    if other:
        raise HTTPException(409, "Dit kenteken bestaat al")
    for k, val in body.model_dump().items():
        setattr(v, k, val)
    db.commit()
    b, a = diff(before, v.to_dict())
    log(db, user.email, "voertuig_gewijzigd", "vehicle", v.id, before=b, after=a, ip=client_ip(request))
    return vehicle_view(db, v)


@router.get("/rdw/{plate}")
def rdw_lookup(plate: str, user: User = Depends(require("voertuigen")), db: Session = Depends(get_db)):
    try:
        return rdw.lookup(plate, CLIENT_FACTORY() if CLIENT_FACTORY else None)
    except rdw.RdwError as e:
        raise HTTPException(502 if "bereikbaar" in str(e) else 404, str(e))


CLIENT_FACTORY = None  # testhaak voor RDW


@router.post("/vehicles/scan-registration")
async def scan_registration(photo: UploadFile = File(...), user: User = Depends(require("voertuigen"))):
    """Leest het kentekenbewijs in het geheugen. De foto wordt NIET opgeslagen; alleen voertuigvelden komen terug
    (geen naam/adres/tenaamstellingscode). De gebruiker controleert alles voor het opslaan."""
    data = await photo.read()
    if len(data) > 20 * 1024 * 1024:
        raise HTTPException(413, "Foto is te groot")
    try:
        return ocr.read_registration(data)
    except ocr.OcrUnavailable as e:
        raise HTTPException(503, str(e) + " Vul de gegevens zelf in of gebruik RDW-opzoeken.")
    except Exception:
        raise HTTPException(422, "De foto kon niet worden gelezen")


# ------------------------------------------------------------------ documentenvak
DOC_KINDS = "^(kentekenbewijs|verzekering|lease|apk|onderhoud|schade|boete|overig)$"


@router.post("/vehicles/{vid}/documents")
async def add_document(vid: int, kind: str = Form(..., pattern=DOC_KINDS), title: str = Form(..., min_length=1),
                       expires: date | None = Form(None), note: str = Form(""), file: UploadFile | None = File(None),
                       user: User = Depends(require("documenten")), db: Session = Depends(get_db)):
    get_or_404(db, Vehicle, vid, "Voertuig")
    try:
        _no_code(note)
        _no_code(title)
    except ValueError as e:
        raise HTTPException(422, str(e))
    doc = VehicleDocument(vehicle_id=vid, kind=kind, title=title[:200], expires=expires, note=note, created_by=user.email)
    db.add(doc)
    db.flush()
    if file is not None and file.filename:
        f = await save_upload(db, file, "vehicle_document", doc.id, kind, user.email)
        doc.file_id = f.id
    db.commit()
    log(db, user.email, "document_toegevoegd", "vehicle", vid, after={"soort": kind, "titel": title})
    return doc.to_dict()


@router.get("/vehicles/{vid}/documents/{doc_id}/file")
def document_file(vid: int, doc_id: int, user: User = Depends(require("documenten:lezen")), db: Session = Depends(get_db)):
    doc = get_or_404(db, VehicleDocument, doc_id, "Document")
    if doc.vehicle_id != vid or not doc.file_id:
        raise HTTPException(404, "Geen bestand")
    return file_response(get_or_404(db, StoredFile, doc.file_id, "Bestand"))


@router.delete("/vehicles/{vid}/documents/{doc_id}")
def delete_document(vid: int, doc_id: int, bevestig: bool = False, user: User = Depends(require("documenten")),
                    db: Session = Depends(get_db)):
    if not bevestig:
        raise HTTPException(428, "Bevestiging vereist (bevestig=true)")
    doc = get_or_404(db, VehicleDocument, doc_id, "Document")
    if doc.vehicle_id != vid:
        raise HTTPException(404, "Document niet gevonden")
    if doc.file_id and (f := db.get(StoredFile, doc.file_id)):
        remove_file(db, f, commit=False)
    db.delete(doc)
    db.commit()
    log(db, user.email, "document_verwijderd", "vehicle", vid, before={"titel": doc.title})
    return {"ok": True}


@router.get("/readings/{rid}/photo")
def reading_photo(rid: int, user: User = Depends(require("ritten:lezen")), db: Session = Depends(get_db)):
    r = get_or_404(db, OdometerReading, rid, "Km-stand")
    if not r.file_id:
        raise HTTPException(404, "Geen foto")
    return file_response(get_or_404(db, StoredFile, r.file_id, "Foto"))


@router.get("/reminders")
def all_reminders(user: User = Depends(require("voertuigen:lezen")), db: Session = Depends(get_db)):
    return reminders(db)


# ------------------------------------------------------------------ bestuurders
class DriverIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: str = ""
    phone: str = ""
    personnel_number: str = ""
    license_expiry: date | None = None
    reimburse_own_car: bool = False
    active: bool = True
    note: str = ""


@router.get("/drivers")
def drivers(user: User = Depends(require("bestuurders:lezen")), db: Session = Depends(get_db)):
    out = []
    for d in db.query(Driver).order_by(Driver.active.desc(), Driver.name):
        x = d.to_dict()
        x["account"] = bool(db.query(User).filter_by(person_id=d.id).first())
        x["actieve_rit"] = bool(db.query(Trip).filter_by(driver_id=d.id, status="actief").first())
        out.append(x)
    return out


@router.post("/drivers")
def create_driver(body: DriverIn, user: User = Depends(require("bestuurders")), db: Session = Depends(get_db)):
    d = Driver(**body.model_dump())
    db.add(d)
    db.commit()
    log(db, user.email, "bestuurder_aangemaakt", "driver", d.id, after={"naam": d.name})
    return d.to_dict()


@router.put("/drivers/{did}")
def update_driver(did: int, body: DriverIn, user: User = Depends(require("bestuurders")), db: Session = Depends(get_db)):
    d = get_or_404(db, Driver, did, "Bestuurder")
    before = d.to_dict()
    for k, v in body.model_dump().items():
        setattr(d, k, v)
    db.commit()
    b, a = diff(before, d.to_dict())
    log(db, user.email, "bestuurder_gewijzigd", "driver", d.id, before=b, after=a)
    return d.to_dict()


# ------------------------------------------------------------------ favorieten (gedeeld)
class FavIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    address: str = Field(min_length=1, max_length=300)
    lat: float | None = None
    lon: float | None = None
    tijd_location_id: int | None = None


@router.get("/favorites")
def favorites(user: User = Depends(require("ritten:lezen")), db: Session = Depends(get_db)):
    return [f.to_dict() for f in db.query(Favorite).filter(Favorite.driver_id.is_(None)).order_by(Favorite.name)]


@router.post("/favorites")
def add_favorite(body: FavIn, user: User = Depends(require("ritten")), db: Session = Depends(get_db)):
    f = Favorite(**body.model_dump())
    db.add(f)
    db.commit()
    return f.to_dict()


@router.delete("/favorites/{fid}")
def del_favorite(fid: int, user: User = Depends(require("ritten")), db: Session = Depends(get_db)):
    f = get_or_404(db, Favorite, fid, "Favoriet")
    db.delete(f)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ hardwaremodules
class DeviceIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: str = Field("gps-box", pattern="^(gps-box|obd-ii)$")
    device_ident: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")
    vehicle_id: int | None = None
    active: bool = True
    auto_trips: bool = False  # ritten automatisch starten/stoppen op basis van de posities van de box
    driver_id: int | None = None  # bestuurder voor automatische ritten (leeg = vaste bestuurder van het voertuig)


@router.get("/hardware")
def devices(user: User = Depends(require("hardware")), db: Session = Depends(get_db)):
    return [{k: v for k, v in d.to_dict().items() if k not in ("token_hash", "auto_state")}
            | {"auto_status": (d.auto_state or {}).get("status")} for d in db.query(HardwareDevice).order_by(HardwareDevice.name)]


@router.post("/hardware")
def add_device(body: DeviceIn, request: Request, user: User = Depends(require("hardware")), db: Session = Depends(get_db)):
    if db.query(HardwareDevice).filter_by(device_ident=body.device_ident).first():
        raise HTTPException(409, "Dit apparaat-id bestaat al")
    tok = HardwareDevice.new_token()
    d = HardwareDevice(**body.model_dump(), token_hash=token_hash(tok))
    db.add(d)
    db.commit()
    log(db, user.email, "hardware_toegevoegd", "hardware", d.id, after={"naam": d.name, "voertuig": d.vehicle_id})
    base = str(request.base_url).rstrip("/")
    return {"id": d.id, "token": tok, "eenmalig": True,
            "osmand_url": f"{base}/api/hw/osmand/{tok}?id={d.device_ident}&lat={{lat}}&lon={{lon}}&timestamp={{timestamp}}&speed={{speed}}&accuracy={{accuracy}}",
            "uitleg": "Het token wordt maar één keer getoond. Stel de box/app in op het OsmAnd-protocol met deze URL."}


@router.put("/hardware/{hid}")
def update_device(hid: int, body: DeviceIn, user: User = Depends(require("hardware")), db: Session = Depends(get_db)):
    d = get_or_404(db, HardwareDevice, hid, "Apparaat")
    if body.auto_trips and not (body.vehicle_id and (body.driver_id or db.get(Vehicle, body.vehicle_id).driver_id)):
        raise HTTPException(422, "Voor automatische ritten zijn een voertuig en een bestuurder nodig (of een vaste bestuurder bij het voertuig)")
    if (d.vehicle_id, d.auto_trips) != (body.vehicle_id, body.auto_trips):
        d.auto_state = {}
    for k, v in body.model_dump().items():
        setattr(d, k, v)
    db.commit()
    log(db, user.email, "hardware_gewijzigd", "hardware", d.id)
    return {"ok": True}


@router.delete("/hardware/{hid}")
def delete_device(hid: int, bevestig: bool = False, user: User = Depends(require("hardware")), db: Session = Depends(get_db)):
    if not bevestig:
        raise HTTPException(428, "Bevestiging vereist (bevestig=true)")
    d = get_or_404(db, HardwareDevice, hid, "Apparaat")
    db.delete(d)
    db.commit()
    log(db, user.email, "hardware_verwijderd", "hardware", hid)
    return {"ok": True}
