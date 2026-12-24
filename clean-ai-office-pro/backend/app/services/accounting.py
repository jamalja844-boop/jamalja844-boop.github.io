"""Synchronisatie met het gekozen boekhoudpakket: relaties, verkoop, inkoop, betalingen en documenten.

Dubbel boeken wordt op drie manieren voorkomen: per record een koppelregel met unieke sleutel, zoeken op factuurnummer in
het pakket, en bij een onduidelijk antwoord eerst controleren in plaats van opnieuw sturen."""
import hashlib
import json
import mimetypes
import secrets
import threading
import time
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy.orm import Session

from ..config import settings
from ..core import get_setting, log, notify, put_setting
from ..models import (AccountingLink, AccountingLog, Customer, Invoice, Payment, PurchaseInvoice, Supplier, SupplierPayment)
from ..security import delete_secret, get_secret, set_secret
from .accounting_providers import PROVIDERS, Provider, ProviderError, Uncertain
from .bookkeeping import sale_vat
from . import finance

KEY = "boekhoudkoppeling"
_lock = threading.Lock()  # shortcut: één synchronisatie per serverproces; bij meerdere processen vangt de unieke koppelregel dubbel werk op


def config(db: Session) -> dict:
    c = {"provider": "", "auto": False, "interval": 60, "vanaf": None, "laatste": None, **get_setting(db, KEY)}
    c["pakketten"] = c.get("pakketten") or {}
    return c


def provider_cfg(db: Session, key: str) -> dict:
    return config(db)["pakketten"].get(key, {})


def make(db: Session, key: str | None = None) -> Provider:
    key = key or config(db)["provider"]
    if key not in PROVIDERS:
        raise ProviderError("Kies eerst uw boekhoudpakket")
    return PROVIDERS[key](provider_cfg(db, key), lambda n: get_secret(db, f"boekhoud_{key}_{n}"), lambda n, v: set_secret(db, f"boekhoud_{key}_{n}", v))


def ensure_live() -> None:
    """In de testomgeving en in simulatiestand gaat er nooit iets naar een echt boekhoudpakket."""
    if settings.dry_run:
        raise ProviderError("De simulatiestand staat aan: er wordt niets naar een boekhoudpakket verstuurd. Zet DRY_RUN=false in backend/.env om echt te koppelen.")


# ------------------------------------------------------------------ instellen
def save_config(db: Session, body: dict, actor: str) -> None:
    c = config(db)
    key = body.get("provider") if body.get("provider") is not None else c["provider"]
    if key and key not in PROVIDERS:
        raise ProviderError("Onbekend boekhoudpakket")
    new = {"provider": key}
    for k in ("auto", "interval", "vanaf"):
        if body.get(k) is not None:
            new[k] = body[k]
    if key:
        P, cfg = PROVIDERS[key], dict(c["pakketten"].get(key, {}))
        for name, _, secret, _ in P.fields:
            v = (body.get("velden") or {}).get(name)
            if v is None:
                continue
            if name == "url" and v:
                from ..routers.bookkeeping import clean_url
                v = clean_url(v)
            if name == "ondertekensleutel" and v and len(v) < 16:
                raise ProviderError("Gebruik een ondertekensleutel van minstens 16 tekens")
            if secret:
                set_secret(db, f"boekhoud_{key}_{name}", v.strip()) if v else delete_secret(db, f"boekhoud_{key}_{name}")
            else:
                cfg[name] = v.strip()
        if body.get("administratie") is not None:
            cfg["administratie"] = str(body["administratie"]).strip()
        if body.get("mapping") is not None:
            allowed = {n[0] for n in P.needs}
            cfg["mapping"] = {k: str(v).strip() for k, v in body["mapping"].items() if v not in (None, "") and (k in allowed or k.startswith("kosten:"))}
        new["pakketten"] = {**c["pakketten"], key: cfg}
    put_setting(db, KEY, new)
    log(db, actor, "boekhoudkoppeling_gewijzigd", details={"pakket": key})


def disconnect(db: Session, key: str, actor: str) -> None:
    for name in [f[0] for f in PROVIDERS[key].fields if f[2]] + ["access_token", "refresh_token"]:
        delete_secret(db, f"boekhoud_{key}_{name}")
    put_setting(db, KEY, {"auto": False})
    log(db, actor, "boekhoudkoppeling_verbroken", details={"pakket": key})


def redirect_uri() -> str:
    return settings.public_url.rstrip("/") + "/api/accounting/oauth/callback"


def oauth_start(db: Session, key: str) -> str:
    ensure_live()
    p = make(db, key)
    if p.auth != "oauth":
        raise ProviderError("Dit pakket gebruikt een API-sleutel in plaats van inloggen")
    p.field("client_secret")
    state = secrets.token_urlsafe(32)
    put_setting(db, "boekhoud_oauth", {"state": hashlib.sha256(state.encode()).hexdigest(), "provider": key, "ts": time.time()})
    return p.oauth_url(redirect_uri(), state)


def oauth_finish(db: Session, state: str, code: str) -> str:
    st = get_setting(db, "boekhoud_oauth")
    ok = st.get("state") and secrets.compare_digest(st["state"], hashlib.sha256(state.encode()).hexdigest()) and time.time() - st["ts"] < 900
    if not ok:
        raise ProviderError("De koppelpoging is verlopen. Begin opnieuw.")
    put_setting(db, "boekhoud_oauth", {"state": None})  # eenmalig te gebruiken
    make(db, st["provider"]).oauth_finish(code, redirect_uri())
    log(db, "directeur", "boekhoudkoppeling_gemaakt", details={"pakket": st["provider"]})
    return st["provider"]


# ------------------------------------------------------------------ gegevens klaarmaken
def contact_dto(c: Customer | Supplier) -> dict:
    return {"id": c.id, "naam": c.name, "contactpersoon": c.contact_name or "", "email": c.email or "", "telefoon": c.phone or "", "adres": c.address or "",
            "postcode": c.postal_code or "", "plaats": c.city or "", "land": getattr(c, "country", "NL") or "NL", "btw_nummer": c.vat_number or "", "kvk": c.kvk or "",
            "iban": getattr(c, "iban", None) or ""}


def sale_dto(inv: Invoice) -> dict:
    def soort(pct): return "vverlegd" if inv.vat_reverse else {21.0: "v21", 9.0: "v9"}.get(float(pct), "v0")
    vat = sale_vat(inv)
    lines = inv.lines or [{"omschrijving": f"Schoonmaakdiensten {inv.period}", "bedrag": inv.amount_excl, "btw_pct": next(iter(vat))}]
    return {"id": inv.id, "nummer": inv.number, "omschrijving": f"Factuur {inv.number}", "datum": inv.invoice_date, "vervaldatum": inv.due_date,
            "regels": [{"omschrijving": l["omschrijving"], "bedrag": l["bedrag"], "pct": l["btw_pct"], "btw_soort": soort(l["btw_pct"])} for l in lines],
            "btw": {soort(p): v for p, v in vat.items()}, "excl": inv.amount_excl, "incl": inv.amount_incl}


def purchase_dto(p: PurchaseInvoice) -> dict:
    def soort(pct): return {"verlegd": "iverlegd", "eu": "ieu", "buiten_eu": "ibuiten"}.get(p.vat_type) or {21.0: "i21", 9.0: "i9"}.get(float(pct), "i0")
    lines = p.lines
    if p.vat_type == "normaal" and not p.vat_deductible:  # niet-aftrekbare btw hoort in het pakket bij de kosten
        lines = [{**l, "bedrag": round(l["bedrag"] + l["btw"], 2), "btw": 0.0, "btw_pct": 0} for l in lines]
    vat: dict[str, list] = {}
    for l in lines:
        v = vat.setdefault(soort(l["btw_pct"]), [0.0, 0.0])
        v[0], v[1] = round(v[0] + l["bedrag"], 2), round(v[1] + l["btw"], 2)
    return {"id": p.id, "nummer": p.invoice_number, "eigen_nummer": p.number, "omschrijving": f"Inkoop {p.number}", "datum": p.invoice_date, "vervaldatum": p.due_date,
            "regels": [{"omschrijving": l["omschrijving"], "bedrag": l["bedrag"], "pct": l["btw_pct"], "btw_soort": soort(l["btw_pct"]), "categorie": l["categorie"]} for l in lines],
            "btw": {k: tuple(v) for k, v in vat.items()}, "excl": round(sum(l["bedrag"] for l in lines), 2), "incl": p.amount_incl, "btw_aftrekbaar": p.vat_deductible}


# ------------------------------------------------------------------ synchroniseren
class Sync:
    def __init__(self, db: Session, p: Provider):
        self.db, self.p, self.count = db, p, Counter()
        self.contacts: dict[tuple, str] = {}

    def write(self, kind, ref, status, msg):
        self.db.add(AccountingLog(provider=self.p.key, kind=kind, ref=ref[:200], status=status, message=str(msg)[:1000]))
        self.db.commit()

    def link(self, kind, local_id) -> AccountingLink | None:
        return self.db.query(AccountingLink).filter_by(provider=self.p.key, administration=self.p.admin, kind=kind, local_id=local_id).first()

    def push(self, kind: str, local_id: int, ref: str, send, find=None) -> str | None:
        """Verstuurt één record precies één keer. Geeft het id in het pakket terug, of None als het niet lukte."""
        l = self.link(kind, local_id)
        if l and l.status == "ok":
            return l.remote_id
        try:
            if l:  # vorige keer geen duidelijk antwoord
                rid = find() if find else None
                if rid:
                    l.remote_id, l.status = rid, "ok"
                    self.db.commit()
                    self.write(kind, ref, "ok", "Bleek al verwerkt te zijn; niet opnieuw verstuurd")
                    return rid
                if not find:
                    self.count["controleren"] += 1
                    return None
            else:
                rid = find() if find else None
                l = AccountingLink(provider=self.p.key, administration=self.p.admin, kind=kind, local_id=local_id, status="bezig")
                self.db.add(l)
                self.db.commit()
                if rid:
                    l.remote_id, l.status = rid, "ok"
                    self.db.commit()
                    self.count["al_aanwezig"] += 1
                    self.write(kind, ref, "info", f"Stond al in {self.p.name}; gekoppeld en niet dubbel geboekt")
                    return rid
            rid = str(send())
        except Uncertain as e:
            self.count["fouten"] += 1
            self.write(kind, ref, "fout", f"{e}. Mogelijk wel geboekt; " + ("wordt bij de volgende synchronisatie gecontroleerd." if find else f"kijk in {self.p.name} en kies bij 'Controleren' wat u ziet."))
            return None
        except ProviderError as e:
            if l:  # zeker geweigerd: na herstel van de oorzaak mag het opnieuw
                self.db.delete(l)
                self.db.commit()
            self.count["fouten"] += 1
            self.write(kind, ref, "fout", e)
            return None
        l.remote_id, l.status = rid[:200], "ok"
        self.db.commit()
        self.count[kind] += 1
        self.write(kind, ref, "ok", "Verwerkt")
        return rid

    def contact(self, kind: str, obj) -> str | None:
        if (kind, obj.id) in self.contacts:
            return self.contacts[kind, obj.id]
        dto = contact_dto(obj)
        fp = hashlib.sha256(json.dumps(dto, sort_keys=True).encode()).hexdigest()
        l = self.link(kind, obj.id)
        rid = l.remote_id if l and l.status == "ok" else None
        if kind not in self.p.kinds and not rid:
            if self.p.key == "yuki":
                rid = "n.v.t."  # inkoop gaat als bestand; Yuki herkent de leverancier zelf
            else:
                self.count["fouten"] += 1
                self.write(kind, obj.name, "fout", f"Vul bij Relaties het nummer in dat deze {kind} in {self.p.name} heeft")
        elif not rid:
            rid = self.push(kind, obj.id, obj.name, lambda: self.p.contact(kind, dto, None), (lambda: self.p.find_contact(kind, dto)) if type(self.p).find_contact is not Provider.find_contact else None)
            if rid and (l := self.link(kind, obj.id)):
                l.fingerprint = fp
                self.db.commit()
        elif l.fingerprint and l.fingerprint != fp and kind in self.p.kinds:  # zelf ingevulde nummers (zonder vingerafdruk) nooit overschrijven
            try:
                self.p.contact(kind, dto, rid)
                l.fingerprint = fp
                self.db.commit()
                self.count["bijgewerkt"] += 1
                self.write(kind, obj.name, "ok", "Gegevens bijgewerkt")
            except ProviderError as e:
                self.count["fouten"] += 1
                self.write(kind, obj.name, "fout", e)
        self.contacts[kind, obj.id] = rid
        return rid

    def invoice(self, kind: str, inv, contact_kind: str, contact_obj, dto: dict, file: str | None, filename: str) -> str | None:
        ref = dto["nummer"] if kind == "verkoop" else f"{dto['eigen_nummer']} ({dto['nummer']})"
        l = self.link(kind, inv.id)
        if l and l.status == "ok":
            rid, contact = l.remote_id, None
        else:
            contact = self.contact(contact_kind, contact_obj)
            if not contact:
                return None
            dto["relatie"], dto["contact"] = contact, contact_dto(contact_obj)
            data = Path(file).read_bytes() if file and Path(file).exists() else None
            dto["pdf"], dto["pdf_naam"] = data, filename
            self.p.remote_total = None
            rid = self.push(kind, inv.id, ref, lambda: getattr(self.p, "sale" if kind == "verkoop" else "purchase")(dto),
                            (lambda: self.p.find_invoice(kind, dto["nummer"], contact)) if self.p.can_find else None)
        if not rid:
            return None
        if self.p.remote_total is not None and abs(diff := round(float(self.p.remote_total) - dto["incl"], 2)) >= 0.01:
            self.write(kind, ref, "info", f"{self.p.name} rekent {diff:+.2f} euro anders door btw-afronding per regel")
            self.p.remote_total = None
        dl = self.link("document", self._doc_id(kind, inv.id))
        if "document" in self.p.kinds and file and Path(file).exists() and not (dl and dl.status == "ok") and not (kind == "verkoop" and self.p.key == "visma"):
            contact = contact or self.contact(contact_kind, contact_obj)
            self.push("document", self._doc_id(kind, inv.id), filename, lambda: self.p.document(kind, {
                "id": inv.id, "factuur": rid, "relatie": contact, "nummer": dto["nummer"], "naam": filename, "inhoud": Path(file).read_bytes(),
                "mime": mimetypes.guess_type(file)[0] or "application/pdf"}))
        return rid

    @staticmethod
    def _doc_id(kind, i): return i * 2 + (1 if kind == "inkoop" else 0)  # één nummerreeks voor beide soorten

    def payments(self, kind: str, inv, contact_kind, contact_obj, rid: str, number: str):
        if "betaling" not in self.p.kinds:
            return
        rows = self.db.query(Payment).filter_by(invoice_id=inv.id) if kind == "verkoop" else self.db.query(SupplierPayment).filter_by(purchase_id=inv.id)
        lk = "betaling" if kind == "verkoop" else "inkoopbetaling"
        for pay in rows:
            if pay.source == "verrekening" or ((x := self.link(lk, pay.id)) and x.status == "ok"):
                continue  # verrekening van een creditfactuur is geen geldstroom
            contact = self.contact(contact_kind, contact_obj)
            self.push(lk, pay.id, f"{number}: {pay.amount:.2f}", lambda: self.p.payment(kind, {
                "id": pay.id, "datum": pay.date, "bedrag": pay.amount, "factuur": rid, "nummer": number, "relatie": contact}))

    def run(self, since: date) -> dict:
        db = self.db
        for inv in db.query(Invoice).filter(Invoice.status.notin_(finance.NOT_SENT), Invoice.invoice_date >= since).order_by(Invoice.invoice_date, Invoice.id).all():
            c = db.get(Customer, inv.customer_id)
            rid = self.invoice("verkoop", inv, "klant", c, sale_dto(inv), inv.pdf_path, f"{inv.number}.pdf")
            if rid:
                self.payments("verkoop", inv, "klant", c, rid, inv.number)
        for p in db.query(PurchaseInvoice).filter(PurchaseInvoice.invoice_date >= since).order_by(PurchaseInvoice.invoice_date, PurchaseInvoice.id).all():
            s = db.get(Supplier, p.supplier_id)
            rid = self.invoice("inkoop", p, "leverancier", s, purchase_dto(p), p.file_path, p.file_name or f"{p.number}.pdf")
            if rid:
                self.payments("inkoop", p, "leverancier", s, rid, p.invoice_number)
        return dict(self.count)


def sync(db: Session, actor: str) -> dict:
    ensure_live()
    c = config(db)
    if not c["vanaf"]:
        raise ProviderError("Kies eerst vanaf welke factuurdatum u wilt synchroniseren. Zo worden oude facturen niet dubbel geboekt.")
    p = make(db)
    if p.admins and not p.admin:
        raise ProviderError("Kies eerst een administratie")
    for key, label, _, required in p.needs:
        if required:
            p.need(key)
    if not _lock.acquire(blocking=False):
        raise ProviderError("Er loopt al een synchronisatie")
    try:
        started = datetime.now(timezone.utc)
        res = Sync(db, p).run(date.fromisoformat(str(c["vanaf"])))
        put_setting(db, KEY, {"laatste": {"tijd": started.isoformat(), "pakket": p.key, "resultaat": res}})
        log(db, actor, "boekhouding_gesynchroniseerd", details={"pakket": p.key, **res}, level="waarschuwing" if res.get("fouten") else "info")
        db.query(AccountingLog).filter(AccountingLog.ts < started - timedelta(days=400)).delete()
        db.commit()
        return res
    finally:
        p.http.close()
        _lock.release()


def auto_sync(db: Session) -> None:
    c = config(db)
    if not c["auto"] or not c["provider"] or settings.dry_run:
        return
    last = (c["laatste"] or {}).get("tijd")
    if last and datetime.now(timezone.utc) - datetime.fromisoformat(last) < timedelta(minutes=int(c["interval"]) - 2):
        return
    try:
        res = sync(db, "systeem")
    except ProviderError as e:
        db.add(AccountingLog(provider=c["provider"], kind="", ref="Automatische synchronisatie", status="fout", message=str(e)))
        put_setting(db, KEY, {"laatste": {"tijd": datetime.now(timezone.utc).isoformat(), "pakket": c["provider"], "resultaat": {"fouten": 1}}})
        res = {"fouten": 1}
    if res.get("fouten"):
        notify(db, "Boekhoudkoppeling", f"{res['fouten']} onderdeel(en) niet gesynchroniseerd. Kijk bij Boekhoudkoppeling > Logboek.")


def status(db: Session) -> dict:
    c = config(db)
    if not c["provider"]:
        return {"per_soort": {}, "open": {}, "controleren": []}
    P, cfg = PROVIDERS[c["provider"]], provider_cfg(db, c["provider"])
    links = db.query(AccountingLink).filter_by(provider=P.key, administration=str(cfg.get("administratie") or "")).all()
    done = Counter(l.kind for l in links if l.status == "ok")
    have = {(l.kind, l.local_id) for l in links if l.status == "ok"}
    since = date.fromisoformat(str(c["vanaf"])) if c["vanaf"] else None
    open_ = {}
    if since:
        open_["verkoop"] = sum(("verkoop", i) not in have for (i,) in db.query(Invoice.id).filter(Invoice.status.notin_(finance.NOT_SENT), Invoice.invoice_date >= since))
        open_["inkoop"] = sum(("inkoop", i) not in have for (i,) in db.query(PurchaseInvoice.id).filter(PurchaseInvoice.invoice_date >= since))
    names = {"verkoop": (Invoice, "number"), "inkoop": (PurchaseInvoice, "number"), "klant": (Customer, "name"), "leverancier": (Supplier, "name"),
             "betaling": (Payment, "reference"), "inkoopbetaling": (SupplierPayment, "reference")}

    def ref(l):
        m = names.get(l.kind)
        obj = db.get(m[0], l.local_id) if m else None
        return getattr(obj, m[1]) if obj else f"nummer {l.local_id}"
    # Alleen wat het programma niet zelf kan nazoeken, hoeft de gebruiker te beoordelen
    check = [{"id": l.id, "soort": l.kind, "ref": ref(l), "sinds": l.synced_at} for l in links
             if l.status == "bezig" and not (P.can_find and l.kind in ("verkoop", "inkoop"))]
    return {"per_soort": dict(done), "open": open_, "controleren": check}


def resolve(db: Session, link_id: int, present: bool, actor: str) -> None:
    """De gebruiker heeft in het pakket gekeken: staat het er, of mag het opnieuw?"""
    l = db.get(AccountingLink, link_id)
    if not l or l.status != "bezig":
        raise ProviderError("Dit onderdeel hoeft niet meer gecontroleerd te worden")
    if present and l.kind in ("klant", "leverancier"):
        raise ProviderError("Vul bij Relaties het nummer uit het boekhoudpakket in")
    if present:
        l.status, l.remote_id = "ok", "handmatig bevestigd"
    else:
        db.delete(l)
    db.commit()
    log(db, actor, "boekhoudkoppeling_gecontroleerd", details={"soort": l.kind, "staat_erin": present})


def set_relation(db: Session, kind: str, local_id: int, remote_id: str, actor: str) -> None:
    c = config(db)
    if kind not in ("klant", "leverancier") or not c["provider"] or not db.get(Customer if kind == "klant" else Supplier, local_id):
        raise ProviderError("Kies een pakket en een bestaande relatie")
    admin = str(provider_cfg(db, c["provider"]).get("administratie") or "")
    l = db.query(AccountingLink).filter_by(provider=c["provider"], administration=admin, kind=kind, local_id=local_id).first()
    if not remote_id.strip():
        if l:
            db.delete(l)
    else:
        l = l or AccountingLink(provider=c["provider"], administration=admin, kind=kind, local_id=local_id)
        l.remote_id, l.status, l.fingerprint = remote_id.strip()[:200], "ok", ""
        db.add(l)
    db.commit()
    log(db, actor, "relatie_gekoppeld", kind, local_id)
