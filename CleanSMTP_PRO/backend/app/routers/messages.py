"""Dashboard (alleen echte cijfers), berichten/wachtrij en webhooks."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.audit import log
from ..core.crypto import encrypt_str
from ..core.db import get_db, now, today
from ..core.models import User
from ..core.security import require
from ..models import Campaign, Event, Message, SenderDomain, SmtpAccount, Webhook, WebhookDelivery
from ..sender import process_queue, usage
from ..stats import period_stats, queue_now
from ..webhooks import EVENTS, deliver_one

router = APIRouter(prefix="/api", tags=["berichten"])


@router.get("/dashboard")
def dashboard(start: date | None = None, end: date | None = None, user: User = Depends(require("dashboard")),
              db: Session = Depends(get_db)):
    e = end or today()
    s = start or (e - timedelta(days=29))
    st = period_stats(db, s, e)
    accounts = [{"id": a.id, "name": a.name, "actief": a.active, "limit_hour": a.limit_hour, "limit_day": a.limit_day,
                 "gebruik": usage(db, a.id), "laatste_test_ok": a.last_test_ok} for a in db.query(SmtpAccount).order_by(SmtpAccount.name)]
    doms = [{"domain": d.domain, "dkim_sign": d.dkim_sign, "controle": {k: (d.check_result or {}).get(k, {}).get("ok")
                                                                        for k in ("spf", "dkim", "dmarc")}, "gecontroleerd": d.checked_at.isoformat() if d.checked_at else None}
            for d in db.query(SenderDomain)]
    failures = [m.public() for m in db.query(Message).filter(Message.status.in_(["mislukt", "uitgesteld"]))
                .order_by(Message.id.desc()).limit(10)]
    return {"periode": st, "wachtrij": queue_now(db), "accounts": accounts, "domeinen": doms, "recente_fouten": failures,
            "wacht_op_goedkeuring": db.query(Campaign).filter_by(status="ter_goedkeuring").count(),
            "lopende_campagnes": db.query(Campaign).filter_by(status="verzenden").count()}


@router.get("/messages")
def messages(status: str = "", q: str = "", campaign_id: int | None = None, transactional: bool | None = None, page: int = 1,
             user: User = Depends(require("berichten:lezen")), db: Session = Depends(get_db)):
    qr = db.query(Message)
    if status:
        qr = qr.filter(Message.status == status)
    if q:
        qr = qr.filter(Message.to_email.like(f"%{q.strip().lower()}%") | Message.subject.ilike(f"%{q.strip()}%") |
                       Message.ref.ilike(f"%{q.strip()}%"))
    if campaign_id:
        qr = qr.filter(Message.campaign_id == campaign_id)
    if transactional is not None:
        qr = qr.filter(Message.transactional.is_(transactional))
    total = qr.count()
    rows = qr.order_by(Message.id.desc()).offset((max(page, 1) - 1) * 50).limit(50).all()
    return {"totaal": total, "berichten": [m.public() for m in rows]}


@router.get("/messages/{mid}")
def message(mid: int, user: User = Depends(require("berichten:lezen")), db: Session = Depends(get_db)):
    m = db.get(Message, mid) or _404()
    d = m.public(full=True)
    d["gebeurtenissen"] = [e.to_dict() for e in db.query(Event).filter_by(message_id=mid).order_by(Event.id)]
    return d


@router.post("/messages/{mid}/retry")
def retry(mid: int, user: User = Depends(require("berichten")), db: Session = Depends(get_db)):
    m = db.get(Message, mid) or _404()
    if m.status != "mislukt":
        raise HTTPException(409, "Alleen mislukte berichten kunnen opnieuw worden aangeboden")
    if m.bounced:
        raise HTTPException(409, "Dit adres gaf een hard bounce; haal het eerst van de onderdrukkingslijst als het adres weer geldig is")
    m.status, m.attempts, m.next_attempt_at, m.finished_at = "wachtrij", 0, now(), None
    db.commit()
    log(db, user.email, "bericht_opnieuw", "bericht", mid)
    return m.public()


@router.post("/messages/{mid}/cancel")
def cancel(mid: int, user: User = Depends(require("berichten")), db: Session = Depends(get_db)):
    m = db.get(Message, mid) or _404()
    if m.status not in ("wachtrij", "uitgesteld"):
        raise HTTPException(409, "Alleen berichten in de wachtrij kunnen worden geannuleerd")
    m.status, m.last_error, m.finished_at = "geannuleerd", f"Geannuleerd door {user.email}", now()
    db.commit()
    log(db, user.email, "bericht_geannuleerd", "bericht", mid)
    return m.public()


@router.post("/queue/run")
def run_queue(user: User = Depends(require("berichten")), db: Session = Depends(get_db)):
    """Start direct een verzendronde (anders elke 30 seconden automatisch)."""
    from ..sender import start_due_campaigns
    started = start_due_campaigns()
    res = process_queue()
    return {"campagnes_gestart": started, **res}


# ------------------------------------------------------------------ webhooks
class HookIn(BaseModel):
    name: str
    url: str
    events: list[str]
    secret: str | None = None
    active: bool = True


def _hook_check(b: HookIn):
    if not (b.url.startswith("https://") or b.url.startswith("http://localhost") or b.url.startswith("http://127.0.0.1")):
        raise HTTPException(422, "Gebruik een https-adres (http alleen voor localhost)")
    bad = [e for e in b.events if e not in EVENTS and e != "*"]
    if bad or not b.events:
        raise HTTPException(422, f"Ongeldige gebeurtenissen: {bad or 'geen gekozen'}")


@router.get("/webhooks")
def hooks(user: User = Depends(require("webhooks:lezen")), db: Session = Depends(get_db)):
    return {"gebeurtenissen": EVENTS, "webhooks": [w.public() | {"geheim_ingesteld": bool(w.secret)} for w in db.query(Webhook)]}


@router.post("/webhooks")
def create_hook(body: HookIn, user: User = Depends(require("webhooks")), db: Session = Depends(get_db)):
    _hook_check(body)
    w = Webhook(name=body.name[:120], url=body.url, events=body.events, active=body.active,
                secret=encrypt_str(body.secret) if body.secret else None)
    db.add(w)
    db.commit()
    log(db, user.email, "webhook_aangemaakt", "webhook", w.id, after=w.public())
    return w.public()


@router.put("/webhooks/{wid}")
def update_hook(wid: int, body: HookIn, user: User = Depends(require("webhooks")), db: Session = Depends(get_db)):
    _hook_check(body)
    w = db.get(Webhook, wid) or _404()
    w.name, w.url, w.events, w.active = body.name[:120], body.url, body.events, body.active
    if body.secret not in (None, "", "••••••"):
        w.secret = encrypt_str(body.secret)
    db.commit()
    log(db, user.email, "webhook_gewijzigd", "webhook", w.id, after=w.public())
    return w.public()


@router.delete("/webhooks/{wid}")
def delete_hook(wid: int, user: User = Depends(require("webhooks")), db: Session = Depends(get_db)):
    w = db.get(Webhook, wid) or _404()
    db.delete(w)
    db.commit()
    log(db, user.email, "webhook_verwijderd", "webhook", wid)
    return {"ok": True}


@router.post("/webhooks/{wid}/ping")
def ping(wid: int, user: User = Depends(require("webhooks")), db: Session = Depends(get_db)):
    w = db.get(Webhook, wid) or _404()
    d = WebhookDelivery(webhook_id=w.id, event="ping", payload={"gebeurtenis": "ping", "tijd": now().isoformat(), "door": user.email})
    db.add(d)
    db.flush()
    deliver_one(db, d)
    if d.status != "geleverd":
        d.status = "mislukt"  # een testping wordt niet herhaald
    db.commit()
    return d.to_dict()


@router.get("/webhooks/{wid}/deliveries")
def deliveries(wid: int, user: User = Depends(require("webhooks:lezen")), db: Session = Depends(get_db)):
    return [d.to_dict() for d in db.query(WebhookDelivery).filter_by(webhook_id=wid).order_by(WebhookDelivery.id.desc()).limit(100)]


def _404():
    raise HTTPException(404, "Niet gevonden")
