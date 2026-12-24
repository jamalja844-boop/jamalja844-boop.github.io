"""Banktransacties: import van bankafschriften (CAMT.053 en MT940), automatisch koppelen aan verkoop- en
inkoopfacturen en boeken op een categorie. Er worden nooit betalingen uitgevoerd."""
import hashlib
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from datetime import date

from sqlalchemy.orm import Session

from ..core import get_setting, log
from ..models import (AccountingLink, BankTransaction, Customer, Invoice, Payment, PurchaseInvoice, Supplier,
                      SupplierPayment)
from . import finance
from .documents import eur

GENERIC = {"schoonmaak", "schoonmaakbedrijf", "stichting", "vereniging", "holding", "nederland", "beheer", "groep"}
MAX_UNZIPPED = 50 * 1024 * 1024


class BankError(ValueError):
    pass


# ------------------------------------------------------------------ bestanden lezen
def _local(e) -> str:
    return e.tag.rsplit("}", 1)[-1]


def _find(e, *path: str):
    for name in path:
        e = next((c for c in e if _local(c) == name), None) if e is not None else None
    return e


def _text(e, *path: str) -> str:
    f = _find(e, *path)
    return (f.text or "").strip() if f is not None else ""


def parse_camt053(data: bytes) -> list[dict]:
    if b"<!DOCTYPE" in data[:2000].upper():
        raise BankError("Dit XML-bestand bevat een niet-toegestane documentdefinitie")
    root = ET.fromstring(data)
    out = []
    for stmt in (e for e in root.iter() if _local(e) in ("Stmt", "Rpt")):
        iban = _text(stmt, "Acct", "Id", "IBAN")
        for ntry in (e for e in stmt if _local(e) == "Ntry"):
            d = _text(ntry, "BookgDt", "Dt") or _text(ntry, "BookgDt", "DtTm") or _text(ntry, "ValDt", "Dt")
            details = [t for nd in ntry if _local(nd) == "NtryDtls" for t in nd if _local(t) == "TxDtls"]

            def amount(e):
                a = _text(e, "Amt") or _text(e, "AmtDtls", "TxAmt", "Amt")
                return round(float(a), 2) if a else None
            # Een verzamelboeking splitsen als elke deelpost een eigen bedrag heeft en het totaal klopt
            total = amount(ntry)
            parts = [amount(t) for t in details]
            split = len(details) > 1 and None not in parts and abs(sum(parts) - total) < 0.01
            for t, amt in (zip(details, parts) if split else [(details[0] if details else None, total)]):
                sign = _text(t, "CdtDbtInd") if split else ""
                sign = sign or _text(ntry, "CdtDbtInd")
                credit = sign == "CRDT"
                party = "Dbtr" if credit else "Cdtr"
                name = acct = ref = ""
                desc = []
                if t is not None:
                    name = _text(t, "RltdPties", party, "Nm") or _text(t, "RltdPties", party, "Pty", "Nm")
                    acct = _text(t, "RltdPties", party + "Acct", "Id", "IBAN")
                    ref = _text(t, "Refs", "AcctSvcrRef")
                    desc = [e.text.strip() for e in t.iter() if _local(e) in ("Ustrd", "EndToEndId", "Ref")
                            and e.text and e.text.strip() not in ("", "NOTPROVIDED")]
                out.append({"iban": iban, "date": date.fromisoformat(d[:10]), "amount": amt if credit else -amt,
                            "counterparty": name, "counterparty_iban": acct,
                            "description": " ".join(desc) or _text(ntry, "AddtlNtryInf"),
                            "ref": ref or _text(ntry, "AcctSvcrRef") or _text(ntry, "NtryRef")})
    return out


MT940_61 = re.compile(r"(\d{6})(\d{4})?(R?[CD])[A-Z]?(\d+,\d{0,2})N?(.*)", re.S)


def _mt940_86(text: str) -> tuple[str, str, str]:
    """(naam, IBAN, omschrijving) uit veld :86: in de indelingen van Nederlandse banken."""
    flat = text.replace("\n", "")
    if re.search(r"/(?:NAME|IBAN|REMI|TRTP|CNTP)/", flat):
        def tag(name):
            m = re.search(rf"/{name}/(.*?)(?=/[A-Z]{{3,4}}/|$)", flat)
            return m.group(1).strip(" /") if m else ""
        cntp = (re.search(r"/CNTP/([^/]*)/([^/]*)/([^/]*)/", flat) or [None, "", "", ""])
        remi = tag("REMI")
        remi = re.sub(r"^USTD//|^STRD/", "", remi)
        eref = tag("EREF")
        return (tag("NAME") or cntp[3]).strip(), (tag("IBAN") or cntp[1]).strip(), " ".join(x for x in (remi, eref) if x and x != "NOTPROVIDED")
    m = re.search(r"IBAN:\s*([A-Z]{2}\d{2}[A-Z0-9 ]{8,30}?)(?=\s{2,}|\s*BIC|\s*NAAM|$)", flat)
    n = re.search(r"NAAM:\s*(.*?)(?=\s{2,}|OMSCHRIJVING:|MACHTIGING:|KENMERK:|$)", flat)
    o = re.search(r"OMSCHRIJVING:\s*(.*?)(?=IBAN:|KENMERK:|$)", flat)
    return (n.group(1).strip() if n else "", re.sub(r"\s", "", m.group(1)) if m else "", o.group(1).strip() if o else flat)


def parse_mt940(data: bytes) -> list[dict]:
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    out, iban, cur = [], "", None
    for m in re.finditer(r"^:(\d{2}[A-Z]?):(.*?)(?=^:\d{2}[A-Z]?:|^-\}?|\Z)", text, re.S | re.M):
        tag, val = m.group(1), m.group(2).strip()
        if tag == "25":
            iban = (re.search(r"[A-Z]{2}\d{2}[A-Z]{4}\d{10}", val.replace(" ", "")) or [val[:34]])[0]
        elif tag == "61":
            g = MT940_61.match(val)
            if not g:
                raise BankError(f"Onbekende transactieregel in MT940: {val[:40]}")
            y, mo, dd = int(g[1][:2]) + 2000, int(g[1][2:4]), int(g[1][4:6])
            if g[2]:  # boekdatum; rond de jaarwisseling hoort die bij het andere jaar
                bm, bd = int(g[2][:2]), int(g[2][2:])
                y, mo, dd = y + (1 if mo == 12 and bm == 1 else -1 if mo == 1 and bm == 12 else 0), bm, bd
            amt = round(float(g[4].replace(",", ".")), 2)
            cur = {"iban": iban, "date": date(y, mo, dd), "amount": amt if g[3] in ("C", "RD") else -amt,
                   "counterparty": "", "counterparty_iban": "", "description": "", "ref": g[5].split("\n")[0].strip()}
            out.append(cur)
        elif tag == "86" and cur is not None:
            cur["counterparty"], cur["counterparty_iban"], cur["description"] = _mt940_86(val)
            cur = None
        elif tag.startswith("62"):
            cur = None
    return out


def parse(data: bytes) -> list[dict]:
    if data[:4] == b"PK\x03\x04":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                files = [i for i in z.infolist() if not i.is_dir()]
                if len(files) > 400 or sum(i.file_size for i in files) > MAX_UNZIPPED:
                    raise BankError("Het zipbestand is te groot")
                return [t for i in files for t in parse(z.read(i))]
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError):  # kapot of met wachtwoord
            raise BankError("Het zipbestand is beschadigd of beveiligd met een wachtwoord")
    head = data.lstrip(b"\xef\xbb\xbf \r\n\t")
    try:
        rows = parse_camt053(head) if head[:1] == b"<" else parse_mt940(data)
    except (ET.ParseError, ValueError) as e:
        raise BankError(str(e) if isinstance(e, BankError) else "Het bestand is beschadigd of heeft een onbekende indeling")
    if not rows and b":61:" not in data and b"Stmt" not in data and b":25:" not in data:
        raise BankError("Dit is geen bankafschrift in CAMT.053 of MT940. Kies in uw internetbankieren een van deze indelingen.")
    return rows


# ------------------------------------------------------------------ import en automatisch koppelen
def import_statement(db: Session, data: bytes, filename: str, actor: str) -> dict:
    rows = parse(data)
    seen: Counter = Counter()
    new, matched = [], 0
    for r in rows:
        base = "|".join(str(x) for x in (r["iban"], r["date"], f"{r['amount']:.2f}", r["ref"], r["counterparty_iban"],
                                         r["counterparty"], re.sub(r"\s+", " ", r["description"])))
        seen[base] += 1  # twee echt gelijke regels op één dag blijven twee regels
        key = hashlib.sha256(f"{base}|{seen[base]}".encode()).hexdigest()
        if db.query(BankTransaction.id).filter_by(dedupe_key=key).first():
            continue
        tx = BankTransaction(dedupe_key=key, iban=r["iban"][:34], date=r["date"], amount=r["amount"],
                             counterparty=r["counterparty"][:200], counterparty_iban=r["counterparty_iban"][:34],
                             description=r["description"][:2000], source=filename[:200])
        db.add(tx)
        new.append(tx)
    db.flush()
    finance.refresh_status(db)
    for tx in new:
        alloc = auto_match(db, tx)
        if alloc:
            allocate(db, tx, alloc, "automatisch", commit=False)
            matched += 1
    db.commit()
    log(db, actor, "bankafschrift_geimporteerd", details={"nieuw": len(new), "al_bekend": len(rows) - len(new), "gekoppeld": matched})
    return {"gelezen": len(rows), "nieuw": len(new), "al_bekend": len(rows) - len(new), "gekoppeld": matched}


def norm(s: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (s or "").upper())


def _words(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-zà-ÿ]{4,}", (s or "").lower()) if w not in GENERIC}


def _open_items(db: Session) -> list[dict]:
    """Alle openstaande posten met hun effect op de bank (+ ontvangen, - betalen)."""
    out = []
    custs = {c.id: c for c in db.query(Customer).all()}
    for i in db.query(Invoice).filter(Invoice.status.notin_(("betaald",) + finance.NOT_SENT)).all():
        o = round(i.amount_incl - i.paid_amount, 2)
        out.append({"soort": "verkoop", "id": i.id, "nummer": i.number, "naam": custs[i.customer_id].name, "open": o,
                    "effect": o, "key": norm(i.number), "iban": "", "datum": i.invoice_date})
    sups = {s.id: s for s in db.query(Supplier).all()}
    for p in db.query(PurchaseInvoice).filter(PurchaseInvoice.status != "betaald").all():
        o = round(p.amount_incl - p.paid_amount, 2)
        s = sups[p.supplier_id]
        out.append({"soort": "inkoop", "id": p.id, "nummer": p.invoice_number, "naam": s.name, "open": o, "effect": -o,
                    "key": p.invoice_key, "iban": norm(s.iban or ""), "datum": p.invoice_date})
    return out


def auto_match(db: Session, tx: BankTransaction) -> list[dict] | None:
    """Koppelt alleen bij zekerheid: factuurnummer in de omschrijving, of exact bedrag bij een herkende naam/IBAN."""
    text, who = norm(tx.description), _words(tx.counterparty)
    items = [i for i in _open_items(db) if i["effect"] * tx.amount > 0]

    def known(i):
        return bool(i["iban"] and i["iban"] == norm(tx.counterparty_iban)) or bool(who & _words(i["naam"]))
    # Eigen factuurnummers (F2026-0001) zijn uniek; een leveranciersnummer telt alleen bij de juiste leverancier
    named = [i for i in items if len(i["key"]) >= 4 and i["key"] in text and (i["soort"] == "verkoop" or known(i))]
    if named and abs(sum(i["effect"] for i in named) - tx.amount) < 0.01:
        return [{"soort": i["soort"], "id": i["id"], "bedrag": i["open"]} for i in named]
    if len(named) == 1 and abs(tx.amount) < abs(named[0]["effect"]):  # deelbetaling
        return [{"soort": named[0]["soort"], "id": named[0]["id"], "bedrag": round(abs(tx.amount), 2) * (1 if named[0]["open"] > 0 else -1)}]
    exact = [i for i in items if abs(i["effect"] - tx.amount) < 0.01]
    if not named and len(exact) == 1 and known(exact[0]):
        return [{"soort": exact[0]["soort"], "id": exact[0]["id"], "bedrag": exact[0]["open"]}]
    return None


def suggestions(db: Session, tx: BankTransaction) -> dict:
    text, who = norm(tx.description), _words(tx.counterparty)
    scored = []
    for i in _open_items(db):
        if i["effect"] * tx.amount <= 0:
            continue
        score = (4 if len(i["key"]) >= 4 and i["key"] in text else 0) + (3 if abs(i["effect"] - tx.amount) < 0.01 else 0) \
            + (2 if who & _words(i["naam"]) or (i["iban"] and i["iban"] == norm(tx.counterparty_iban)) else 0)
        scored.append((score, i))
    scored.sort(key=lambda x: (-x[0], x[1]["datum"]))
    last = None
    if tx.counterparty_iban or tx.counterparty:
        f = BankTransaction.counterparty_iban == tx.counterparty_iban if tx.counterparty_iban else BankTransaction.counterparty == tx.counterparty
        for prev in db.query(BankTransaction).filter(f, BankTransaction.status == "geboekt").order_by(BankTransaction.date.desc()).limit(5):
            last = next((a["code"] for a in prev.allocations or [] if a["soort"] == "categorie"), None)
            if last:
                break
    return {"posten": [{k: v for k, v in i.items() if k not in ("key", "iban")} | {"waarschijnlijk": s >= 3} for s, i in scored[:100]],
            "categorie": last}


def allocate(db: Session, tx: BankTransaction, items: list[dict], actor: str, commit: bool = True) -> BankTransaction:
    """Verdeelt een transactie over facturen en/of categorieën. Het totaal moet exact kloppen."""
    if tx.status != "nieuw":
        raise BankError("Deze transactie is al verwerkt. Maak de koppeling eerst los.")
    if not items:
        raise BankError("Kies minstens één factuur of categorie")
    codes = {c["code"] for c in get_setting(db, "boekhouding")["categorieen"]}
    if len(items) == 1 and items[0].get("soort") == "geen":
        tx.allocations, tx.status, tx.matched_by = [{"soort": "geen", "bedrag": tx.amount}], "geboekt", actor
        if commit:
            db.commit()
        return tx
    clean, effect, todo, used = [], 0.0, [], set()
    for a in items:
        amt = round(float(a.get("bedrag") or 0), 2)
        soort = a.get("soort")
        if not amt:
            raise BankError("Vul bij elke regel een bedrag in")
        if soort == "categorie":
            if a.get("code") not in codes:
                raise BankError("Onbekende categorie")
            clean.append({"soort": soort, "code": a["code"], "bedrag": amt})
            effect += amt
            continue
        model = {"verkoop": Invoice, "inkoop": PurchaseInvoice}.get(soort)
        obj = db.get(model, int(a.get("id") or 0)) if model else None
        if not obj or (soort == "verkoop" and obj.status in finance.NOT_SENT):
            raise BankError("Factuur niet gevonden of nog niet verstuurd")
        if (soort, obj.id) in used:
            raise BankError(f"Factuur {obj.number} staat er dubbel in")
        used.add((soort, obj.id))
        open_amt = round(obj.amount_incl - obj.paid_amount, 2)
        if amt * open_amt <= 0 or abs(amt) > abs(open_amt) + 0.005:
            raise BankError(f"Op {obj.number} staat {eur(open_amt)} open. Boek het verschil op een categorie.")
        clean.append({"soort": soort, "id": obj.id, "nummer": obj.number, "bedrag": amt})
        effect += amt if soort == "verkoop" else -amt
        todo.append((soort, obj, amt))
    if abs(effect - tx.amount) >= 0.005:
        raise BankError(f"De verdeling ({eur(effect)}) is niet gelijk aan het bedrag van de transactie ({eur(tx.amount)})")
    for soort, obj, amt in todo:
        ref = (tx.description or "")[:300]
        if soort == "verkoop":
            db.add(Payment(invoice_id=obj.id, amount=amt, date=tx.date, source="bankafschrift", reference=ref,
                           counterparty=tx.counterparty, matched=True, bank_tx_id=tx.id))
        else:
            db.add(SupplierPayment(purchase_id=obj.id, amount=amt, date=tx.date, source="bankafschrift", reference=ref, bank_tx_id=tx.id))
        obj.paid_amount = round(obj.paid_amount + amt, 2)
    tx.allocations, tx.matched_by = clean, actor
    tx.status = "gekoppeld" if todo else "geboekt"
    db.flush()
    finance.refresh_status(db)
    from .bookkeeping import refresh_purchases
    refresh_purchases(db)
    if commit:
        db.commit()
    return tx


def release(db: Session, tx: BankTransaction, actor: str) -> BankTransaction:
    """Maakt een koppeling ongedaan; de transactie zelf blijft staan."""
    if tx.status == "nieuw":
        return tx
    for model, parent, fk, kind in ((Payment, Invoice, "invoice_id", "betaling"),
                                    (SupplierPayment, PurchaseInvoice, "purchase_id", "inkoopbetaling")):
        for p in db.query(model).filter_by(bank_tx_id=tx.id).all():
            if db.query(AccountingLink).filter_by(kind=kind, local_id=p.id).first():
                raise BankError("Deze betaling staat al in uw boekhoudpakket. Corrigeer de koppeling eerst daar.")
            obj = db.get(parent, getattr(p, fk))
            obj.paid_amount = round(obj.paid_amount - p.amount, 2)
            if obj.status == "betaald":
                obj.status = "open"
            db.delete(p)
    tx.status, tx.allocations, tx.matched_by = "nieuw", None, None
    db.flush()
    finance.refresh_status(db)
    from .bookkeeping import refresh_purchases
    refresh_purchases(db)
    db.commit()
    log(db, actor, "bankkoppeling_losgemaakt", "bank_transaction", tx.id)
    return tx
