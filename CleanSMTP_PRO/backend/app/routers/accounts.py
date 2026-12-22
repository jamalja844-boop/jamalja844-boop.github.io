"""SMTP-accounts (TLS/SSL, verbindingstest, testmail, limieten) en afzenderdomeinen (DKIM, SPF/DMARC-controle)."""
import re

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import dnscheck, render
from ..core.audit import diff, log
from ..core.crypto import encrypt_str
from ..core.db import get_db, now
from ..core.models import User
from ..core.security import client_ip, require
from ..importer import valid_email
from ..models import Campaign, Message, SenderDomain, SmtpAccount
from ..sender import enqueue, process_queue, test_connection, usage

router = APIRouter(prefix="/api", tags=["accounts"])
HOST_RE = re.compile(r"^[A-Za-z0-9.-]{1,200}$")


class AccountIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    host: str
    port: int = Field(587, ge=1, le=65535)
    security: str = "starttls"
    username: str = ""
    password: str | None = None  # leeg = ongewijzigd
    from_email: str
    from_name: str = "Clean Schoonmaakbedrijf B.V."
    reply_to: str = ""
    return_path: str = ""
    limit_hour: int = Field(100, ge=1, le=100000)
    limit_day: int = Field(500, ge=1, le=1000000)
    purpose: str = "beide"
    active: bool = True
    note: str = ""


def _check(b: AccountIn):
    if b.security not in ("starttls", "ssl", "geen"):
        raise HTTPException(422, "Beveiliging: starttls, ssl of geen")
    if b.purpose not in ("transactioneel", "nieuwsbrief", "beide"):
        raise HTTPException(422, "Gebruik: transactioneel, nieuwsbrief of beide")
    if not HOST_RE.match(b.host.strip()):
        raise HTTPException(422, "Ongeldige servernaam")
    if not valid_email(b.from_email.strip().lower()) or (b.reply_to and not valid_email(b.reply_to.strip().lower())) \
            or (b.return_path and not valid_email(b.return_path.strip().lower())):
        raise HTTPException(422, "Ongeldig afzender-, antwoord- of bounce-adres")
    if b.limit_hour > b.limit_day:
        raise HTTPException(422, "De uurlimiet kan niet hoger zijn dan de daglimiet")


def _acc_dict(db, a: SmtpAccount) -> dict:
    d = a.public()
    d["gebruik"] = usage(db, a.id)
    return d


@router.get("/accounts")
def list_accounts(user: User = Depends(require("accounts:lezen")), db: Session = Depends(get_db)):
    return [_acc_dict(db, a) for a in db.query(SmtpAccount).order_by(SmtpAccount.name)]


@router.get("/accounts/options")
def account_options(user: User = Depends(require("campagnes:lezen")), db: Session = Depends(get_db)):
    """Beperkte lijst voor de campagne-editor (zonder serverdetails)."""
    return [{"id": a.id, "name": a.name, "from_email": a.from_email, "from_name": a.from_name, "purpose": a.purpose,
             "limit_hour": a.limit_hour, "limit_day": a.limit_day} for a in db.query(SmtpAccount).filter_by(active=True)]


@router.post("/accounts")
def create_account(body: AccountIn, request: Request, user: User = Depends(require("accounts")), db: Session = Depends(get_db)):
    _check(body)
    a = SmtpAccount(**body.model_dump(exclude={"password"}))
    a.host, a.from_email = a.host.strip(), a.from_email.strip().lower()
    a.password = encrypt_str(body.password) if body.password else None
    db.add(a)
    db.commit()
    log(db, user.email, "smtp_account_aangemaakt", "smtp_account", a.id, after=a.public(), ip=client_ip(request))
    return _acc_dict(db, a)


@router.put("/accounts/{aid}")
def update_account(aid: int, body: AccountIn, request: Request, user: User = Depends(require("accounts")), db: Session = Depends(get_db)):
    _check(body)
    a = db.get(SmtpAccount, aid) or _404()
    before = a.public()
    for k, v in body.model_dump(exclude={"password"}).items():
        setattr(a, k, v)
    a.host, a.from_email = a.host.strip(), a.from_email.strip().lower()
    if body.password not in (None, "", "••••••"):
        a.password = encrypt_str(body.password)
    db.commit()
    b, af = diff(before, a.public())
    log(db, user.email, "smtp_account_gewijzigd", "smtp_account", a.id, before=b, after=af, ip=client_ip(request))
    return _acc_dict(db, a)


@router.delete("/accounts/{aid}")
def delete_account(aid: int, request: Request, user: User = Depends(require("accounts")), db: Session = Depends(get_db)):
    a = db.get(SmtpAccount, aid) or _404()
    if db.query(Message).filter(Message.account_id == aid, Message.status.in_(["wachtrij", "uitgesteld", "bezig"])).count():
        raise HTTPException(409, "Er staan nog berichten in de wachtrij voor dit account. Zet het account uit of annuleer die eerst.")
    if db.query(Campaign).filter(Campaign.account_id == aid, Campaign.status.in_(["goedgekeurd", "verzenden"])).count():
        raise HTTPException(409, "Dit account wordt gebruikt door een goedgekeurde campagne")
    log(db, user.email, "smtp_account_verwijderd", "smtp_account", a.id, before=a.public(), ip=client_ip(request), level="waarschuwing")
    db.delete(a)
    db.commit()
    return {"ok": True}


@router.post("/accounts/{aid}/test")
def test_account(aid: int, user: User = Depends(require("accounts")), db: Session = Depends(get_db)):
    a = db.get(SmtpAccount, aid) or _404()
    ok, msg = test_connection(a)
    a.last_test_at, a.last_test_ok, a.last_test_msg = now(), ok, msg
    db.commit()
    log(db, user.email, "smtp_verbinding_getest", "smtp_account", a.id, after={"ok": ok, "melding": msg[:300]})
    return {"ok": ok, "melding": msg}


class TestMailIn(BaseModel):
    to: str


@router.post("/accounts/{aid}/testmail")
def test_mail(aid: int, body: TestMailIn, request: Request, user: User = Depends(require("accounts")), db: Session = Depends(get_db)):
    """Verstuurt één testbericht naar het opgegeven adres (bijvoorbeeld uw eigen adres) en wacht op het resultaat."""
    a = db.get(SmtpAccount, aid) or _404()
    to = body.to.strip().lower()
    if not valid_email(to):
        raise HTTPException(422, "Ongeldig e-mailadres")
    blocks = [{"type": "logo"}, {"type": "kop", "tekst": "Testbericht CLEAN SMTP PRO"},
              {"type": "tekst", "tekst": f"Dit is een testbericht via het SMTP-account **{a.name}** ({a.host}:{a.port}, {a.security}).\n"
                                         f"Verzonden op verzoek van {user.name}."}]
    html = render.build_html("blokken", blocks, "")
    m = enqueue(db, to=to, subject=f"Testbericht {a.name}", html=html, text=render.html_to_text(html), account=a,
                transactional=True, ref="testmail")
    db.commit()
    log(db, user.email, "testmail", "smtp_account", a.id, after={"aan": to, "bericht": m.id}, ip=client_ip(request))
    if m.status == "onderdrukt":
        return {"ok": False, "melding": m.last_error, "bericht": m.id}
    process_queue()
    db.refresh(m)
    return {"ok": m.status == "verzonden", "status": m.status, "melding": m.smtp_response or m.last_error, "bericht": m.id}


# ------------------------------------------------------------------ domeinen
class DomainIn(BaseModel):
    domain: str
    dkim_selector: str = "clean"


@router.get("/domains")
def list_domains(user: User = Depends(require("domeinen:lezen")), db: Session = Depends(get_db)):
    return [d.public() for d in db.query(SenderDomain).order_by(SenderDomain.domain)]


@router.post("/domains")
def add_domain(body: DomainIn, user: User = Depends(require("domeinen")), db: Session = Depends(get_db)):
    dom = body.domain.strip().lower().removeprefix("@")
    if not re.fullmatch(r"(?=.{3,200}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}", dom):
        raise HTTPException(422, "Ongeldige domeinnaam")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", body.dkim_selector.strip().lower()):
        raise HTTPException(422, "Ongeldige DKIM-selector (letters, cijfers en -)")
    if db.query(SenderDomain).filter_by(domain=dom).first():
        raise HTTPException(409, "Dit domein bestaat al")
    pem, pub = dnscheck.generate_dkim()
    d = SenderDomain(domain=dom, dkim_selector=body.dkim_selector.strip().lower(), dkim_private=encrypt_str(pem), dkim_public=pub)
    db.add(d)
    db.commit()
    log(db, user.email, "domein_toegevoegd", "domein", d.id, after={"domain": dom, "selector": d.dkim_selector})
    return d.public()


@router.post("/domains/{did}/rotate-dkim")
def rotate_dkim(did: int, user: User = Depends(require("domeinen")), db: Session = Depends(get_db)):
    d = db.get(SenderDomain, did) or _404()
    pem, pub = dnscheck.generate_dkim()
    d.dkim_private, d.dkim_public, d.dkim_sign = encrypt_str(pem), pub, False
    db.commit()
    log(db, user.email, "dkim_vernieuwd", "domein", d.id, level="waarschuwing")
    return d.public()


@router.post("/domains/{did}/check")
def check_domain(did: int, user: User = Depends(require("domeinen:lezen")), db: Session = Depends(get_db)):
    d = db.get(SenderDomain, did) or _404()
    hosts = sorted({a.host for a in db.query(SmtpAccount) if a.from_email.endswith("@" + d.domain)})
    d.check_result, d.checked_at = dnscheck.check(d.domain, d.dkim_selector, d.dkim_public, hosts), now()
    db.commit()
    return d.public()


class SignIn(BaseModel):
    dkim_sign: bool


@router.put("/domains/{did}/sign")
def set_sign(did: int, body: SignIn, user: User = Depends(require("domeinen")), db: Session = Depends(get_db)):
    d = db.get(SenderDomain, did) or _404()
    if body.dkim_sign and not ((d.check_result or {}).get("dkim") or {}).get("ok"):
        raise HTTPException(409, "Zet DKIM-ondertekening pas aan als de DNS-controle laat zien dat het DKIM-record klopt "
                                 "(anders worden berichten juist afgekeurd).")
    d.dkim_sign = body.dkim_sign
    db.commit()
    log(db, user.email, "dkim_ondertekening", "domein", d.id, after={"aan": body.dkim_sign})
    return d.public()


@router.delete("/domains/{did}")
def delete_domain(did: int, user: User = Depends(require("domeinen")), db: Session = Depends(get_db)):
    d = db.get(SenderDomain, did) or _404()
    log(db, user.email, "domein_verwijderd", "domein", d.id, before={"domain": d.domain}, level="waarschuwing")
    db.delete(d)
    db.commit()
    return {"ok": True}


def _404():
    raise HTTPException(404, "Niet gevonden")
