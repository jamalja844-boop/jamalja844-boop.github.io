"""CLEAN RITTENREGISTRATIE PRO - start met:  uvicorn app.main:app --port 8130"""
from datetime import timedelta
from pathlib import Path

from . import ocr
from .core import hooks
from .core.db import SessionLocal, now
from .core.factory import create_app
from .core.models import StoredFile
from .models import ClientAction, Driver, Expense, LiveState, Notification, Place, Trip, TripPoint
from .routers import auto, fleet, integration, me, places, reports, trips
from .services import cfg, notify, reminders


@hooks.retention("gps_routes", "GPS-punten van ritten (de rit zelf blijft bewaard)", 90)
def _purge_points(db, cutoff):
    return db.query(TripPoint).filter(TripPoint.at < cutoff).delete()


@hooks.retention("km_fotos", "Foto's van km-standen", 400)
def _purge_km_photos(db, cutoff):
    from .core.files import remove_file
    n = 0
    for f in db.query(StoredFile).filter(StoredFile.owner_type.in_(["trip", "km_foto", "bon_foto"]), StoredFile.created_at < cutoff):
        remove_file(db, f, commit=False)
        n += 1
    return n


@hooks.retention("offline_acties", "Technisch logboek offline synchronisatie", 30)
def _purge_actions(db, cutoff):
    return db.query(ClientAction).filter(ClientAction.received_at < cutoff).delete()


@hooks.retention("live_status", "Laatste live-status (positie) van bestuurders", 2)
def _purge_live(db, cutoff):
    return db.query(LiveState).filter(LiveState.updated_at < cutoff).delete()


@hooks.retention("meldingen", "Meldingen in de app", 180)
def _purge_notifications(db, cutoff):
    return db.query(Notification).filter(Notification.created_at < cutoff).delete()


@hooks.retention("ritten", "Ritten en kosten (Belastingdienst: tot 5 jaar na het kalenderjaar; fiscaal 7 jaar)", 2557)
def _purge_trips(db, cutoff):
    d = cutoff.date()
    n = db.query(Expense).filter(Expense.expense_date < d).delete()
    return n + db.query(Trip).filter(Trip.trip_date < d, Trip.status != "actief").delete()


def _privacy(db, user):
    if not user.person_id:
        return {}
    d = db.get(Driver, user.person_id)
    return {"bestuurder": d.to_dict() if d else None,
            "ritten": [t.to_dict() for t in db.query(Trip).filter_by(driver_id=user.person_id)],
            "gps_punten": db.query(TripPoint).join(Trip).filter(Trip.driver_id == user.person_id).count(),
            "kosten": [e.to_dict() for e in db.query(Expense).filter_by(driver_id=user.person_id)],
            "eigen_locaties": [p.to_dict() for p in db.query(Place).filter_by(driver_id=user.person_id)],
            "live_status": (db.get(LiveState, user.person_id).to_dict() if db.get(LiveState, user.person_id) else None),
            "automatisch": {"aan": d.auto_enabled if d else False,
                            "toestemming_op": d.auto_consent_at.isoformat() if d and d.auto_consent_at else None}}


hooks.PRIVACY_EXPORTERS.append(_privacy)


def _guard(db, user):
    if user.person_id and db.query(Trip).filter_by(driver_id=user.person_id).first():
        return "Aan deze gebruiker zijn ritten gekoppeld (fiscale bewaarplicht)."
    return None


hooks.USER_DELETE_GUARDS.append(_guard)


def _status_gps(db):
    g = cfg(db, "gps")
    a = cfg(db, "automatisch")
    n = db.query(Driver).filter_by(auto_enabled=True).count()
    return {"naam": "GPS-registratie", "ok": True,
            "detail": f"stand: {g.get('modus')}. Routes alleen tijdens zakelijke ritten; privéritten zonder route. "
                      f"Automatisch: {'toegestaan' if a.get('toegestaan', True) else 'uit'}, door {n} bestuurder(s) aangezet, "
                      f"registratietijden {a.get('registratie_van')}–{a.get('registratie_tot')}."}


def _status_geocode(db):
    a = cfg(db, "adressen")
    on = a.get("opzoeken") == "pdok"
    return {"naam": "Adressen opzoeken (PDOK Locatieserver)", "ok": True,
            "detail": "aan: vertrek- en aankomstpunten worden zonder persoonsgegevens naar de gratis PDOK-dienst gestuurd" if on
            else "uit: alleen bekende locaties; overige plekken benoemt de bestuurder achteraf"}


def _status_ocr(db):
    s = ocr.status()
    return {"naam": "Tekstherkenning (Tesseract OCR)", "ok": s["beschikbaar"], "detail": s.get("detail") or f"versie {s.get('versie')}"}


hooks.STATUS_CHECKS += [_status_gps, _status_ocr, _status_geocode]


def _jobs(scheduler):
    @scheduler.every(3600, "Herinneringen voertuigen en documenten")
    def _remind():
        with SessionLocal() as db:
            for r in reminders(db):
                key = f"herinnering-{r['soort']}-{r['onderwerp']}-{r['datum'] or 'km'}"[:200]
                if not db.query(Notification).filter_by(link=key).first():
                    notify(db, r["tekst"], "Zie Voertuigen in Rittenregistratie.", link=key)

    @scheduler.every(60, "Automatische ritten GPS-boxen (stilstand)")
    def _hw_tick():
        from .hwauto import tick_all
        with SessionLocal() as db:
            tick_all(db)

    @scheduler.every(1800, "Vergeten rit te beëindigen")
    def _forgotten():
        with SessionLocal() as db:
            for t in db.query(Trip).filter(Trip.status == "actief", Trip.start_at < now() - timedelta(hours=12)):
                key = f"vergeten-rit-{t.id}"
                if not db.query(Notification).filter_by(link=key).first():
                    notify(db, f"Rit {t.number} loopt al meer dan 12 uur", f"{t.driver.name}, {t.vehicle.plate}", link=key)
                    notify(db, "Bent u vergeten uw rit te beëindigen?", f"Rit {t.number} met {t.vehicle.plate}", driver_id=t.driver_id, link=key + "-b")


WEB = Path(__file__).resolve().parent.parent / "web"
app = create_app([fleet.router, trips.router, me.router, auto.router, places.router, reports.router, integration.router], WEB, [_jobs])
