"""Koppelings-API's.

/api/v1/...  met API-sleutel (X-API-Key) voor CLEAN BUSINESS PRO e.d.: ritten, voertuigen, kosten (alleen lezen).
/api/hw/...  hardwaremodule: GPS-box of OBD-II-dongle met het open OsmAnd-protocol (ook gebruikt door Traccar Client).
             Posities worden ALLEEN opgeslagen tijdens een actieve zakelijke rit met dat voertuig; al het andere wordt
             direct weggegooid en alleen geteld. Zo wordt buiten registratietijd en tijdens privéritten niets vastgelegd.
"""
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.crypto import token_hash
from ..core.db import get_db, now
from ..core.models import ApiKey
from ..core.security import require_api
from ..models import Expense, HardwareDevice, Trip, Vehicle
from ..services import add_points, summary

router = APIRouter(tags=["koppeling"])


@router.get("/api/v1/trips")
def api_trips(d_from: date, d_to: date, key: ApiKey = Depends(require_api("ritten:lezen")), db: Session = Depends(get_db)):
    s = summary(db, d_from, d_to)
    return {k: s[k] for k in ("ritten", "km", "zakelijk_km", "prive_km", "aantal_ritten")}


@router.get("/api/v1/vehicles")
def api_vehicles(key: ApiKey = Depends(require_api("voertuigen:lezen")), db: Session = Depends(get_db)):
    return [{"kenteken": v.plate, "merk": v.brand, "model": v.model, "eigendom": v.ownership, "actief": v.active,
             "apk": v.apk_expiry.isoformat() if v.apk_expiry else None} for v in db.query(Vehicle).order_by(Vehicle.plate)]


@router.get("/api/v1/expenses")
def api_expenses(d_from: date, d_to: date, key: ApiKey = Depends(require_api("kosten:lezen")), db: Session = Depends(get_db)):
    q = db.query(Expense).filter(Expense.expense_date >= d_from, Expense.expense_date <= d_to, Expense.status == "goedgekeurd")
    return [{"datum": e.expense_date.isoformat(), "soort": e.category, "bedrag": float(e.amount), "btw": float(e.vat),
             "voertuig": e.vehicle.plate if e.vehicle else None, "leverancier": e.supplier} for e in q]


def _ts(v) -> datetime:
    if v is None or v == "":
        return now()
    s = str(v)
    if s.replace(".", "").isdigit():
        x = float(s)
        return datetime.fromtimestamp(x / 1000 if x > 1e11 else x, tz=timezone.utc)
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


@router.get("/api/hw/osmand/{token}")
async def osmand_get(token: str, request: Request, db: Session = Depends(get_db)):
    return await osmand(token, request, db)


@router.post("/api/hw/osmand/{token}")
async def osmand_post(token: str, request: Request, db: Session = Depends(get_db)):
    return await osmand(token, request, db)


async def osmand(token: str, request: Request, db: Session):
    params = dict(request.query_params)
    if request.method == "POST":
        try:
            form = await request.form()
            params.update({k: str(v) for k, v in form.items()})
        except Exception:
            pass
    dev = db.query(HardwareDevice).filter_by(token_hash=token_hash(token)).first()
    if not dev or not dev.active or (params.get("id") and params["id"] != dev.device_ident):
        raise HTTPException(401, "Onbekend of inactief apparaat")
    dev.last_seen = now()
    trip = db.query(Trip).filter_by(vehicle_id=dev.vehicle_id, status="actief").first() if dev.vehicle_id else None
    try:
        pt = {"at": _ts(params.get("timestamp")), "lat": float(params["lat"]), "lon": float(params["lon"]),
              "accuracy": float(params["accuracy"]) if params.get("accuracy") else None,
              "speed": float(params["speed"]) if params.get("speed") else None}
    except (KeyError, ValueError):
        db.commit()
        raise HTTPException(400, "lat/lon ontbreken of ongeldig")
    if params.get("odometer"):  # Traccar-conventie: meters
        try:
            dev.last_odometer_km = float(params["odometer"]) / 1000
        except ValueError:
            pass
    if dev.auto_trips:
        from .. import hwauto
        ign = str(params.get("ignition", "")).lower()
        if ign in ("true", "false", "1", "0"):
            hwauto.process(db, dev, {"type": "bt", "t": pt["at"].timestamp() * 1000, "connected": ign in ("true", "1"),
                                     "vehicleId": dev.vehicle_id})
        hwauto.process(db, dev, {"type": "loc", "t": pt["at"].timestamp() * 1000, "lat": pt["lat"], "lon": pt["lon"],
                                 "acc": pt["accuracy"], "speed": pt["speed"]})
        trip = db.query(Trip).filter_by(vehicle_id=dev.vehicle_id, status="actief").first()
    ok, skipped = add_points(db, trip, [pt], "hardware")
    dev.accepted += ok
    dev.discarded += skipped
    db.commit()
    return {"opgeslagen": ok}
