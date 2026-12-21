"""Verzendcijfers. Uitsluitend gebaseerd op wat werkelijk is gebeurd (antwoorden van de SMTP-server, bounces,
afmeldingen). Er worden geen open-, klik-, spam- of verwijdercijfers getoond: die zijn niet betrouwbaar te meten
zonder tracking en worden daarom niet verzameld."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from .core.db import TZ
from .models import Campaign, Event, Message, SmtpAccount

KINDS = ["verzonden", "uitgesteld", "mislukt", "bounce", "onderdrukt", "afgemeld"]
LABELS = {"verzonden": "Verzonden", "uitgesteld": "Tijdelijke fouten", "mislukt": "Mislukt", "bounce": "Hard bounces",
          "onderdrukt": "Onderdrukt", "afgemeld": "Afmeldingen"}


def _bounds(s: date, e: date):
    return datetime.combine(s, time.min, TZ), datetime.combine(e + timedelta(days=1), time.min, TZ)


def period_stats(db: Session, s: date, e: date) -> dict:
    a, b = _bounds(s, e)
    evs = db.query(Event.ts, Event.kind, Event.account_id, Event.campaign_id).filter(Event.ts >= a, Event.ts < b).all()
    days = {}
    d = s
    while d <= e:
        days[d.isoformat()] = {k: 0 for k in KINDS}
        d += timedelta(days=1)
    tot = {k: 0 for k in KINDS}
    per_acc = defaultdict(lambda: {k: 0 for k in KINDS})
    per_camp = defaultdict(lambda: {k: 0 for k in KINDS})
    for ts, kind, acc, camp in evs:
        if kind not in tot:
            continue
        day = ts.astimezone(TZ).date().isoformat()
        days[day][kind] += 1
        tot[kind] += 1
        if acc:
            per_acc[acc][kind] += 1
        if camp:
            per_camp[camp][kind] += 1
    accs = {x.id: x.name for x in db.query(SmtpAccount)}
    camps = {x.id: x.name for x in db.query(Campaign)}
    return {
        "van": s.isoformat(), "tot": e.isoformat(), "totaal": tot,
        "per_dag": [{"datum": k, **v} for k, v in days.items()],
        "per_account": [{"account": accs.get(k, f"account {k} (verwijderd)"), **v} for k, v in sorted(per_acc.items())],
        "per_campagne": [{"campagne": camps.get(k, f"campagne {k} (verwijderd)"), **v} for k, v in sorted(per_camp.items())],
        "let_op": "Geen open-, klik- of spamcijfers: die worden niet gemeten. 'Verzonden' = geaccepteerd door de SMTP-server.",
    }


def queue_now(db: Session) -> dict:
    rows = db.query(Message.status, func.count(Message.id)).filter(
        Message.status.in_(["wachtrij", "uitgesteld", "bezig"])).group_by(Message.status).all()
    return {k: v for k, v in rows}
