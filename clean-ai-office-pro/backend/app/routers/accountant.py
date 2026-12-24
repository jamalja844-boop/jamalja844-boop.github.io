"""Boekhoudkoppeling (alleen directeur) en het afgeschermde boekhoudersportaal."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..core import get_setting, log
from ..db import get_db
from ..models import (AccountingLink, AccountingLog, Customer, Invoice, Payment, PurchaseInvoice, Supplier, SupplierPayment, User)
from ..security import current_user, get_secret, require_director
from ..services import accounting, finance
from ..services import bookkeeping as bk
from ..services.accounting_providers import PROVIDERS, ProviderError
from .bookkeeping import bank_rows, export_file, period, purchase_download, purchase_out

router = APIRouter(prefix="/api", tags=["boekhouder"])


def run(fn, *a):
    try:
        return fn(*a)
    except ProviderError as e:
        raise HTTPException(400, str(e))


# ------------------------------------------------------------------ koppeling instellen
@router.get("/accounting")
def overview(_: User = Depends(require_director), db: Session = Depends(get_db)):
    c = accounting.config(db)
    out = []
    for P in PROVIDERS.values():
        cfg = c["pakketten"].get(P.key, {})
        has = {n: bool(get_secret(db, f"boekhoud_{P.key}_{n}")) for n, _, s, _ in P.fields if s}
        out.append({"key": P.key, "naam": P.name, "methode": P.auth, "soorten": sorted(P.kinds), "beperkingen": P.limits, "nodig": P.account, "administraties": P.admins,
                    "velden": [{"naam": n, "label": l, "geheim": s, "uitleg": h, "waarde": "" if s else cfg.get(n, ""), "ingesteld": has.get(n, bool(cfg.get(n)))} for n, l, s, h in P.fields],
                    "instellingen": [{"sleutel": k, "label": l, "lijst": o, "verplicht": r} for k, l, o, r in P.needs],
                    "kosten_per_categorie": any(n[0] == "kosten" for n in P.needs),
                    "administratie": cfg.get("administratie", ""), "mapping": cfg.get("mapping", {}),
                    "verbonden": bool(get_secret(db, f"boekhoud_{P.key}_refresh_token")) if P.auth == "oauth" else all(has.values())})
    return {"actief": c["provider"], "auto": c["auto"], "interval": c["interval"], "vanaf": c["vanaf"], "laatste": c["laatste"], "simulatie": settings.dry_run,
            "redirect_uri": accounting.redirect_uri(), "categorieen": get_setting(db, "boekhouding")["categorieen"], "pakketten": out, "status": accounting.status(db)}


class ConfigIn(BaseModel):
    provider: str | None = None
    velden: dict[str, str] | None = None
    administratie: str | None = None
    mapping: dict[str, str | None] | None = None
    auto: bool | None = None
    interval: int | None = Field(None, ge=15, le=1440)
    vanaf: date | None = None


@router.put("/accounting")
def configure(body: ConfigIn, u: User = Depends(require_director), db: Session = Depends(get_db)):
    d = body.model_dump()
    d["vanaf"] = str(body.vanaf) if body.vanaf else None
    run(accounting.save_config, db, d, u.email)
    return overview(u, db)


@router.post("/accounting/test")
def test(u: User = Depends(require_director), db: Session = Depends(get_db)):
    run(accounting.ensure_live)
    p = run(accounting.make, db)
    try:
        msg, ok = run(p.test), True
    except HTTPException as e:
        msg, ok = e.detail, False
    db.add(AccountingLog(provider=p.key, ref="Verbindingstest", status="ok" if ok else "fout", message=msg))
    db.commit()
    return {"ok": ok, "melding": msg}


@router.get("/accounting/options")
def options(_: User = Depends(require_director), db: Session = Depends(get_db)):
    run(accounting.ensure_live)
    return run(run(accounting.make, db).options)


@router.post("/accounting/sync")
def sync(u: User = Depends(require_director), db: Session = Depends(get_db)):
    return run(accounting.sync, db, u.email)


@router.post("/accounting/disconnect")
def disconnect(u: User = Depends(require_director), db: Session = Depends(get_db)):
    key = accounting.config(db)["provider"]
    if key:
        accounting.disconnect(db, key, u.email)
    return {"ok": True}


@router.get("/accounting/log")
def sync_log(status: str | None = None, limit: int = 200, _: User = Depends(require_director), db: Session = Depends(get_db)):
    q = db.query(AccountingLog)
    if status:
        q = q.filter_by(status=status)
    return [x.to_dict() for x in q.order_by(AccountingLog.id.desc()).limit(min(limit, 1000))]


@router.post("/accounting/links/{lid}/resolve")
def resolve(lid: int, staat_erin: bool, u: User = Depends(require_director), db: Session = Depends(get_db)):
    run(accounting.resolve, db, lid, staat_erin, u.email)
    return {"ok": True}


@router.get("/accounting/relations")
def relations(_: User = Depends(require_director), db: Session = Depends(get_db)):
    c = accounting.config(db)
    admin = str(accounting.provider_cfg(db, c["provider"]).get("administratie") or "")
    links = {(l.kind, l.local_id): l.remote_id for l in db.query(AccountingLink).filter_by(provider=c["provider"], administration=admin, status="ok")}
    return [{"soort": k, "id": x.id, "naam": x.name, "nummer": links.get((k, x.id), "")} for k, m in (("klant", Customer), ("leverancier", Supplier)) for x in db.query(m).order_by(m.name)]


class RelationIn(BaseModel):
    soort: str
    id: int
    nummer: str = ""


@router.put("/accounting/relations")
def set_relation(body: RelationIn, u: User = Depends(require_director), db: Session = Depends(get_db)):
    run(accounting.set_relation, db, body.soort, body.id, body.nummer, u.email)
    return {"ok": True}


@router.post("/accounting/oauth/start")
def oauth_start(u: User = Depends(require_director), db: Session = Depends(get_db)):
    return {"url": run(accounting.oauth_start, db, accounting.config(db)["provider"])}


@router.get("/accounting/oauth/callback")
def oauth_callback(state: str = "", code: str = "", db: Session = Depends(get_db)):
    """Terugkeer van het boekhoudpakket. Zonder inlogtoken, daarom beveiligd met een eenmalige geheime code (state)."""
    ok = "1"
    try:
        if not code:
            raise ProviderError("geen toestemming gegeven")
        accounting.oauth_finish(db, state, code)
    except (ProviderError, KeyError):
        ok = "0"
    return RedirectResponse(f"{settings.public_url.rstrip('/')}/boekhoudkoppeling?verbonden={ok}")


# ------------------------------------------------------------------ boekhoudersportaal (alleen lezen)
def part(name: str):
    def dep(u: User = Depends(current_user)) -> User:
        if u.role != "directeur" and not (u.role == "boekhouder" and name in (u.permissions or [])):
            raise HTTPException(403, "Dit onderdeel is niet voor u vrijgegeven")
        return u
    return dep


@router.get("/accountant/overview")
def portal(u: User = Depends(current_user), db: Session = Depends(get_db)):
    if u.role not in ("directeur", "boekhouder"):
        raise HTTPException(403, "Geen toegang")
    parts = list(bk.PORTAL_PARTS) if u.role == "directeur" else [p for p in bk.PORTAL_PARTS if p in (u.permissions or [])]
    return {"onderdelen": [{"code": p, "naam": bk.PORTAL_PARTS[p]} for p in parts], "bedrijf": bk.company_info(db)["naam"]}


@router.get("/accountant/sales")
def sales(start: date, end: date, _: User = Depends(part("verkoop")), db: Session = Depends(get_db)):
    s, e = period(start, end)
    finance.refresh_status(db)
    names = {c.id: c.name for c in db.query(Customer)}
    keep = ("id", "number", "invoice_date", "due_date", "amount_excl", "vat_amount", "amount_incl", "paid_amount", "status", "vat_reverse")
    return [{**{k: getattr(i, k) for k in keep}, "customer": names[i.customer_id],
             "betalingen": [{"datum": p.date, "bedrag": p.amount} for p in db.query(Payment).filter_by(invoice_id=i.id)]} for i in reversed(bk._sales(db, s, e))]


@router.get("/accountant/sales/{iid}/pdf")
def sale_pdf(iid: int, u: User = Depends(part("verkoop")), db: Session = Depends(get_db)):
    from ..services import invoicing
    from pathlib import Path
    inv = db.get(Invoice, iid)
    if not inv or inv.status in finance.NOT_SENT:
        raise HTTPException(404, "Niet gevonden")
    if not inv.pdf_path or not Path(inv.pdf_path).exists():
        invoicing.generate_pdf(db, inv, u.email)
    log(db, u.email, "document_gedownload", "invoice", iid)
    return FileResponse(inv.pdf_path, filename=f"{inv.number}.pdf", media_type="application/pdf")


@router.get("/accountant/purchases")
def purchases(start: date, end: date, _: User = Depends(part("inkoop")), db: Session = Depends(get_db)):
    return [{**purchase_out(db, p), "betalingen": [{"datum": x.date, "bedrag": x.amount} for x in db.query(SupplierPayment).filter_by(purchase_id=p.id)]}
            for p in reversed(bk._purchases(db, *period(start, end)))]


@router.get("/accountant/purchases/{pid}/file")
def purchase_file(pid: int, u: User = Depends(part("inkoop")), db: Session = Depends(get_db)):
    r = purchase_download(db, pid)
    log(db, u.email, "document_gedownload", "purchase_invoice", pid)
    return r


@router.get("/accountant/bank")
def bank(start: date, end: date, _: User = Depends(part("bank")), db: Session = Depends(get_db)):
    return bank_rows(db, None, *period(start, end))


@router.get("/accountant/vat")
def vat(start: date, end: date, _: User = Depends(part("btw")), db: Session = Depends(get_db)):
    return bk.vat_report(db, *period(start, end))


@router.get("/accountant/profit-loss")
def pl(start: date, end: date, _: User = Depends(part("rapportages")), db: Session = Depends(get_db)):
    return bk.profit_loss(db, *period(start, end))


@router.get("/accountant/open-items/{kind}")
def open_items(kind: str, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if kind not in ("debiteuren", "crediteuren"):
        raise HTTPException(404)
    part("verkoop" if kind == "debiteuren" else "inkoop")(u)
    return bk.open_items(db, kind)


EXPORT_PART = {"winst-verlies": "rapportages", "btw": "btw", "debiteuren": "verkoop", "verkoop": "verkoop", "crediteuren": "inkoop", "inkoop": "inkoop", "bank": "bank"}


@router.get("/accountant/export/{name}")
def export(name: str, start: date, end: date, fmt: str = "xlsx", u: User = Depends(current_user), db: Session = Depends(get_db)):
    if name not in EXPORT_PART:
        raise HTTPException(404)
    part(EXPORT_PART[name])(u)
    return export_file(db, name, start, end, fmt, u.email)
