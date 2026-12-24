"""API van de boekhouding: leveranciers, inkoop, bank, btw, winst en verlies, rapportages en urenimport."""
from datetime import date
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core import get_setting, log, put_setting, today
from ..db import get_db
from ..models import BankTransaction, Employee, Location, PurchaseInvoice, Supplier, SupplierPayment, User
from ..security import delete_secret, get_secret, require, require_director, set_secret
from ..services import bank
from ..services import bookkeeping as bk

router = APIRouter(prefix="/api/bookkeeping", tags=["boekhouding"])
fin = require("financieel")
MAX_UPLOAD = 20 * 1024 * 1024


def fail(e: ValueError):
    raise HTTPException(400, str(e))


async def read_upload(f: UploadFile) -> bytes:
    data = await f.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "Bestand te groot (max. 20 MB)")
    return data


def period(start: date | None, end: date | None) -> tuple[date, date]:
    t = today()
    s, e = start or date(t.year, 1, 1), end or t
    if s > e or (e - s).days > 3700:
        raise HTTPException(400, "Kies een geldige periode")
    return s, e


@router.get("/summary")
def summary(_: User = Depends(fin), db: Session = Depends(get_db)):
    return bk.summary(db)


@router.get("/options")
def options(_: User = Depends(fin), db: Session = Depends(get_db)):
    return {"categorieen": get_setting(db, "boekhouding")["categorieen"], "btw_soorten": bk.VAT_TYPES, "rapporten": bk.REPORTS}


# ------------------------------------------------------------------ leveranciers
class SupplierIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    contact_name: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    postal_code: str | None = Field(None, max_length=10)
    city: str | None = None
    country: str = Field("NL", min_length=2, max_length=2)
    vat_number: str | None = Field(None, max_length=20)
    kvk: str | None = Field(None, max_length=20)
    iban: str | None = Field(None, max_length=34)
    payment_days: int = Field(30, ge=0, le=365)
    active: bool = True


def iban_ok(v: str) -> bool:
    v = v.replace(" ", "").upper()
    if not (15 <= len(v) <= 34 and v.isalnum() and v[:2].isalpha() and v[2:4].isdigit()):
        return False
    return int("".join(str(int(c, 36)) for c in v[4:] + v[:4])) % 97 == 1


def _supplier(db: Session, s: Supplier, body: SupplierIn) -> Supplier:
    if body.iban and not iban_ok(body.iban):
        raise HTTPException(400, "Dit IBAN klopt niet")
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    s.name, s.country = body.name.strip(), body.country.upper()
    s.iban = body.iban.replace(" ", "").upper() if body.iban else None
    db.add(s)
    db.commit()
    return s


@router.get("/suppliers")
def suppliers(_: User = Depends(fin), db: Session = Depends(get_db)):
    open_ = {r["id"]: r["totaal"] for r in bk.open_items(db, "crediteuren")["relaties"]}
    return [{**s.to_dict(), "open": open_.get(s.id, 0)} for s in db.query(Supplier).order_by(Supplier.name)]


@router.post("/suppliers")
def add_supplier(body: SupplierIn, u: User = Depends(fin), db: Session = Depends(get_db)):
    if any(s.name.strip().lower() == body.name.strip().lower() for s in db.query(Supplier)):
        raise HTTPException(409, "Deze leverancier bestaat al")
    s = _supplier(db, Supplier(), body)
    log(db, u.email, "leverancier_toegevoegd", "supplier", s.id, {"naam": s.name})
    return s.to_dict()


@router.put("/suppliers/{sid}")
def edit_supplier(sid: int, body: SupplierIn, u: User = Depends(fin), db: Session = Depends(get_db)):
    s = db.get(Supplier, sid) or _404()
    old = s.iban
    s = _supplier(db, s, body)
    log(db, u.email, "leverancier_gewijzigd", "supplier", s.id, {"iban_gewijzigd": old != s.iban})  # controle tegen factuurfraude
    return s.to_dict()


def _404():
    raise HTTPException(404, "Niet gevonden")


# ------------------------------------------------------------------ inkoopfacturen
class PurchaseLine(BaseModel):
    omschrijving: str = ""
    categorie: str
    bedrag: float
    btw_pct: float = 21
    btw: float | None = None


class PurchaseIn(BaseModel):
    supplier_id: int
    invoice_number: str
    invoice_date: date
    due_date: date | None = None
    lines: list[PurchaseLine]
    vat_type: str = "normaal"
    vat_deductible: bool = True
    notes: str | None = None


def purchase_out(db: Session, p: PurchaseInvoice) -> dict:
    return {**p.to_dict(exclude=("file_path", "invoice_key")), "supplier": db.get(Supplier, p.supplier_id).name, "heeft_bestand": bool(p.file_path)}


@router.get("/purchases")
def purchases(_: User = Depends(fin), db: Session = Depends(get_db)):
    bk.refresh_purchases(db)
    db.commit()
    return [purchase_out(db, p) for p in db.query(PurchaseInvoice).order_by(PurchaseInvoice.invoice_date.desc(), PurchaseInvoice.id.desc())]


@router.post("/purchases")
def add_purchase(body: PurchaseIn, u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        return purchase_out(db, bk.save_purchase(db, body.model_dump(), u.email))
    except bk.BookError as e:
        fail(e)


@router.get("/purchases/{pid}")
def get_purchase(pid: int, _: User = Depends(fin), db: Session = Depends(get_db)):
    p = db.get(PurchaseInvoice, pid) or _404()
    return {**purchase_out(db, p), "betalingen": [x.to_dict() for x in db.query(SupplierPayment).filter_by(purchase_id=pid)]}


@router.put("/purchases/{pid}")
def edit_purchase(pid: int, body: PurchaseIn, u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        return purchase_out(db, bk.save_purchase(db, body.model_dump(), u.email, db.get(PurchaseInvoice, pid) or _404()))
    except bk.BookError as e:
        fail(e)


@router.delete("/purchases/{pid}")
def delete_purchase(pid: int, u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        bk.delete_purchase(db, db.get(PurchaseInvoice, pid) or _404(), u.email)
    except bk.BookError as e:
        fail(e)
    return {"ok": True}


@router.post("/purchases/{pid}/file")
async def purchase_file(pid: int, file: UploadFile = File(...), u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        return purchase_out(db, bk.attach_file(db, db.get(PurchaseInvoice, pid) or _404(), await read_upload(file), file.filename or "factuur", u.email))
    except bk.BookError as e:
        fail(e)


def purchase_download(db: Session, pid: int) -> FileResponse:
    p = db.get(PurchaseInvoice, pid) or _404()
    if not p.file_path:
        _404()
    return FileResponse(p.file_path, filename=p.file_name)


@router.get("/purchases/{pid}/file")
def purchase_file_get(pid: int, _: User = Depends(fin), db: Session = Depends(get_db)):
    return purchase_download(db, pid)


class PayIn(BaseModel):
    amount: float
    date: date
    reference: str = ""


@router.post("/purchases/{pid}/payments")
def pay(pid: int, body: PayIn, u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        return purchase_out(db, bk.pay_purchase(db, db.get(PurchaseInvoice, pid) or _404(), body.amount, body.date, body.reference, u.email))
    except bk.BookError as e:
        fail(e)


# ------------------------------------------------------------------ bank
@router.post("/bank/import")
async def bank_import(file: UploadFile = File(...), u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        return bank.import_statement(db, await read_upload(file), file.filename or "bankafschrift", u.email)
    except bank.BankError as e:
        fail(e)


def bank_rows(db: Session, status: str | None, start: date | None, end: date | None) -> list[dict]:
    q = db.query(BankTransaction)
    if status:
        q = q.filter(BankTransaction.status == status)
    if start:
        q = q.filter(BankTransaction.date >= start)
    if end:
        q = q.filter(BankTransaction.date <= end)
    return [t.to_dict(exclude=("dedupe_key",)) for t in q.order_by(BankTransaction.date.desc(), BankTransaction.id.desc()).limit(2000)]


@router.get("/bank")
def bank_list(status: str | None = None, start: date | None = None, end: date | None = None, _: User = Depends(fin), db: Session = Depends(get_db)):
    return bank_rows(db, status, start, end)


@router.get("/bank/{tid}/suggestions")
def bank_suggest(tid: int, _: User = Depends(fin), db: Session = Depends(get_db)):
    return bank.suggestions(db, db.get(BankTransaction, tid) or _404())


class AllocItem(BaseModel):
    soort: str
    id: int | None = None
    code: str | None = None
    bedrag: float = 0


@router.post("/bank/{tid}/allocate")
def bank_allocate(tid: int, body: list[AllocItem], u: User = Depends(fin), db: Session = Depends(get_db)):
    tx = db.get(BankTransaction, tid) or _404()
    try:
        bank.allocate(db, tx, [i.model_dump() for i in body], u.email)
    except bank.BankError as e:
        db.rollback()
        fail(e)
    log(db, u.email, "banktransactie_verwerkt", "bank_transaction", tid)
    return tx.to_dict(exclude=("dedupe_key",))


@router.post("/bank/{tid}/release")
def bank_release(tid: int, u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        return bank.release(db, db.get(BankTransaction, tid) or _404(), u.email).to_dict(exclude=("dedupe_key",))
    except bank.BankError as e:
        db.rollback()
        fail(e)


# ------------------------------------------------------------------ overzichten en export
@router.get("/vat")
def vat(start: date, end: date, _: User = Depends(fin), db: Session = Depends(get_db)):
    return bk.vat_report(db, *period(start, end))


@router.get("/profit-loss")
def profit_loss(start: date | None = None, end: date | None = None, _: User = Depends(fin), db: Session = Depends(get_db)):
    return bk.profit_loss(db, *period(start, end))


@router.get("/open-items/{kind}")
def open_items(kind: str, _: User = Depends(fin), db: Session = Depends(get_db)):
    if kind not in ("debiteuren", "crediteuren"):
        _404()
    return bk.open_items(db, kind)


def export_file(db: Session, name: str, start: date | None, end: date | None, fmt: str, actor: str) -> FileResponse:
    if fmt not in ("pdf", "xlsx"):
        raise HTTPException(400, "Kies pdf of xlsx")
    try:
        out = bk.export(db, name, *period(start, end), fmt, actor)
    except bk.BookError as e:
        fail(e)
    return FileResponse(out, filename=out.name)


@router.get("/export/{name}")
def export(name: str, fmt: str = "pdf", start: date | None = None, end: date | None = None, u: User = Depends(fin), db: Session = Depends(get_db)):
    return export_file(db, name, start, end, fmt, u.email)


# ------------------------------------------------------------------ uren uit Clean Tijdregistratie
class HoursSettings(BaseModel):
    url: str = ""
    key: str | None = None


def clean_url(v: str, allow_local: bool = True) -> str:
    """Alleen https, of http binnen de eigen server (localhost of een Docker-servicenaam zonder punt)."""
    v = v.strip().rstrip("/")
    p = urlparse(v)
    if not v:
        return ""
    local = p.hostname in ("localhost", "127.0.0.1") or (p.hostname and "." not in p.hostname)
    if p.username or p.password or not p.hostname or not (p.scheme == "https" or (allow_local and p.scheme == "http" and local)):
        raise HTTPException(400, "Gebruik een adres dat met https:// begint (http mag alleen op dezelfde server)")
    return v


@router.get("/hours/settings")
def hours_settings(_: User = Depends(fin), db: Session = Depends(get_db)):
    c = get_setting(db, "tijdregistratie")
    return {"url": c["url"], "sleutel_ingesteld": bool(get_secret(db, "tijdregistratie_key")),
            "medewerkers": [{"id": e.id, "naam": e.name} for e in db.query(Employee).order_by(Employee.name)],
            "objecten": [{"id": l.id, "naam": f"{l.customer.name if l.customer else ''} - {l.name}"} for l in db.query(Location).order_by(Location.name)]}


@router.put("/hours/settings")
def hours_settings_put(body: HoursSettings, u: User = Depends(require_director), db: Session = Depends(get_db)):
    put_setting(db, "tijdregistratie", {**get_setting(db, "tijdregistratie"), "url": clean_url(body.url)})
    if body.key:
        set_secret(db, "tijdregistratie_key", body.key.strip())
    elif body.key == "":
        delete_secret(db, "tijdregistratie_key")
    log(db, u.email, "instelling_gewijzigd", details={"sleutel": "tijdregistratie"})
    return {"ok": True}


class HoursImport(BaseModel):
    start: date
    end: date
    medewerkers: dict[str, int] = {}
    objecten: dict[str, int] = {}


@router.post("/hours/import")
def hours_import(body: HoursImport, u: User = Depends(fin), db: Session = Depends(get_db)):
    try:
        return bk.import_hours(db, *period(body.start, body.end), {"medewerkers": body.medewerkers, "objecten": body.objecten}, u.email)
    except bk.BookError as e:
        fail(e)
