"""Bedrijfs-API: offertes, klantenservice, administratie, kwaliteit, sales, marketing, debiteuren, projecten."""
import hashlib
import hmac
import json
from datetime import date, timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import settings
from ..core import log, screen_untrusted, today
from ..db import get_db
from ..models import (Approval, Checklist, Competitor, Complaint, ContentPost, Customer, Invoice, Location, Payment,
                      Prospect, QualityCheck, Quote, QuoteRequest, ServiceTicket, Tender, User, Workflow)
from ..security import current_user, get_secret, has_scope, require
from .. import integrations
from ..services import admin, finance, invoicing, marketing, projects, quality, quotes, sales, service, team_actions
from ..workflow import run_quote_workflow

router = APIRouter(prefix="/api")


# ------------------------------------------------------------------ offertes
@router.get("/quotes")
def list_quotes(_: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    return [q.to_dict() for q in db.query(Quote).order_by(Quote.created_at.desc()).all()]


@router.get("/quote-requests")
def list_requests(_: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    return [r.to_dict() for r in db.query(QuoteRequest).order_by(QuoteRequest.created_at.desc()).all()]


class QuoteRequestIn(BaseModel):
    sender_name: str | None = None
    sender_email: str | None = None
    company: str | None = None
    address: str | None = None
    city: str | None = None
    raw_text: str = ""
    building_type: str | None = None
    surface_m2: float | None = None
    visits_per_week: int | None = None
    extras: list[str] = []
    customer_id: int | None = None


@router.post("/quote-requests")
def add_request(body: QuoteRequestIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    req = QuoteRequest(**{**body.model_dump(), "building_type": body.building_type or "overig"}, source="handmatig",
                       security_flags=screen_untrusted(body.raw_text), status="in_behandeling")
    db.add(req)
    db.commit()
    log(db, u.email, "offerteaanvraag_ingevoerd", "quote_request", req.id)
    wf = run_quote_workflow(db, req)
    return {"request": req.to_dict(), "workflow": wf.to_dict()}


@router.post("/quote-requests/{rid}/rerun")
def rerun_request(rid: int, body: QuoteRequestIn, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    req = db.get(QuoteRequest, rid)
    for k in ("surface_m2", "visits_per_week", "building_type"):
        v = getattr(body, k)
        if v:
            setattr(req, k, v)
    if body.extras:
        req.extras = body.extras
    db.commit()
    return run_quote_workflow(db, req).to_dict()


class CalcIn(BaseModel):
    surface_m2: float
    building_type: str = "kantoor"
    visits_per_week: int = 5
    extras: list[str] = []
    glass_m2: float | None = None
    weekend: bool = False


@router.post("/quotes/calculate")
def calc(body: CalcIn, _: User = Depends(current_user), db: Session = Depends(get_db)):
    return quotes.calculate(db, body.surface_m2, body.building_type, body.visits_per_week, body.extras, body.glass_m2, body.weekend)


@router.post("/quotes/analyse")
def analyse(body: dict, _: User = Depends(current_user)):
    text = body.get("text", "")
    return {**quotes.analyse_text(text), "security_flags": screen_untrusted(text)}


@router.get("/quotes/vat-check")
def vat_check(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return quotes.check_vat(db)


@router.post("/quotes/{qid}/status")
def quote_status(qid: int, status: str, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    q = db.get(Quote, qid)
    if status not in ("geaccepteerd", "afgewezen", "concept"):
        raise HTTPException(400, "Alleen geaccepteerd/afgewezen/concept kan handmatig gezet worden")
    q.status = status
    db.commit()
    log(db, u.email, f"offerte_{status}", "quote", qid)
    return q.to_dict()


class AcceptIn(BaseModel):
    create_customer: bool = True
    create_invoice: bool = True
    start_date: date | None = None
    customer: dict | None = None  # optionele aanvullingen: name, contact_name, email, address, postal_code, city


@router.post("/quotes/{qid}/accept")
def quote_accept(qid: int, body: AcceptIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    q = db.get(Quote, qid)
    if not q:
        raise HTTPException(404)
    if body.create_invoice and not has_scope(u, "financieel"):
        raise HTTPException(403, "Geen toegang tot facturatie (vereist: financieel)")
    try:
        return invoicing.accept_quote(db, q, u.email, body.create_customer, body.create_invoice, body.customer,
                                      body.start_date)
    except invoicing.InvoiceError as e:
        raise HTTPException(400, str(e))


@router.post("/quotes/{qid}/request-send")
def quote_request_send(qid: int, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    q = db.get(Quote, qid)
    req = db.get(QuoteRequest, q.request_id) if q.request_id else None
    cust = db.get(Customer, q.customer_id) if q.customer_id else None
    to = (req.sender_email if req else None) or (cust.email if cust else None)
    if not to:
        raise HTTPException(400, "Geen e-mailadres bekend")
    a = Approval(action_type="quote_send", requested_by="offerte", title=f"Offerte {q.number} versturen naar {to}",
                 summary=f"€ {q.total_month:.2f} incl. btw per maand",
                 payload={"quote_id": q.id, "to": to, "subject": f"Offerte {q.number} Clean Schoonmaakbedrijf",
                          "body": "Beste heer/mevrouw,\n\nIn de bijlage vindt u onze offerte.\n\nMet vriendelijke groet,\nJamal Aarab",
                          "attachments": [q.pdf_path]})
    q.status = "wacht_op_goedkeuring"
    db.add(a)
    db.commit()
    return a.to_dict()


# ------------------------------------------------------------------ klantenservice
class EmailIn(BaseModel):
    from_email: str | None = None
    from_phone: str | None = None
    from_name: str | None = None
    subject: str = ""
    body: str


@router.get("/service/tickets")
def tickets(_: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    return [t.to_dict() for t in db.query(ServiceTicket).order_by(ServiceTicket.created_at.desc()).limit(300).all()]


@router.post("/service/inbox")
def inbox(body: EmailIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Verwerkt een (handmatig ingevoerde of doorgestuurde) e-mail als onbetrouwbare externe inhoud."""
    if bool(body.from_email) == bool(body.from_phone) or not body.body.strip():
        raise HTTPException(400, "Vul een bericht in en een e-mailadres of een WhatsApp-nummer")
    if body.from_phone and len(integrations.phone_digits(body.from_phone)) < 10:
        raise HTTPException(400, "Ongeldig telefoonnummer")
    t = service.ingest_email(db, body.from_email, body.subject or body.body[:80], body.body, body.from_name,
                             source="whatsapp" if body.from_phone else "handmatig", actor=u.email, from_phone=body.from_phone)
    db.refresh(t)
    wf = db.query(Workflow).filter_by(entity="quote_request").order_by(Workflow.id.desc()).first() if t.category == "offerteaanvraag" else None
    return {"ticket": t.to_dict(), "workflow": wf.to_dict() if wf else None}


class ReplyIn(BaseModel):
    text: str


@router.post("/service/tickets/{tid}/reply")
def ticket_reply(tid: int, body: ReplyIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    t = db.get(ServiceTicket, tid)
    if not (t.from_email or t.from_phone):
        raise HTTPException(400, "Geen afzender bekend")
    if t.source == "whatsapp":
        t.draft_reply = body.text
        return db.get(Approval, team_actions.antwoord_aanbieden(db, {"ticket_id": t.id, "tekst": body.text})[0]).to_dict()
    a = Approval(action_type="email_send", requested_by="klantenservice", title=f"Antwoord op '{t.subject[:80]}' aan {t.from_email}",
                 summary=body.text[:300], payload={"to": t.from_email, "subject": f"Re: {t.subject}", "body": body.text,
                                                   "ticket_id": t.id, "kind": "klantenservice"})
    t.draft_reply, t.status = body.text, "wacht_op_goedkeuring"
    db.add(a)
    db.commit()
    return a.to_dict()


@router.post("/service/tickets/{tid}/close")
def ticket_close(tid: int, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    t = db.get(ServiceTicket, tid)
    t.status = "gesloten"
    db.commit()
    log(db, u.email, "melding_gesloten", "ticket", tid)
    return t.to_dict()


@router.get("/whatsapp/webhook")
def whatsapp_verify(request: Request, db: Session = Depends(get_db)):
    """Eenmalige controle door Meta bij het instellen van de webhook."""
    q, tok = request.query_params, get_secret(db, "whatsapp_verify_token")
    if not tok or q.get("hub.mode") != "subscribe" or not hmac.compare_digest(q.get("hub.verify_token", "").encode(), tok.encode()):
        raise HTTPException(403, "Verificatie mislukt")
    return PlainTextResponse(q.get("hub.challenge", ""))


@router.post("/whatsapp/webhook")
async def whatsapp_receive(request: Request, db: Session = Depends(get_db)):
    """Ontvangt klantberichten van Meta. Alleen berichten met een geldige handtekening worden verwerkt."""
    raw, secret = await request.body(), get_secret(db, "whatsapp_app_secret")
    sig = "sha256=" + hmac.new((secret or "").encode(), raw, hashlib.sha256).hexdigest()
    if not secret or not hmac.compare_digest(request.headers.get("x-hub-signature-256", "").encode(), sig.encode()):
        raise HTTPException(403, "Ongeldige handtekening")
    n = await run_in_threadpool(service.ingest_whatsapp, db, json.loads(raw))
    return {"verwerkt": n}


class TranslateIn(BaseModel):
    text: str
    target: str


@router.post("/service/translate")
def translate(body: TranslateIn, _: User = Depends(current_user), db: Session = Depends(get_db)):
    return service.translate(db, body.text, body.target)


# ------------------------------------------------------------------ administratie
@router.get("/admin/timesheet-check")
def ts_check(start: date, end: date, approve: bool = False, _: User = Depends(require("administratie")),
             db: Session = Depends(get_db)):
    return admin.check_timesheets(db, start, end, approve=approve)


@router.get("/admin/billable")
def billable(start: date, end: date, _: User = Depends(require("administratie")), db: Session = Depends(get_db)):
    return admin.billable(db, start, end)


@router.get("/admin/monthly")
def monthly(year: int, month: int, _: User = Depends(require("administratie")), db: Session = Depends(get_db)):
    return admin.monthly_report(db, year, month)


@router.post("/admin/export")
def export(year: int, month: int, _: User = Depends(require("administratie")), db: Session = Depends(get_db)):
    return admin.export_month(db, year, month).to_dict()


@router.post("/admin/export-customers")
def export_customers(_: User = Depends(require("administratie")), db: Session = Depends(get_db)):
    return admin.export_customers(db).to_dict()


# ------------------------------------------------------------------ kwaliteit
@router.get("/quality/overview")
def quality_overview(_: User = Depends(require("kwaliteit")), db: Session = Depends(get_db)):
    t = today()
    return {"rapport": quality.report(db, t - timedelta(days=30), t),
            "klachten": [{**c.to_dict(), "location": db.get(Location, c.location_id).name if c.location_id else None}
                         for c in db.query(Complaint).order_by(Complaint.created_at.desc()).limit(100)],
            "controles": [{**q.to_dict(), "location": db.get(Location, q.location_id).name}
                          for q in db.query(QualityCheck).order_by(QualityCheck.date.desc()).limit(100)],
            "checklists": [c.to_dict() for c in db.query(Checklist).all()]}


@router.post("/quality/checklists/{location_id}")
def make_checklist(location_id: int, _: User = Depends(require("kwaliteit")), db: Session = Depends(get_db)):
    return quality.make_checklist(db, location_id).to_dict()


class ComplaintIn(BaseModel):
    location_id: int
    description: str
    category: str | None = None
    severity: str = "normaal"


@router.post("/quality/complaints")
def add_complaint(body: ComplaintIn, u: User = Depends(require("kwaliteit")), db: Session = Depends(get_db)):
    loc = db.get(Location, body.location_id)
    c = Complaint(location_id=loc.id, customer_id=loc.customer_id, description=body.description,
                  category=body.category or service.complaint_category(body.description), severity=body.severity)
    db.add(c)
    db.commit()
    quality.plan_recheck(db, c.id)
    log(db, u.email, "klacht_geregistreerd", "complaint", c.id)
    return c.to_dict()


@router.post("/quality/complaints/{cid}/resolve")
def resolve_complaint(cid: int, u: User = Depends(require("kwaliteit")), db: Session = Depends(get_db)):
    from ..models import now
    c = db.get(Complaint, cid)
    c.status, c.resolved_at = "opgelost", now()
    db.commit()
    return c.to_dict()


@router.post("/quality/complaints/{cid}/recheck")
def recheck(cid: int, days: int = 3, _: User = Depends(require("kwaliteit")), db: Session = Depends(get_db)):
    return quality.plan_recheck(db, cid, days).to_dict()


@router.post("/quality/checks")
async def add_check(location_id: int = Form(...), score: float = Form(...), findings: str = Form(""),
                    photos: list[UploadFile] = File(default=[]), u: User = Depends(require("kwaliteit")),
                    db: Session = Depends(get_db)):
    analyses, paths = [], []
    for f in photos:
        if not (f.content_type or "").startswith("image/"):
            continue
        dest = settings.uploads_dir / "kwaliteit" / f"{today():%Y%m%d}-{location_id}-{len(paths)}{Path(f.filename or 'x.jpg').suffix[:5]}"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(await f.read())
        paths.append(str(dest))
        analyses.append(quality.analyse_photo(db, dest, findings))
    qc = QualityCheck(location_id=location_id, date=today(), inspector=u.name, score=score, findings=findings,
                      photos=paths, results=analyses, status="uitgevoerd")
    db.add(qc)
    db.commit()
    log(db, u.email, "kwaliteitscontrole", "quality_check", qc.id, {"score": score, "fotos": len(paths)})
    return qc.to_dict()


# ------------------------------------------------------------------ sales
@router.get("/sales/prospects")
def prospects(_: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    out = []
    for p in db.query(Prospect).order_by(Prospect.created_at.desc()).all():
        ok, reason = sales.outreach_allowed(p)
        out.append({**p.to_dict(), "benaderen_toegestaan": ok, "toelichting": reason})
    return out


class ProspectIn(BaseModel):
    company: str
    sector: str | None = None
    city: str | None = None
    website: str | None = None
    contact_name: str | None = None
    contact_email: str | None = None
    consent_status: str = "geen"
    value_estimate: float = 0
    notes: str = ""


@router.post("/sales/prospects")
def add_prospect(body: ProspectIn, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    p, msg = sales.add_prospect(db, body.model_dump(), actor=u.email)
    if not p:
        raise HTTPException(409, msg)
    return p.to_dict()


class ProspectPatch(BaseModel):
    stage: str | None = None
    consent_status: str | None = None
    next_action: str | None = None
    notes: str | None = None
    value_estimate: float | None = None


@router.patch("/sales/prospects/{pid}")
def patch_prospect(pid: int, body: ProspectPatch, u: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    p = db.get(Prospect, pid)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    db.commit()
    log(db, u.email, "prospect_gewijzigd", "prospect", pid, body.model_dump(exclude_none=True))
    return p.to_dict()


@router.post("/sales/prospects/{pid}/proposal")
def proposal(pid: int, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    a, reason = sales.request_outreach(db, pid)
    if not a:
        raise HTTPException(400, reason)
    return a.to_dict()


@router.post("/sales/import")
def import_csv(body: dict, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    return sales.import_csv(db, body.get("csv", ""))


@router.get("/sales/tenders")
def tenders(_: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    return [t.to_dict() for t in db.query(Tender).order_by(Tender.relevance.desc()).all()]


class TenderIn(BaseModel):
    title: str
    buyer: str = ""
    deadline: date | None = None
    estimated_value: float | None = None
    url: str | None = None
    notes: str = ""


@router.post("/sales/tenders")
def add_tender(body: TenderIn, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    t = Tender(**body.model_dump(), relevance=sales.score_tender(body.title, body.notes))
    db.add(t)
    db.commit()
    return t.to_dict()


@router.post("/sales/tenders/feed")
def tender_feed(body: dict, _: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    try:
        return sales.fetch_tender_feed(db, body["url"])
    except Exception as e:
        raise HTTPException(400, f"Feed kon niet gelezen worden: {e}")


# ------------------------------------------------------------------ marketing
@router.get("/marketing/posts")
def posts(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return [p.to_dict() for p in db.query(ContentPost).order_by(ContentPost.scheduled_for.asc().nullslast(), ContentPost.created_at.desc()).all()]


@router.post("/marketing/posts")
def new_post(platform: str = "facebook", theme: int = 0, _: User = Depends(current_user), db: Session = Depends(get_db)):
    return marketing.social_post(db, platform, theme).to_dict()


@router.post("/marketing/plan")
def plan(year: int, month: int, _: User = Depends(current_user), db: Session = Depends(get_db)):
    return [p.to_dict() for p in marketing.monthly_plan(db, year, month)]


@router.post("/marketing/seo")
def seo(city: str, service_name: str = "kantoorschoonmaak", _: User = Depends(current_user), db: Session = Depends(get_db)):
    return marketing.seo_text(db, city, service_name).to_dict()


class PostPatch(BaseModel):
    body: str | None = None
    title: str | None = None
    scheduled_for: date | None = None


@router.patch("/marketing/posts/{pid}")
def patch_post(pid: int, body: PostPatch, _: User = Depends(current_user), db: Session = Depends(get_db)):
    p = db.get(ContentPost, pid)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    db.commit()
    return p.to_dict()


@router.post("/marketing/posts/{pid}/request-publish")
def request_publish(pid: int, u: User = Depends(current_user), db: Session = Depends(get_db)):
    p = db.get(ContentPost, pid)
    a = Approval(action_type="social_publish", requested_by="marketing", title=f"Publiceren op {p.platform}: {p.title}",
                 summary=p.body[:300], payload={"post_id": p.id})
    p.status = "wacht_op_goedkeuring"
    db.add(a)
    db.commit()
    return a.to_dict()


@router.get("/marketing/competitors")
def competitors(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return [c.to_dict() for c in db.query(Competitor).all()]


class CompetitorIn(BaseModel):
    name: str
    website: str | None = None
    region: str = ""
    services: list[str] = []
    price_indication: float | None = None
    strengths: str = ""
    weaknesses: str = ""


@router.post("/marketing/competitors")
def add_competitor(body: CompetitorIn, _: User = Depends(current_user), db: Session = Depends(get_db)):
    c = Competitor(**body.model_dump())
    db.add(c)
    db.commit()
    return c.to_dict()


@router.post("/marketing/competitors/{cid}/analyse")
def analyse_competitor(cid: int, _: User = Depends(current_user), db: Session = Depends(get_db)):
    return marketing.analyse_competitor(db, db.get(Competitor, cid))


# ------------------------------------------------------------------ debiteuren
@router.get("/finance/overview")
def fin_overview(_: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    o = finance.overview(db)
    t = today()
    paid_month = sum(p.amount for p in db.query(Payment).filter(Payment.date >= t.replace(day=1), Payment.source != "verrekening").all())
    inv_month = sum(i.amount_excl for i in db.query(Invoice).filter(Invoice.invoice_date >= (t.replace(day=1) - timedelta(days=1)).replace(day=1)).all())
    monthly_contract = sum(l.contract_hours_per_week * l.hourly_rate * 52 / 12 for l in db.query(Location).filter_by(active=True).all())
    return {**o, "ontvangen_deze_maand": round(paid_month, 2), "gefactureerd_vorige_maand_excl": round(inv_month, 2),
            "contractomzet_per_maand_excl": round(monthly_contract, 2)}


@router.get("/finance/invoices")
def invoices(_: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    finance.refresh_status(db)
    return [{**i.to_dict(), "customer": db.get(Customer, i.customer_id).name} for i in db.query(Invoice).order_by(Invoice.invoice_date.desc()).all()]


class InvoiceLineIn(BaseModel):
    omschrijving: str
    aantal: float = 1
    eenheid: str = ""
    prijs: float = 0
    btw_pct: float | None = None


class NewCustomerIn(BaseModel):
    name: str
    type: str = "zakelijk"
    contact_name: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    postal_code: str | None = None
    city: str | None = None


class InvoiceIn(BaseModel):
    customer_id: int | None = None
    new_customer: NewCustomerIn | None = None
    location_id: int | None = None
    lines: list[InvoiceLineIn]
    invoice_date: date | None = None
    period: str = ""
    notes: str = ""
    reference: str = ""
    email_to: str | None = None
    vat_reverse: bool | None = None


def _inv_out(db: Session, inv: Invoice) -> dict:
    return {**inv.to_dict(), "customer": db.get(Customer, inv.customer_id).name}


def _get_inv(db: Session, iid: int) -> Invoice:
    inv = db.get(Invoice, iid)
    if not inv:
        raise HTTPException(404, "Factuur niet gevonden")
    return inv


@router.post("/finance/invoices")
def new_invoice(body: InvoiceIn, u: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    try:
        if body.new_customer:
            cust = invoicing.create_customer(db, body.new_customer.model_dump(), u.email)
        else:
            cust = db.get(Customer, body.customer_id) if body.customer_id else None
            if not cust:
                raise invoicing.InvoiceError("Kies een bestaande klant of vul een nieuwe klant in")
        inv = invoicing.create_invoice(db, cust, [l.model_dump() for l in body.lines], u.email,
                                       location_id=body.location_id, period=body.period, invoice_date=body.invoice_date,
                                       notes=body.notes, reference=body.reference, email_to=body.email_to,
                                       vat_reverse=body.vat_reverse)
    except invoicing.InvoiceError as e:
        raise HTTPException(400, str(e))
    return _inv_out(db, inv)


@router.get("/finance/invoices/{iid}")
def get_invoice(iid: int, _: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    inv = _get_inv(db, iid)
    return {**_inv_out(db, inv), "payments": [p.to_dict() for p in db.query(Payment).filter_by(invoice_id=iid).all()]}


@router.patch("/finance/invoices/{iid}")
def patch_invoice(iid: int, body: dict, u: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    try:
        return _inv_out(db, invoicing.update_invoice(db, _get_inv(db, iid), body, u.email))
    except (invoicing.InvoiceError, ValueError) as e:
        raise HTTPException(400, str(e))


@router.get("/finance/invoices/{iid}/pdf")
def invoice_pdf(iid: int, u: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    from fastapi.responses import FileResponse
    inv = _get_inv(db, iid)
    if not inv.pdf_path or not Path(inv.pdf_path).exists():
        invoicing.generate_pdf(db, inv, u.email)
    return FileResponse(inv.pdf_path, filename=f"{inv.number}.pdf", media_type="application/pdf")


@router.post("/finance/invoices/{iid}/request-send")
def invoice_request_send(iid: int, body: dict | None = None, u: User = Depends(require("financieel")),
                         db: Session = Depends(get_db)):
    body = body or {}
    try:
        return invoicing.request_send(db, _get_inv(db, iid), u.email, body.get("to"), body.get("message"))
    except invoicing.InvoiceError as e:
        raise HTTPException(400, str(e))


@router.post("/finance/invoices/{iid}/credit")
def invoice_credit(iid: int, u: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    try:
        return _inv_out(db, invoicing.credit_invoice(db, _get_inv(db, iid), u.email))
    except invoicing.InvoiceError as e:
        raise HTTPException(400, str(e))


@router.post("/finance/invoices/from-hours")
def invoices_from_hours(year: int, month: int, u: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    try:
        return invoicing.invoices_from_hours(db, year, month, u.email)
    except invoicing.InvoiceError as e:
        raise HTTPException(400, str(e))


@router.get("/finance/company-check")
def company_check(_: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    missing = invoicing.missing_company_fields(db)
    return {"compleet": not missing, "ontbreekt": missing}


@router.post("/finance/reminders")
def reminders(_: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    return {"approval_ids": finance.propose_reminders(db)}


class PaymentIn(BaseModel):
    amount: float
    date: date
    reference: str
    counterparty: str = ""


@router.post("/finance/payments")
def add_payment(body: PaymentIn, u: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    p = finance.register_payment(db, body.amount, body.date, body.reference, body.counterparty)
    log(db, u.email, "betaling_geregistreerd", "payment", p.id, {"gekoppeld": p.matched})
    return p.to_dict()


@router.post("/finance/camt053")
async def camt(file: UploadFile = File(...), _: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    try:
        return finance.import_camt053(db, await file.read())
    except Exception as e:
        raise HTTPException(400, f"Bestand kon niet gelezen worden als CAMT.053: {e}")


@router.get("/finance/payments")
def payments(_: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    return [p.to_dict() for p in db.query(Payment).order_by(Payment.date.desc()).limit(200).all()]


# ------------------------------------------------------------------ projecten
@router.get("/projects/contracts")
def proj_contracts(_: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    return projects.contract_check(db)


@router.get("/projects/profitability")
def profitability(start: date, end: date, _: User = Depends(require("financieel")), db: Session = Depends(get_db)):
    return projects.profitability(db, start, end)
