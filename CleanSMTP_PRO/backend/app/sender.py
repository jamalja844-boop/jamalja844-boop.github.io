"""Wachtrij en verzending.

Regels die hier (in de backend) worden afgedwongen:
- Nooit verzenden naar adressen op de onderdrukkingslijst (afgemeld, hard bounce, klacht, handmatig).
- Campagnes alleen na goedkeuring, alleen aan actieve contacten met grondslag 'toestemming' of 'klant',
  altijd met afmeldlink en List-Unsubscribe (RFC 8058 one-click).
- Per SMTP-account een uur- en daglimiet; een bericht blijft bij zijn eigen account (geen rotatie om limieten
  van een provider te omzeilen). Bij een bereikte limiet wacht het bericht tot het volgende venster.
- Tijdelijke fouten (4xx, verbinding) worden later opnieuw geprobeerd; permanente fouten (5xx) niet.
"""
import logging
import smtplib
import socket
import ssl
import threading
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid

from sqlalchemy import func
from sqlalchemy.orm import Session

from . import render
from .config import SETTINGS_DEFAULTS
from .core.audit import get_setting
from .core.crypto import decrypt_str, load_bytes
from .core.db import SessionLocal, now
from .core.models import StoredFile
from .models import Campaign, Contact, Event, ListMember, Message, SenderDomain, SmtpAccount, Suppression
from .webhooks import emit

log = logging.getLogger("clean.smtp")
_lock = threading.Lock()
TIMEOUT = 30


def cfg(db: Session, key: str) -> dict:
    return get_setting(db, key, SETTINGS_DEFAULTS[key])


def norm(email: str) -> str:
    return (email or "").strip().lower()


def is_suppressed(db: Session, email: str) -> Suppression | None:
    return db.query(Suppression).filter_by(email=norm(email)).first()


def suppress(db: Session, email: str, reason: str, detail: str = "", actor: str = "systeem") -> Suppression:
    s = is_suppressed(db, email)
    if not s:
        s = Suppression(email=norm(email), reason=reason, detail=detail[:2000], created_by=actor)
        db.add(s)
        db.flush()
    return s


def event(db: Session, kind: str, m: Message | None = None, email: str = "", detail: str = "", campaign_id=None, account_id=None):
    e = Event(kind=kind, message_id=m.id if m else None, campaign_id=m.campaign_id if m else campaign_id,
              account_id=m.account_id if m else account_id, email=(m.to_email if m else email), detail=detail[:2000])
    db.add(e)
    emit(db, kind, {"gebeurtenis": kind, "bericht_id": e.message_id, "campagne_id": e.campaign_id, "email": e.email,
                    "ref": m.ref if m else "", "detail": e.detail, "tijd": now().isoformat()})
    return e


# ------------------------------------------------------------------ SMTP-verbinding
def connect(acc: SmtpAccount) -> smtplib.SMTP:
    ctx = ssl.create_default_context()
    if acc.security == "ssl":
        s = smtplib.SMTP_SSL(acc.host, acc.port, context=ctx, timeout=TIMEOUT)
    else:
        s = smtplib.SMTP(acc.host, acc.port, timeout=TIMEOUT)
        s.ehlo()
        if acc.security == "starttls":
            s.starttls(context=ctx)
            s.ehlo()
    if acc.username:
        s.login(acc.username, decrypt_str(acc.password) or "")
    return s


def test_connection(acc: SmtpAccount) -> tuple[bool, str]:
    try:
        s = connect(acc)
        code, _ = s.noop()
        ext = ", ".join(sorted(k for k in (s.esmtp_features or {}).keys()))[:300]
        s.quit()
        sec = {"ssl": "SSL/TLS", "starttls": "STARTTLS", "geen": "zonder versleuteling"}.get(acc.security, acc.security)
        return True, f"Verbinding gelukt ({sec}, NOOP {code}). Ondersteund: {ext or '-'}"
    except smtplib.SMTPAuthenticationError as e:
        return False, f"Inloggen geweigerd: {e.smtp_code} {e.smtp_error.decode(errors='replace') if isinstance(e.smtp_error, bytes) else e.smtp_error}"
    except ssl.SSLError as e:
        return False, f"TLS/SSL-fout: {e}. Controleer poort (465 = SSL, 587 = STARTTLS) en certificaat."
    except (socket.timeout, TimeoutError):
        return False, "Time-out: server niet bereikbaar (firewall of verkeerde poort?)"
    except OSError as e:
        return False, f"Verbinding mislukt: {e}"
    except smtplib.SMTPException as e:
        return False, f"SMTP-fout: {e}"


# ------------------------------------------------------------------ bericht opbouwen
def dkim_for(db: Session, from_email: str) -> SenderDomain | None:
    dom = norm(from_email).split("@")[-1]
    d = db.query(SenderDomain).filter_by(domain=dom).first()
    return d if d and d.dkim_sign and d.dkim_private else None


def build(db: Session, m: Message, acc: SmtpAccount, contact: Contact | None) -> bytes:
    msg = EmailMessage()
    msg["From"] = formataddr((acc.from_name, acc.from_email))
    msg["To"] = formataddr((m.to_name, m.to_email)) if m.to_name else m.to_email
    msg["Subject"] = m.subject
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = m.message_id or make_msgid(domain=acc.from_email.split("@")[-1])
    if acc.reply_to:
        msg["Reply-To"] = acc.reply_to
    if m.ref:
        msg["X-Clean-Ref"] = m.ref[:120]
    if not m.transactional and contact:
        url = render.unsubscribe_url(contact.token)
        msg["List-Unsubscribe"] = f"<{url}>, <mailto:{acc.reply_to or acc.from_email}?subject=afmelden>"
        msg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
        msg["Precedence"] = "bulk"
    else:
        msg["Auto-Submitted"] = "auto-generated"
    msg.set_content(m.text or render.html_to_text(m.html) or " ")
    if m.html:
        msg.add_alternative(m.html, subtype="html")
    for fid in m.attachments or []:
        f = db.get(StoredFile, fid)
        if f:
            maintype, _, subtype = f.mime.partition("/")
            msg.add_attachment(load_bytes(f.path), maintype=maintype, subtype=subtype or "octet-stream", filename=f.filename)
    m.message_id = msg["Message-ID"]
    raw = msg.as_bytes(policy=msg.policy.clone(linesep="\r\n"))
    dom = dkim_for(db, acc.from_email)
    if dom:
        import dkim
        heads = [b"from", b"to", b"subject", b"date", b"message-id", b"reply-to", b"mime-version", b"content-type",
                 b"list-unsubscribe", b"list-unsubscribe-post"]
        sig = dkim.sign(raw, dom.dkim_selector.encode(), dom.domain.encode(), decrypt_str(dom.dkim_private).encode(),
                        include_headers=[h for h in heads if h.decode() in {k.lower() for k in msg.keys()}])
        raw = sig + raw
    return raw


# ------------------------------------------------------------------ wachtrij
def default_account(db: Session) -> SmtpAccount | None:
    aid = cfg(db, "verzending").get("transactioneel_account_id")
    acc = db.get(SmtpAccount, aid) if aid else None
    if acc and acc.active:
        return acc
    return (db.query(SmtpAccount).filter(SmtpAccount.active.is_(True), SmtpAccount.purpose.in_(["transactioneel", "beide"]))
            .order_by(SmtpAccount.id).first())


def enqueue(db: Session, *, to: str, subject: str, html: str = "", text: str = "", account: SmtpAccount, transactional: bool,
            ref: str = "", to_name: str = "", attachments=None, campaign_id=None, contact_id=None, api_key_id=None,
            at: datetime | None = None) -> Message:
    m = Message(to_email=norm(to), to_name=to_name[:200], subject=subject[:300], html=html, text=text, account_id=account.id,
                transactional=transactional, ref=(ref or "")[:120], attachments=attachments or [], campaign_id=campaign_id,
                contact_id=contact_id, api_key_id=api_key_id, next_attempt_at=at or now())
    db.add(m)
    db.flush()
    s = is_suppressed(db, m.to_email)
    # Afmeldingen gelden voor nieuwsbrieven; hard bounces en klachten voor álle berichten.
    if s and (not transactional or s.reason in ("hard_bounce", "klacht", "handmatig")):
        m.status, m.last_error, m.finished_at = "onderdrukt", f"Adres staat op de onderdrukkingslijst ({s.reason})", now()
        event(db, "onderdrukt", m, detail=s.reason)
    return m


def usage(db: Session, acc_id: int) -> dict:
    t = now()
    q = db.query(func.count(Message.id)).filter(Message.account_id == acc_id, Message.sent_at.isnot(None))
    return {"uur": q.filter(Message.sent_at >= t - timedelta(hours=1)).scalar() or 0,
            "dag": q.filter(Message.sent_at >= t - timedelta(days=1)).scalar() or 0}


def _window_free_at(db: Session, acc: SmtpAccount, hours: int, limit: int) -> datetime:
    """Tijdstip waarop het rollende venster weer ruimte heeft (oudste verzending in het venster + venster)."""
    t = now()
    rows = (db.query(Message.sent_at).filter(Message.account_id == acc.id, Message.sent_at >= t - timedelta(hours=hours))
            .order_by(Message.sent_at.desc()).limit(limit).all())
    oldest = rows[-1][0] if rows else t
    return oldest + timedelta(hours=hours, seconds=5)


def _retry(db, m: Message, err: str, settings_: dict, permanent=False):
    m.attempts += 1
    m.last_error = err[:2000]
    waits = settings_.get("wachttijden_minuten") or [1, 5, 15, 60, 240]
    if permanent or m.attempts >= int(settings_.get("max_pogingen") or 6):
        m.status, m.finished_at = "mislukt", now()
        event(db, "mislukt", m, detail=err)
    else:
        m.status = "uitgesteld"
        m.next_attempt_at = now() + timedelta(minutes=float(waits[min(m.attempts - 1, len(waits) - 1)]))
        event(db, "uitgesteld", m, detail=err)


def _code_text(code, msg) -> str:
    return f"{code} {msg.decode(errors='replace') if isinstance(msg, bytes) else msg}"


def process_queue(limit: int | None = None) -> dict:
    """Eén verzendronde. Wordt elke 30 s door de planner aangeroepen en kan handmatig worden gestart."""
    if not _lock.acquire(blocking=False):
        return {"bezig": True}
    try:
        with SessionLocal() as db:
            return _process(db, limit)
    finally:
        _lock.release()


def _process(db: Session, limit: int | None) -> dict:
    st = cfg(db, "verzending")
    stale = now() - timedelta(minutes=15)
    db.query(Message).filter(Message.status == "bezig", Message.next_attempt_at < stale).update({"status": "wachtrij"})
    db.commit()
    batch = (db.query(Message).filter(Message.status.in_(["wachtrij", "uitgesteld"]), Message.next_attempt_at <= now())
             .order_by(Message.transactional.desc(), Message.next_attempt_at, Message.id)
             .limit(limit or int(st.get("batch_grootte") or 50)).with_for_update(skip_locked=True).all())
    for m in batch:
        m.status, m.next_attempt_at = "bezig", now()
    db.commit()
    result = {"verzonden": 0, "uitgesteld": 0, "mislukt": 0, "onderdrukt": 0, "wacht_op_limiet": 0}
    conns: dict[int, smtplib.SMTP | Exception] = {}
    try:
        for m in batch:
            acc = db.get(SmtpAccount, m.account_id) if m.account_id else None
            if not acc or not acc.active:
                _retry(db, m, "SMTP-account ontbreekt of staat uit", st)
                result["uitgesteld" if m.status == "uitgesteld" else "mislukt"] += 1
                db.commit()
                continue
            s = is_suppressed(db, m.to_email)
            if s and (not m.transactional or s.reason in ("hard_bounce", "klacht", "handmatig")):
                m.status, m.last_error, m.finished_at = "onderdrukt", f"Onderdrukt ({s.reason})", now()
                event(db, "onderdrukt", m, detail=s.reason)
                result["onderdrukt"] += 1
                db.commit()
                continue
            use = usage(db, acc.id)
            if use["uur"] >= acc.limit_hour or use["dag"] >= acc.limit_day:
                hrs, lim = (1, acc.limit_hour) if use["uur"] >= acc.limit_hour else (24, acc.limit_day)
                m.status = "wachtrij"
                m.next_attempt_at = _window_free_at(db, acc, hrs, lim)
                m.last_error = f"{'Uur' if hrs == 1 else 'Dag'}limiet van {acc.name} bereikt ({lim}); wacht tot het volgende venster"
                result["wacht_op_limiet"] += 1
                db.commit()
                continue
            contact = db.get(Contact, m.contact_id) if m.contact_id else None
            if m.campaign_id and (not contact or contact.status != "actief"):
                m.status, m.last_error, m.finished_at = "geannuleerd", "Contact is afgemeld of niet meer actief", now()
                db.commit()
                continue
            conn = conns.get(acc.id)
            if conn is None:
                try:
                    conn = connect(acc)
                except Exception as e:  # noqa: BLE001
                    conn = e
                conns[acc.id] = conn
            if isinstance(conn, Exception):
                perm = isinstance(conn, smtplib.SMTPAuthenticationError)
                _retry(db, m, f"Verbinding/inloggen mislukt: {conn}", st, permanent=False if not perm else m.attempts + 1 >= 3)
                result["uitgesteld" if m.status == "uitgesteld" else "mislukt"] += 1
                db.commit()
                continue
            try:
                raw = build(db, m, acc, contact)
                refused = conn.sendmail(acc.return_path or acc.from_email, [m.to_email], raw)
                if refused:
                    raise smtplib.SMTPRecipientsRefused(refused)
                m.status, m.sent_at, m.finished_at, m.attempts = "verzonden", now(), now(), m.attempts + 1
                m.smtp_response, m.last_error = "250 geaccepteerd door " + acc.host, ""
                event(db, "verzonden", m, detail=f"via {acc.name}")
                result["verzonden"] += 1
            except smtplib.SMTPRecipientsRefused as e:
                code, msg = list(e.recipients.values())[0]
                txt = _code_text(code, msg)
                m.smtp_response = txt
                if 500 <= code < 600:
                    m.bounced = True
                    suppress(db, m.to_email, "hard_bounce", txt)
                    _mark_contact_bounce(db, m.to_email)
                    event(db, "bounce", m, detail=txt)
                    _retry(db, m, f"Ontvanger geweigerd: {txt}", st, permanent=True)
                else:
                    _retry(db, m, f"Tijdelijk geweigerd: {txt}", st)
            except (smtplib.SMTPDataError, smtplib.SMTPSenderRefused) as e:
                txt = _code_text(e.smtp_code, e.smtp_error)
                m.smtp_response = txt
                _retry(db, m, f"Server weigerde bericht: {txt}", st, permanent=500 <= e.smtp_code < 600)
            except (smtplib.SMTPServerDisconnected, OSError, smtplib.SMTPException) as e:
                conns.pop(acc.id, None)
                _retry(db, m, f"Verbindingsfout: {e}", st)
            if m.status == "uitgesteld":
                result["uitgesteld"] += 1
            elif m.status == "mislukt":
                result["mislukt"] += 1
            db.commit()
    finally:
        for c in conns.values():
            if isinstance(c, smtplib.SMTP):
                try:
                    c.quit()
                except Exception:  # noqa: BLE001
                    pass
    finish_campaigns(db)
    return result


def _mark_contact_bounce(db: Session, email: str):
    c = db.query(Contact).filter_by(email=norm(email)).first()
    if c and c.status == "actief":
        c.status = "bounce"


# ------------------------------------------------------------------ campagnes
def eligible(db: Session, c: Campaign) -> tuple[list[Contact], dict]:
    ids = [int(i) for i in c.list_ids or []]
    if not ids:
        return [], {}
    contacts = (db.query(Contact).join(ListMember, ListMember.contact_id == Contact.id).filter(ListMember.list_id.in_(ids))
                .distinct().order_by(Contact.id).all())
    supp = {s.email for s in db.query(Suppression.email)}
    out, skipped = [], {"afgemeld": 0, "bounce": 0, "geen_grondslag": 0, "onbevestigd": 0, "onderdrukt": 0}
    for ct in contacts:
        if ct.status == "afgemeld":
            skipped["afgemeld"] += 1
        elif ct.status == "bounce":
            skipped["bounce"] += 1
        elif ct.status == "wacht_op_bevestiging":
            skipped["onbevestigd"] += 1
        elif ct.basis not in ("toestemming", "klant"):
            skipped["geen_grondslag"] += 1
        elif ct.email in supp:
            skipped["onderdrukt"] += 1
        else:
            out.append(ct)
    return out, skipped


def campaign_html(db: Session, c: Campaign) -> str:
    return render.build_html(c.mode, c.blocks, c.html, footer=cfg(db, "afzender"))


def contact_dict(ct: Contact) -> dict:
    return {"first_name": ct.first_name, "last_name": ct.last_name, "company": ct.company, "email": ct.email, "token": ct.token}


def start_campaign(db: Session, c: Campaign) -> int:
    acc = db.get(SmtpAccount, c.account_id) if c.account_id else None
    if not acc or not acc.active:
        raise ValueError("Kies een actief SMTP-account voor deze campagne")
    contacts, skipped = eligible(db, c)
    base = campaign_html(db, c)
    text = c.text or render.html_to_text(base)
    for ct in contacts:
        d = contact_dict(ct)
        enqueue(db, to=ct.email, to_name=f"{ct.first_name} {ct.last_name}".strip(), subject=render.personalize(c.subject, d, False),
                html=render.personalize(base, d, True), text=render.personalize(text, d, False), account=acc, transactional=False,
                ref=f"campagne-{c.id}", attachments=list(c.attachments or []), campaign_id=c.id, contact_id=ct.id)
    c.status, c.started_at, c.recipients, c.skipped = "verzenden", now(), len(contacts), skipped
    db.commit()
    return len(contacts)


def start_due_campaigns() -> int:
    n = 0
    with SessionLocal() as db:
        for c in db.query(Campaign).filter(Campaign.status == "goedgekeurd").all():
            if c.scheduled_at is None or c.scheduled_at <= now():
                try:
                    start_campaign(db, c)
                    n += 1
                except ValueError as e:
                    log.warning("Campagne %s niet gestart: %s", c.id, e)
    return n


def finish_campaigns(db: Session):
    for c in db.query(Campaign).filter(Campaign.status == "verzenden").all():
        open_ = db.query(Message).filter(Message.campaign_id == c.id, Message.status.in_(["wachtrij", "uitgesteld", "bezig"])).count()
        if not open_:
            c.status, c.finished_at = "verzonden", now()
    db.commit()


def unsubscribe(db: Session, ct: Contact, how: str, ip: str = ""):
    if ct.status != "afgemeld":
        ct.status, ct.unsubscribed_at = "afgemeld", now()
        suppress(db, ct.email, "afgemeld", how)
        event(db, "afgemeld", email=ct.email, detail=how)
    # nog niet verzonden nieuwsbrieven aan dit adres annuleren
    db.query(Message).filter(Message.contact_id == ct.id, Message.transactional.is_(False),
                             Message.status.in_(["wachtrij", "uitgesteld"])).update(
        {"status": "geannuleerd", "last_error": "Ontvanger heeft zich afgemeld"}, synchronize_session=False)
    db.commit()
