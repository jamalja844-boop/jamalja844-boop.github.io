"""Verwerking van bounceberichten (DSN, RFC 3464) die de mailserver terugstuurt.
Aanlevering via /api/v1/bounces (bv. met scripts/bounce_pipe.py vanuit Postfix) of via Berichten > Bounce verwerken."""
import email
import re
from email import policy

from sqlalchemy.orm import Session

from .models import Contact, Message
from .sender import event, norm, suppress


def parse_dsn(raw: bytes) -> dict:
    msg = email.message_from_bytes(raw, policy=policy.compat32)
    recipients, orig_id = [], ""
    for part in msg.walk():
        ct = part.get_content_type()
        if ct == "message/delivery-status":
            payload = part.get_payload()
            blocks = payload if isinstance(payload, list) else [email.message_from_string(str(payload))]
            for b in blocks:
                rcpt = (b.get("Final-Recipient") or b.get("Original-Recipient") or "")
                if rcpt:
                    recipients.append({"email": norm(rcpt.split(";")[-1].strip().strip("<>")), "action": (b.get("Action") or "").strip().lower(),
                                       "status": (b.get("Status") or "").strip(), "diagnose": (b.get("Diagnostic-Code") or "").strip()[:500]})
        elif ct in ("message/rfc822", "text/rfc822-headers"):
            p = part.get_payload()
            inner = p[0] if isinstance(p, list) and p else email.message_from_string(str(p))
            orig_id = orig_id or (inner.get("Message-ID") or "").strip()
    if not orig_id:
        m = re.search(r"^Message-ID:\s*(<[^>]+>)", raw.decode(errors="replace"), re.I | re.M)
        orig_id = m.group(1) if m else ""
    return {"ontvangers": recipients, "message_id": orig_id}


def process_dsn(db: Session, raw: bytes, source: str) -> dict:
    info = parse_dsn(raw)
    out = []
    for r in info["ontvangers"]:
        m = None
        if info["message_id"]:
            m = db.query(Message).filter_by(message_id=info["message_id"], to_email=r["email"]).first()
        if not m:
            m = db.query(Message).filter_by(to_email=r["email"], status="verzonden").order_by(Message.id.desc()).first()
        hard = r["action"] == "failed" and r["status"].startswith("5")
        if hard:
            suppress(db, r["email"], "hard_bounce", f"{r['status']} {r['diagnose']} ({source})")
            c = db.query(Contact).filter_by(email=r["email"]).first()
            if c and c.status == "actief":
                c.status = "bounce"
            if m:
                m.bounced, m.status, m.last_error = True, "bounce", f"Bounce {r['status']}: {r['diagnose']}"[:2000]
            event(db, "bounce", m, email=r["email"], detail=f"{r['status']} {r['diagnose']}")
        elif r["action"] in ("delayed", "failed"):
            event(db, "uitgesteld", m, email=r["email"], detail=f"extern {r['action']} {r['status']} {r['diagnose']}")
        out.append({**r, "hard_bounce": hard, "bericht_id": m.id if m else None})
    db.commit()
    return {"verwerkt": out, "message_id": info["message_id"]}
