"""Webhooks: werkelijke gebeurtenissen (verzonden, uitgesteld, mislukt, bounce, onderdrukt, afgemeld, aangemeld)
worden met een HMAC-SHA256-handtekening (header X-Clean-Signature: sha256=...) naar een ingestelde URL gestuurd."""
import hashlib
import hmac
import json
from datetime import timedelta

import httpx
from sqlalchemy.orm import Session

from .core.crypto import decrypt_str
from .core.db import SessionLocal, now
from .models import Webhook, WebhookDelivery

EVENTS = {"verzonden": "Bericht geaccepteerd door de SMTP-server", "uitgesteld": "Tijdelijke fout, wordt opnieuw geprobeerd",
          "mislukt": "Definitief niet verzonden", "bounce": "Hard bounce (adres bestaat niet / geweigerd)",
          "onderdrukt": "Niet verzonden: adres op onderdrukkingslijst", "afgemeld": "Contact heeft zich afgemeld",
          "aangemeld": "Contact heeft aanmelding bevestigd"}
WAITS = [1, 5, 30, 120, 720]
MAX_ATTEMPTS = 6


def emit(db: Session, kind: str, payload: dict):
    for w in db.query(Webhook).filter(Webhook.active.is_(True)).all():
        if kind in (w.events or []) or "*" in (w.events or []):
            db.add(WebhookDelivery(webhook_id=w.id, event=kind, payload=payload))


def sign(secret: str, ts: str, body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode(), ts.encode() + b"." + body, hashlib.sha256).hexdigest()


def deliver_one(db: Session, d: WebhookDelivery, client: httpx.Client | None = None):
    w = db.get(Webhook, d.webhook_id)
    body = json.dumps(d.payload, ensure_ascii=False, separators=(",", ":")).encode()
    ts = str(int(now().timestamp()))
    headers = {"Content-Type": "application/json", "X-Clean-Event": d.event, "X-Clean-Timestamp": ts,
               "X-Clean-Delivery": str(d.id), "User-Agent": "CLEAN-SMTP-PRO-Webhook/1.0"}
    secret = decrypt_str(w.secret) if w and w.secret else ""
    if secret:
        headers["X-Clean-Signature"] = sign(secret, ts, body)
    d.attempts += 1
    try:
        r = (client or httpx).post(w.url, content=body, headers=headers, timeout=10)
        d.response_code = r.status_code
        if 200 <= r.status_code < 300:
            d.status, d.error = "geleverd", ""
            return
        d.error = f"HTTP {r.status_code}: {r.text[:300]}"
    except httpx.HTTPError as e:
        d.error = f"{type(e).__name__}: {e}"[:500]
    if d.attempts >= MAX_ATTEMPTS:
        d.status = "mislukt"
    else:
        d.next_attempt_at = now() + timedelta(minutes=WAITS[min(d.attempts - 1, len(WAITS) - 1)])


def deliver_pending(limit: int = 100) -> int:
    n = 0
    with SessionLocal() as db, httpx.Client() as client:
        for d in (db.query(WebhookDelivery).filter(WebhookDelivery.status == "wachtrij", WebhookDelivery.next_attempt_at <= now())
                  .order_by(WebhookDelivery.id).limit(limit).all()):
            deliver_one(db, d, client)
            db.commit()
            n += 1
    return n
