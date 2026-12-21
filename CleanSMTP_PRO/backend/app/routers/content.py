"""Sjablonen (blokkeneditor en HTML), afbeeldingen, bijlagen en campagnes met goedkeuring."""
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import render
from ..config import settings
from ..core.audit import log
from ..core.db import get_db, now
from ..core.files import save_upload
from ..core.models import StoredFile, User
from ..core.security import client_ip, has_perm, require
from ..importer import valid_email
from ..models import Campaign, ContactList, Message, SmtpAccount, Template
from ..sender import campaign_html, cfg, eligible, enqueue, process_queue

router = APIRouter(prefix="/api", tags=["inhoud"])
BLOCK_TYPES = {"kop", "tekst", "afbeelding", "knop", "scheiding", "ruimte", "logo", "kolommen", "html"}


def _check_blocks(blocks: list):
    if len(blocks) > 200:
        raise HTTPException(422, "Maximaal 200 blokken")
    for b in blocks:
        if not isinstance(b, dict) or b.get("type") not in BLOCK_TYPES:
            raise HTTPException(422, f"Onbekend bloktype: {b.get('type') if isinstance(b, dict) else b}")


class TemplateIn(BaseModel):
    name: str
    subject: str = ""
    mode: str = "blokken"
    blocks: list = []
    html: str = ""
    text: str = ""


@router.get("/templates")
def templates(user: User = Depends(require("sjablonen:lezen")), db: Session = Depends(get_db)):
    return [t.to_dict(exclude=("html", "blocks")) for t in db.query(Template).order_by(Template.name)]


@router.get("/templates/{tid}")
def template(tid: int, user: User = Depends(require("sjablonen:lezen")), db: Session = Depends(get_db)):
    return (db.get(Template, tid) or _404()).to_dict()


def _save_template(t: Template, body: TemplateIn, user: User):
    if body.mode not in ("blokken", "html"):
        raise HTTPException(422, "Modus: blokken of html")
    _check_blocks(body.blocks)
    t.name, t.subject, t.mode, t.blocks = body.name.strip()[:120] or "Naamloos", body.subject[:300], body.mode, body.blocks
    t.html, t.text, t.updated_by = render.sanitize_html(body.html), body.text, user.email


@router.post("/templates")
def create_template(body: TemplateIn, user: User = Depends(require("sjablonen")), db: Session = Depends(get_db)):
    t = Template()
    _save_template(t, body, user)
    db.add(t)
    db.commit()
    log(db, user.email, "sjabloon_aangemaakt", "sjabloon", t.id, after={"name": t.name})
    return t.to_dict()


@router.put("/templates/{tid}")
def update_template(tid: int, body: TemplateIn, user: User = Depends(require("sjablonen")), db: Session = Depends(get_db)):
    t = db.get(Template, tid) or _404()
    _save_template(t, body, user)
    db.commit()
    log(db, user.email, "sjabloon_gewijzigd", "sjabloon", t.id)
    return t.to_dict()


@router.delete("/templates/{tid}")
def delete_template(tid: int, user: User = Depends(require("sjablonen")), db: Session = Depends(get_db)):
    t = db.get(Template, tid) or _404()
    log(db, user.email, "sjabloon_verwijderd", "sjabloon", tid, before={"name": t.name})
    db.delete(t)
    db.commit()
    return {"ok": True}


class RenderIn(BaseModel):
    mode: str = "blokken"
    blocks: list = []
    html: str = ""
    subject: str = ""
    campaign: bool = True  # met afmeldvoet
    personalize: bool = True  # False = met {{velden}} (voor omzetten naar HTML)


@router.post("/render")
def render_preview(body: RenderIn, user: User = Depends(require("sjablonen:lezen")), db: Session = Depends(get_db)):
    """Voorbeeld met fictieve ontvangergegevens (voor de mobiele en desktopweergave in de editor)."""
    _check_blocks(body.blocks)
    html = render.build_html(body.mode, body.blocks, body.html, footer=cfg(db, "afzender") if body.campaign else None)
    out = render.personalize(html, render.SAMPLE, True) if body.personalize else html
    return {"html": out, "text": render.personalize(render.html_to_text(html), render.SAMPLE, False),
            "subject": render.personalize(body.subject, render.SAMPLE, False), "grootte_kb": round(len(out.encode()) / 1024, 1)}


@router.post("/images")
async def upload_image(file: UploadFile = File(...), user: User = Depends(require("sjablonen")), db: Session = Depends(get_db)):
    f = await save_upload(db, file, "afbeelding", 0, "afbeelding", user.email)
    if not f.mime.startswith("image/") or f.mime == "image/heic":
        raise HTTPException(415, "Alleen JPG, PNG of WEBP")
    return {"id": f.id, "url": f"{settings.public_url.rstrip('/')}/img/{f.sha256}", "filename": f.filename,
            "let_op": "Afbeeldingen zijn openbaar bereikbaar via deze link (nodig om ze in e-mail te tonen)."}


@router.get("/images")
def images(user: User = Depends(require("sjablonen:lezen")), db: Session = Depends(get_db)):
    return [{"id": f.id, "filename": f.filename, "url": f"{settings.public_url.rstrip('/')}/img/{f.sha256}", "size": f.size}
            for f in db.query(StoredFile).filter_by(owner_type="afbeelding").order_by(StoredFile.id.desc()).limit(200)]


@router.post("/attachments")
async def upload_attachment(file: UploadFile = File(...), user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    f = await save_upload(db, file, "bijlage", 0, "bijlage", user.email)
    return {"id": f.id, "filename": f.filename, "size": f.size, "mime": f.mime}


# ------------------------------------------------------------------ campagnes
class CampaignIn(BaseModel):
    name: str
    subject: str
    account_id: int | None = None
    template_id: int | None = None
    mode: str = "blokken"
    blocks: list = []
    html: str = ""
    text: str = ""
    list_ids: list[int] = []
    attachments: list[int] = []
    scheduled_at: datetime | None = None


def _camp(db, c: Campaign, full=True) -> dict:
    d = c.to_dict(exclude=() if full else ("html", "blocks", "text"))
    rows = db.query(Message.status, Message.id).filter(Message.campaign_id == c.id).all()
    cnt: dict = {}
    for st, _ in rows:
        cnt[st] = cnt.get(st, 0) + 1
    d["berichten"] = cnt
    d["account"] = c.account.name if c.account else None
    d["lijsten"] = [lst.name for lst in db.query(ContactList).filter(ContactList.id.in_(c.list_ids or [0]))]
    if full:
        d["bijlagen"] = [{"id": f.id, "filename": f.filename, "size": f.size}
                         for f in db.query(StoredFile).filter(StoredFile.id.in_(c.attachments or [0]))]
    return d


@router.get("/campaigns")
def campaigns(user: User = Depends(require("campagnes:lezen")), db: Session = Depends(get_db)):
    return [_camp(db, c, False) for c in db.query(Campaign).order_by(Campaign.id.desc())]


@router.get("/campaigns/{cid}")
def campaign(cid: int, user: User = Depends(require("campagnes:lezen")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    d = _camp(db, c)
    contacts, skipped = eligible(db, c)
    d["ontvangers_nu"], d["overgeslagen_nu"] = len(contacts), skipped
    return d


def _fill(db, c: Campaign, body: CampaignIn):
    if c.status not in ("concept",):
        raise HTTPException(409, "Alleen een concept kan worden gewijzigd. Trek de campagne eerst in.")
    if body.mode not in ("blokken", "html"):
        raise HTTPException(422, "Modus: blokken of html")
    _check_blocks(body.blocks)
    if body.account_id:
        acc = db.get(SmtpAccount, body.account_id)
        if not acc:
            raise HTTPException(422, "SMTP-account niet gevonden")
        if acc.purpose == "transactioneel":
            raise HTTPException(422, "Dit SMTP-account is alleen voor transactionele berichten ingesteld")
    for fid in body.attachments:
        f = db.get(StoredFile, fid)
        if not f or f.owner_type != "bijlage":
            raise HTTPException(422, "Onbekende bijlage")
    c.name, c.subject = body.name.strip()[:200] or "Naamloze campagne", body.subject.strip()[:300]
    c.account_id, c.template_id, c.mode, c.blocks = body.account_id, body.template_id, body.mode, body.blocks
    c.html, c.text, c.list_ids, c.attachments = render.sanitize_html(body.html), body.text, body.list_ids, body.attachments
    c.scheduled_at = body.scheduled_at


@router.post("/campaigns")
def create_campaign(body: CampaignIn, user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    c = Campaign(created_by=user.email, status="concept")
    _fill(db, c, body)
    db.add(c)
    db.commit()
    log(db, user.email, "campagne_aangemaakt", "campagne", c.id, after={"name": c.name})
    return _camp(db, c)


@router.put("/campaigns/{cid}")
def update_campaign(cid: int, body: CampaignIn, user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    _fill(db, c, body)
    db.commit()
    log(db, user.email, "campagne_gewijzigd", "campagne", c.id)
    return _camp(db, c)


@router.delete("/campaigns/{cid}")
def delete_campaign(cid: int, user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    if c.status not in ("concept", "geannuleerd"):
        raise HTTPException(409, "Alleen concepten of geannuleerde campagnes kunnen worden verwijderd")
    log(db, user.email, "campagne_verwijderd", "campagne", cid, before={"name": c.name}, level="waarschuwing")
    db.delete(c)
    db.commit()
    return {"ok": True}


def _ready(db, c: Campaign):
    problems = []
    if not c.subject:
        problems.append("Onderwerp ontbreekt")
    acc = db.get(SmtpAccount, c.account_id) if c.account_id else None
    if not acc or not acc.active:
        problems.append("Kies een actief SMTP-account")
    if not c.list_ids:
        problems.append("Kies minimaal één lijst")
    if c.mode == "blokken" and not c.blocks or c.mode == "html" and not c.html.strip():
        problems.append("De inhoud is leeg")
    if c.scheduled_at and c.scheduled_at < now():
        problems.append("Het geplande tijdstip ligt in het verleden")
    if not problems and not eligible(db, c)[0]:
        problems.append("Er zijn geen ontvangers met een geldige grondslag in de gekozen lijsten")
    if problems:
        raise HTTPException(422, "; ".join(problems))


class TestIn(BaseModel):
    to: str


@router.post("/campaigns/{cid}/test")
def test_campaign(cid: int, body: TestIn, request: Request, user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    """Proefversie naar één opgegeven adres (bv. uw eigen adres); onderwerp begint met [TEST]."""
    c = db.get(Campaign, cid) or _404()
    to = body.to.strip().lower()
    if not valid_email(to):
        raise HTTPException(422, "Ongeldig e-mailadres")
    acc = db.get(SmtpAccount, c.account_id) if c.account_id else None
    if not acc:
        raise HTTPException(422, "Kies eerst een SMTP-account")
    html = render.personalize(campaign_html(db, c), render.SAMPLE, True)
    m = enqueue(db, to=to, subject="[TEST] " + render.personalize(c.subject, render.SAMPLE, False), html=html,
                text=render.html_to_text(html), account=acc, transactional=True, ref=f"test-campagne-{c.id}",
                attachments=list(c.attachments or []))
    db.commit()
    log(db, user.email, "campagne_test", "campagne", c.id, after={"aan": to}, ip=client_ip(request))
    process_queue()
    db.refresh(m)
    return {"ok": m.status == "verzonden", "status": m.status, "melding": m.smtp_response or m.last_error}


@router.post("/campaigns/{cid}/submit")
def submit(cid: int, user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    if c.status != "concept":
        raise HTTPException(409, "Alleen een concept kan ter goedkeuring worden aangeboden")
    _ready(db, c)
    c.status, c.submitted_by = "ter_goedkeuring", user.email
    db.commit()
    log(db, user.email, "campagne_ter_goedkeuring", "campagne", c.id)
    return _camp(db, c)


@router.post("/campaigns/{cid}/approve")
def approve(cid: int, request: Request, user: User = Depends(require("goedkeuren")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    if c.status != "ter_goedkeuring":
        raise HTTPException(409, "Deze campagne wacht niet op goedkeuring")
    if cfg(db, "verzending").get("vier_ogen") and user.email in (c.created_by, c.submitted_by):
        raise HTTPException(403, "Vier-ogenprincipe: een andere gebruiker moet deze campagne goedkeuren")
    _ready(db, c)
    c.status, c.approved_by, c.approved_at = "goedgekeurd", user.email, now()
    db.commit()
    log(db, user.email, "campagne_goedgekeurd", "campagne", c.id, after={"gepland": c.scheduled_at.isoformat() if c.scheduled_at else "direct"},
        ip=client_ip(request))
    if not c.scheduled_at:
        from ..sender import start_campaign
        start_campaign(db, c)
    return _camp(db, c)


class RejectIn(BaseModel):
    reden: str = ""


@router.post("/campaigns/{cid}/reject")
def reject(cid: int, body: RejectIn, user: User = Depends(require("goedkeuren")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    if c.status not in ("ter_goedkeuring", "goedgekeurd"):
        raise HTTPException(409, "Niet mogelijk in deze status")
    c.status, c.approved_by, c.approved_at = "concept", "", None
    db.commit()
    log(db, user.email, "campagne_afgekeurd", "campagne", c.id, after={"reden": body.reden})
    return _camp(db, c)


@router.post("/campaigns/{cid}/withdraw")
def withdraw(cid: int, user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    if c.status not in ("ter_goedkeuring", "goedgekeurd"):
        raise HTTPException(409, "Niet mogelijk in deze status")
    if c.status == "goedgekeurd" and not has_perm(user, "goedkeuren"):
        raise HTTPException(403, "Een goedgekeurde campagne kan alleen door een goedkeurder worden ingetrokken")
    c.status, c.approved_by, c.approved_at = "concept", "", None
    db.commit()
    log(db, user.email, "campagne_ingetrokken", "campagne", c.id)
    return _camp(db, c)


@router.post("/campaigns/{cid}/cancel")
def cancel(cid: int, user: User = Depends(require("goedkeuren")), db: Session = Depends(get_db)):
    """Stopt een lopende verzending: nog niet verzonden berichten worden geannuleerd."""
    c = db.get(Campaign, cid) or _404()
    if c.status not in ("goedgekeurd", "verzenden"):
        raise HTTPException(409, "Niet mogelijk in deze status")
    n = db.query(Message).filter(Message.campaign_id == c.id, Message.status.in_(["wachtrij", "uitgesteld"])).update(
        {"status": "geannuleerd", "last_error": f"Geannuleerd door {user.email}"}, synchronize_session=False)
    c.status, c.finished_at = "geannuleerd", now()
    db.commit()
    log(db, user.email, "campagne_geannuleerd", "campagne", c.id, after={"geannuleerde_berichten": n}, level="waarschuwing")
    return _camp(db, c)


@router.post("/campaigns/{cid}/duplicate")
def duplicate(cid: int, user: User = Depends(require("campagnes")), db: Session = Depends(get_db)):
    c = db.get(Campaign, cid) or _404()
    n = Campaign(name=f"{c.name} (kopie)"[:200], subject=c.subject, account_id=c.account_id, template_id=c.template_id, mode=c.mode,
                 blocks=c.blocks, html=c.html, text=c.text, list_ids=c.list_ids, attachments=c.attachments, created_by=user.email)
    db.add(n)
    db.commit()
    return _camp(db, n)


def _404():
    raise HTTPException(404, "Niet gevonden")
