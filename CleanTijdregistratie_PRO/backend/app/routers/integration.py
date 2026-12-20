"""Koppelings-API (met API-sleutel) voor Rittenregistratie PRO en CLEAN BUSINESS PRO.

Werkstroom 'rit naar klant -> inklokken -> uitklokken -> nieuwe rit': de Ritten-app roept na het beëindigen van een
rit /api/v1/clock-in aan met het personeelsnummer en de locatie. Reistijd en werktijd blijven gescheiden: de rit
staat in Rittenregistratie, de werktijd hier; het ritnummer wordt alleen als verwijzing bewaard.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import calc
from ..core.audit import log
from ..core.db import get_db
from ..core.models import ApiKey
from ..core.security import require_api
from ..models import Employee, Location, TimeEntry
from ..services import active_entry, clock_in, clock_out, compute

router = APIRouter(prefix="/api/v1", tags=["koppeling"])


def _emp(db: Session, nr: str) -> Employee:
    e = db.query(Employee).filter_by(personnel_number=nr).first()
    if not e:
        raise HTTPException(404, "Onbekend personeelsnummer")
    return e


@router.get("/employees")
def employees(key: ApiKey = Depends(require_api("medewerkers:lezen")), db: Session = Depends(get_db)):
    return [{"personeelsnummer": e.personnel_number, "naam": e.name, "actief": e.active} for e in db.query(Employee).order_by(Employee.name)]


@router.get("/locations")
def locations(key: ApiKey = Depends(require_api("locaties:lezen")), db: Session = Depends(get_db)):
    return [{"id": l.id, "naam": l.name, "klant": l.customer.name, "adres": l.address, "postcode": l.postal_code,
             "plaats": l.city, "lat": l.lat, "lon": l.lon} for l in db.query(Location).filter_by(active=True)]


class ClockIn(BaseModel):
    personeelsnummer: str
    location_id: int
    ritnummer: str = ""


@router.post("/clock-in")
def api_clock_in(body: ClockIn, key: ApiKey = Depends(require_api("inklokken")), db: Session = Depends(get_db)):
    emp = _emp(db, body.personeelsnummer)
    loc = db.get(Location, body.location_id)
    if not loc:
        raise HTTPException(404, "Locatie niet gevonden")
    e = clock_in(db, emp, loc, "koppeling", remarks=f"Ingeklokt na rit {body.ritnummer}" if body.ritnummer else "",
                 external_ref=body.ritnummer)
    log(db, f"api:{key.name}", "ingeklokt_via_koppeling", "time_entry", e.id, after={"rit": body.ritnummer})
    return {"entry_id": e.id, "start": e.start_at.isoformat(), "locatie": loc.name}


class ClockOut(BaseModel):
    personeelsnummer: str


@router.post("/clock-out")
def api_clock_out(body: ClockOut, key: ApiKey = Depends(require_api("inklokken")), db: Session = Depends(get_db)):
    emp = _emp(db, body.personeelsnummer)
    e = clock_out(db, emp)
    log(db, f"api:{key.name}", "uitgeklokt_via_koppeling", "time_entry", e.id)
    return {"entry_id": e.id, "eind": e.end_at.isoformat()}


@router.get("/status/{nr}")
def api_status(nr: str, key: ApiKey = Depends(require_api("inklokken")), db: Session = Depends(get_db)):
    emp = _emp(db, nr)
    cur = active_entry(db, emp.id)
    return {"ingeklokt": bool(cur), "location_id": cur.location_id if cur else None,
            "sinds": cur.start_at.isoformat() if cur else None}


@router.get("/hours")
def api_hours(start: date, end: date, key: ApiKey = Depends(require_api("registraties:lezen")), db: Session = Depends(get_db)):
    """Goedgekeurde uren per klant/medewerker (bv. voor facturatie in CLEAN BUSINESS PRO). Geen loongegevens."""
    rows = [r for r in compute(db, start, end, statuses=("goedgekeurd",))]
    return {"per_klant": {k: v["uren"] for k, v in calc.totals(rows, "klant").items()},
            "regels": [{k: r[k] for k in ("id", "datum", "personeelsnummer", "medewerker", "klant", "object", "uren")} for r in rows]}
