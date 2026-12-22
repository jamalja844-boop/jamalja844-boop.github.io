"""Koppelings-API (X-API-Key). Gebruikt door CLEAN TIJDREGISTRATIE PRO, CLEAN RITTENREGISTRATIE PRO en CLEAN BUSINESS PRO
voor het versturen van goedgekeurde rapporten en andere transactionele berichten.

POST /api/v1/send     {"to": [..], "subject", "text", "html"?, "transactional": true, "ref"?, "attachments"?: [{filename, mime, content_b64}],
                       "account"?: naam of id, "send_at"?: ISO-tijd}
POST /api/v1/contacts {"email", "first_name"?, "last_name"?, "company"?, "list"?: naam, "source"} -> dubbele opt-in-mail
POST /api/v1/bounces  ruwe DSN (message/rfc822) als body
GET  /api/v1/stats    ?start=&end=
GET  /api/v1/messages/{id}
"""
import base64
import binascii
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import render
from ..bounces import process_dsn
from ..core.audit import log
from ..core.db import get_db, now, today
from ..core.files import save_bytes
from ..core.models import ApiKey
from ..core.security import client_ip, require_api
from ..importer import valid_email
from ..models import Contact, ContactList, ListMember, Message, SmtpAccount
from ..sender import cfg, default_account, enqueue, norm
from ..stats import period_stats

router = APIRouter(prefix="/api/v1", tags=["koppeling"])


class Attachment(BaseModel):
    filename: str
    mime: str = "application/octet-stream"
    content_b64: str


class SendIn(BaseModel):
    to: list[str] = Field(min_length=1)
    subject: str = Field(min_length=1, max_length=300)
    text: str = ""
    html: str = ""
    transactional: bool = True
    ref: str = ""
    attachments: list[Attachment] = []
    account: str | int | None = None
    send_at: datetime | None = None


@router.post("/send")
def send(body: SendIn, request: Request, key: ApiKey = Depends(require_api("verzenden")), db: Session = Depends(get_db)):
    if not body.transactional:
        raise HTTPException(422, "Via de API worden alleen transactionele berichten verzonden. Nieuwsbrieven en reclame "
                                 "lopen via Campagnes (met goedkeuring, toestemmingscontrole en afmeldlink).")
    st = cfg(db, "verzending")
    to = [norm(t) for t in body.to]
    if len(to) > int(st.get("max_ontvangers_api") or 50):
        raise HTTPException(422, f"Maximaal {st.get('max_ontvangers_api')} ontvangers per verzoek")
    bad = [t for t in to if not valid_email(t)]
    if bad:
        raise HTTPException(422, f"Ongeldige e-mailadressen: {', '.join(bad[:5])}")
    if not body.text.strip() and not body.html.strip():
        raise HTTPException(422, "Tekst of html is verplicht")
    if body.account is not None:
        acc = (db.get(SmtpAccount, int(body.account)) if str(body.account).isdigit()
               else db.query(SmtpAccount).filter_by(name=str(body.account)).first())
    else:
        acc = default_account(db)
    if not acc or not acc.active or acc.purpose == "nieuwsbrief":
        raise HTTPException(503, "Geen actief SMTP-account voor transactionele berichten ingesteld in CLEAN SMTP PRO")
    files = []
    for a in body.attachments:
        try:
            data = base64.b64decode(a.content_b64, validate=True)
        except (binascii.Error, ValueError):
            raise HTTPException(422, f"Bijlage {a.filename}: ongeldige base64")
        files.append(save_bytes(db, data, a.filename, "bijlage", 0, "api", f"api:{key.name}", a.mime, commit=False).id)
    html = render.sanitize_html(body.html) if body.html else ""
    text = body.text or render.html_to_text(html)
    if not html:
        # nette HTML-versie van een tekstbericht in de huisstijl
        html = render.build_html("blokken", [{"type": "logo"}, {"type": "tekst", "tekst": text}], "")
    ids = []
    for t in dict.fromkeys(to):
        m = enqueue(db, to=t, subject=body.subject, html=html, text=text, account=acc, transactional=True, ref=body.ref,
                    attachments=files, api_key_id=key.id, at=body.send_at)
        ids.append({"id": m.id, "to": t, "status": m.status})
    db.commit()
    log(db, f"api:{key.name}", "api_verzending", "bericht", None,
        after={"aantal": len(ids), "ref": body.ref, "onderwerp": body.subject[:100], "account": acc.name}, ip=client_ip(request))
    return {"berichten": ids, "account": acc.name,
            "let_op": "Status 'wachtrij': het bericht wordt binnen enkele seconden verzonden. Volg de status via /api/v1/messages/{id}."}


@router.get("/messages/{mid}")
def message_status(mid: int, key: ApiKey = Depends(require_api("verzenden")), db: Session = Depends(get_db)):
    m = db.get(Message, mid)
    if not m or m.api_key_id != key.id:
        raise HTTPException(404, "Niet gevonden")
    return {"id": m.id, "to": m.to_email, "status": m.status, "pogingen": m.attempts, "fout": m.last_error,
            "smtp_antwoord": m.smtp_response, "verzonden": m.sent_at.isoformat() if m.sent_at else None}


class ContactApiIn(BaseModel):
    email: str
    first_name: str = ""
    last_name: str = ""
    company: str = ""
    list: str = ""
    source: str = Field(min_length=3, max_length=200)  # bv. "inschrijfformulier website"
    consent_text: str = ""


@router.post("/contacts")
def subscribe(body: ContactApiIn, request: Request, key: ApiKey = Depends(require_api("contacten")), db: Session = Depends(get_db)):
    """Aanmelding (bv. vanaf het websiteformulier). Er wordt altijd een bevestigingsmail gestuurd (dubbele opt-in);
    pas na bevestiging ontvangt het contact campagnes."""
    email = norm(body.email)
    if not valid_email(email):
        raise HTTPException(422, "Ongeldig e-mailadres")
    c = db.query(Contact).filter_by(email=email).first()
    lst = db.query(ContactList).filter_by(name=body.list).first() if body.list else None
    if body.list and not lst:
        raise HTTPException(404, "Lijst niet gevonden")
    if c and c.status == "actief" and c.basis in ("toestemming", "klant"):
        result = "bestaat_al"
    else:
        if not c:
            c = Contact(email=email, first_name=body.first_name[:100], last_name=body.last_name[:100], company=body.company[:200])
            db.add(c)
            db.flush()
        if c.status == "bounce":
            raise HTTPException(409, "Dit adres is eerder onbestelbaar gebleken")
        c.status, c.consent_source = "wacht_op_bevestiging", f"API {key.name}: {body.source}"[:200]
        c.consent_text, c.consent_ip = body.consent_text[:2000], client_ip(request)
        acc = default_account(db)
        if not acc:
            raise HTTPException(503, "Geen SMTP-account voor bevestigingsmails ingesteld")
        recent = db.query(Message).filter(Message.contact_id == c.id, Message.ref == "dubbele-opt-in",
                                          Message.created_at >= now() - timedelta(hours=24)).first()
        if recent:  # geen herhaalde bevestigingsmails (misbruik van het formulier)
            db.commit()
            return {"resultaat": "bevestiging_al_verstuurd"}
        from ..config import settings
        link = f"{settings.public_url.rstrip('/')}/c/{c.token}"
        blocks = [{"type": "logo"}, {"type": "kop", "tekst": "Bevestig uw aanmelding"},
                  {"type": "tekst", "tekst": "U (of iemand anders) heeft dit e-mailadres aangemeld voor berichten van Clean Schoonmaakbedrijf B.V."},
                  {"type": "knop", "tekst": "Aanmelding bevestigen", "url": link},
                  {"type": "tekst", "tekst": "Heeft u zich niet aangemeld? Dan hoeft u niets te doen; u ontvangt dan geen berichten."}]
        html = render.build_html("blokken", blocks, "")
        # bewust transactioneel: ook aan eerder afgemelde adressen mag een zelf aangevraagde bevestiging worden gestuurd
        enqueue(db, to=email, subject="Bevestig uw aanmelding", html=html, text=render.html_to_text(html), account=acc,
                transactional=True, ref="dubbele-opt-in", contact_id=c.id)
        result = "bevestiging_verstuurd"
    if lst and not db.query(ListMember).filter_by(list_id=lst.id, contact_id=c.id).first():
        db.add(ListMember(list_id=lst.id, contact_id=c.id))
    db.commit()
    return {"resultaat": result}


@router.post("/bounces")
async def bounces(request: Request, key: ApiKey = Depends(require_api("bounces")), db: Session = Depends(get_db)):
    raw = await request.body()
    if not raw or len(raw) > 5 * 1024 * 1024:
        raise HTTPException(422, "Lever één bouncebericht (max. 5 MB) aan als body")
    return process_dsn(db, raw, f"api:{key.name}")


@router.get("/stats")
def stats(start: date | None = None, end: date | None = None, key: ApiKey = Depends(require_api("statistieken:lezen")),
          db: Session = Depends(get_db)):
    e = end or today()
    return period_stats(db, start or e - timedelta(days=29), e)
