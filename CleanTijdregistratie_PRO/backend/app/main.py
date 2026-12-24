"""CLEAN TIJDREGISTRATIE PRO - start met:  uvicorn app.main:app --port 8120"""
from datetime import datetime, timedelta
from pathlib import Path

from .core import hooks
from .core.db import TZ, SessionLocal, now
from .core.factory import create_app
from .core.models import StoredFile
from .models import ClientAction, Employee, LeaveRequest, Notification, TimeEntry, WeekSheet
from .routers import integration, master, me, nfc, office, reports, weeks
from .services import notify, reg_settings


@hooks.retention("werkfotos", "Werkfoto's bij registraties", 365)
def _purge_photos(db, cutoff):
    from .core.files import remove_file
    n = 0
    for f in db.query(StoredFile).filter(StoredFile.owner_type == "time_entry", StoredFile.created_at < cutoff):
        remove_file(db, f, commit=False)
        n += 1
    return n


@hooks.retention("offline_acties", "Technisch logboek offline synchronisatie", 30)
def _purge_actions(db, cutoff):
    return db.query(ClientAction).filter(ClientAction.received_at < cutoff).delete()


@hooks.retention("meldingen", "Meldingen in de app", 180)
def _purge_notifications(db, cutoff):
    return db.query(Notification).filter(Notification.created_at < cutoff).delete()


@hooks.retention("ziekmeldingen", "Ziekmeldingen (na herstel)", 730)
def _purge_sick(db, cutoff):
    return db.query(LeaveRequest).filter(LeaveRequest.kind == "ziek", LeaveRequest.status == "hersteld",
                                         LeaveRequest.created_at < cutoff).delete()


@hooks.retention("registraties", "Urenregistraties en weekbriefjes (fiscale bewaarplicht 7 jaar)", 2557)
def _purge_entries(db, cutoff):
    d = cutoff.date()
    y, w, _ = d.isocalendar()
    n = db.query(WeekSheet).filter(WeekSheet.year * 100 + WeekSheet.week < y * 100 + w).delete()
    return n + db.query(TimeEntry).filter(TimeEntry.work_date < d, TimeEntry.end_at.isnot(None)).delete()


def _privacy(db, user):
    if not user.person_id:
        return {}
    e = db.get(Employee, user.person_id)
    entries = db.query(TimeEntry).filter_by(employee_id=user.person_id).all()
    return {"medewerker": e.to_dict() if e else None,
            "registraties": [x.to_dict() for x in entries],
            "verlof_en_ziekte": [l.to_dict() for l in db.query(LeaveRequest).filter_by(employee_id=user.person_id)]}


hooks.PRIVACY_EXPORTERS.append(_privacy)


def _guard(db, user):
    if user.person_id and db.query(TimeEntry).filter_by(employee_id=user.person_id).first():
        return "Aan deze gebruiker zijn urenregistraties gekoppeld (bewaarplicht)."
    return None


hooks.USER_DELETE_GUARDS.append(_guard)


def _status(db):
    cfg = reg_settings(db)
    return {"naam": "Locatiecontrole bij inklokken", "ok": True, "detail": f"stand: {cfg.get('locatiecontrole')}. "
            "Er wordt alleen op het moment van in-/uitklokken een afstand berekend; geen locatievolging."}


hooks.STATUS_CHECKS.append(_status)


def _jobs(scheduler):
    @scheduler.every(900, "Vergeten uitklokken signaleren")
    def _forgotten():
        with SessionLocal() as db:
            hrs = float(reg_settings(db).get("vergeten_uitklokken_na_uren", 14))
            for e in db.query(TimeEntry).filter(TimeEntry.end_at.is_(None), TimeEntry.start_at < now() - timedelta(hours=hrs)):
                key = f"vergeten-{e.id}"
                if not db.query(Notification).filter_by(link=key).first():
                    notify(db, f"Vergeten uit te klokken? {e.employee.name}", f"Ingeklokt sinds {e.start_at.astimezone(TZ):%d-%m %H:%M} bij {e.location.name}", link=key)
                    notify(db, "Bent u vergeten uit te klokken?", f"U bent nog ingeklokt bij {e.location.name}.", employee_id=e.employee_id, link=key + "-mw")


WEB = Path(__file__).resolve().parent.parent / "web"
app = create_app([master.router, me.router, nfc.router, nfc.wellknown, office.router, weeks.router, reports.router, integration.router], WEB, [_jobs])
