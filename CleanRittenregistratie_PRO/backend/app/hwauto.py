"""Automatische ritten met een GPS-box / OBD-II-dongle (OsmAnd-protocol). Dezelfde detector als de app, op de server.
Posities buiten een rit worden alleen in het geheugen bekeken en niet opgeslagen; de detector bewaart enkel de laatste
parkeerpositie binnen de registratietijden (nodig als vertrekadres) en wist die buiten die tijden."""
import logging

from fastapi import HTTPException
from sqlalchemy.orm import Session

from . import autotrips as A, detector
from .core.db import now
from .models import Driver, HardwareDevice, Notification, Trip, Vehicle
from .services import active_trip, notify

log = logging.getLogger("clean.hwauto")


def _ctx(db: Session, d: Driver, v: Vehicle) -> dict:
    return {"places": [{"id": p.id, "lat": p.lat, "lon": p.lon, "radius": p.radius_m} for p in A.places_for(db, d)],
            "defaultVehicleId": v.id, "hardware": True}


def _driver(db: Session, dev: HardwareDevice) -> tuple[Driver | None, Vehicle | None]:
    if not dev.auto_trips or not dev.vehicle_id:
        return None, None
    v = db.get(Vehicle, dev.vehicle_id)
    d = db.get(Driver, dev.driver_id or (v.driver_id if v else None) or 0)
    return (d, v) if d and d.active and v and v.active else (None, None)


def process(db: Session, dev: HardwareDevice, ev: dict) -> None:
    d, v = _driver(db, dev)
    if not d:
        return
    state = dev.auto_state or detector.initial_state()
    state, actions = detector.step(state, ev, _ctx(db, d, v), A.detector_config(db))
    actor = f"gps-box:{dev.name}"
    for a in actions:
        try:
            _handle(db, dev, d, v, a, state, actor)
        except HTTPException as e:  # bv. al een handmatige rit bezig: melden, niet crashen
            key = f"hw-{dev.id}-{a['type']}-{e.detail}"[:200]
            if not db.query(Notification).filter_by(link=key).first():
                notify(db, f"GPS-box {dev.name}: automatische rit niet verwerkt", str(e.detail), link=key)
            db.rollback()
    dev.auto_state = state
    db.commit()


def _handle(db, dev, d, v, a, state, actor):
    odo = int(round(dev.last_odometer_km)) if dev.last_odometer_km is not None else None
    if a["type"] == "start":
        if active_trip(db, d.id) or db.query(Trip).filter_by(vehicle_id=v.id, status="actief").first():
            raise HTTPException(409, "Er loopt al een rit voor deze bestuurder of dit voertuig")
        A.auto_start(db, d, v, A._ms(a["at"]), a["lat"], a["lon"], "gps-box", a["warnings"], False, actor, odometer_km=odo)
    elif a["type"] in ("end", "discard"):
        t = db.query(Trip).filter_by(vehicle_id=v.id, status="actief", auto=True).first()
        if not t:
            return
        if a["type"] == "discard":
            A.auto_discard(db, t, a["reason"], actor)
        else:
            A.auto_end(db, t, A._ms(a["at"]), a["lat"], a["lon"], a["distKm"], a["tempStops"], a["tempStopMin"], a["warnings"],
                       actor, odometer_km=odo)
    elif a["type"] == "status":
        last = state.get("last") or {}
        A.set_live(db, d, a["status"], last.get("lat"), last.get("lon"), at=A._ms(a["t"]), place_id=a.get("placeId"),
                   vehicle_id=v.id, problem="Geen GPS van de box" if a["status"] == "probleem" else "")


def tick_all(db: Session) -> int:
    n = 0
    t = now().timestamp() * 1000
    for dev in db.query(HardwareDevice).filter(HardwareDevice.auto_trips.is_(True), HardwareDevice.active.is_(True)):
        if (dev.auto_state or {}).get("phase") in ("driving", "paused"):
            process(db, dev, {"type": "tick", "t": t})
            n += 1
    return n
