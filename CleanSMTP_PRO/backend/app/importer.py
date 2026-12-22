"""Contactimport uit CSV of Excel (XLSX) met ontdubbeling.

- Het bestand wordt niet bewaard: alleen in het geheugen gelezen (eerst voorbeeld, daarna import met kolomkeuze).
- E-mailadressen worden genormaliseerd (spaties weg, kleine letters); dubbele adressen in het bestand en bestaande
  contacten worden samengevoegd in plaats van dubbel aangemaakt.
- Afgemelde contacten worden NOOIT door een import opnieuw aangemeld.
- Grondslag 'toestemming' of 'klant' vereist een uitdrukkelijke verklaring van de gebruiker en een bron.
"""
import csv
import io
import re

from openpyxl import load_workbook
from sqlalchemy.orm import Session

from .core.db import now
from .models import Contact, ListMember, Suppression

EMAIL_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$")
FIELDS = {"email": ["email", "e-mail", "emailadres", "e-mailadres", "mail"], "first_name": ["voornaam", "first name", "firstname", "naam"],
          "last_name": ["achternaam", "last name", "lastname", "surname"], "company": ["bedrijf", "company", "organisatie", "bedrijfsnaam"]}
MAX_ROWS = 50000


def valid_email(e: str) -> bool:
    return len(e) <= 254 and bool(EMAIL_RE.match(e))


def read_table(data: bytes, filename: str) -> tuple[list[str], list[list[str]]]:
    if filename.lower().endswith(".xlsx") or data[:2] == b"PK":
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        ws = wb.worksheets[0]
        rows = [["" if v is None else str(v).strip() for v in r] for r in ws.iter_rows(values_only=True)]
        wb.close()
    else:
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                text = data.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        try:
            dialect = csv.Sniffer().sniff(text[:5000], delimiters=";,\t|")
        except csv.Error:
            class dialect(csv.excel):  # noqa: N801
                delimiter = ";" if text[:2000].count(";") > text[:2000].count(",") else ","
        rows = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text), dialect)]
    rows = [r for r in rows if any(c for c in r)]
    if not rows:
        raise ValueError("Het bestand bevat geen gegevens")
    if len(rows) > MAX_ROWS + 1:
        raise ValueError(f"Maximaal {MAX_ROWS} regels per import")
    head = [h or f"kolom {i + 1}" for i, h in enumerate(rows[0])]
    return head, rows[1:]


def guess_mapping(head: list[str]) -> dict:
    low = [h.lower().strip() for h in head]
    out = {}
    for f, names in FIELDS.items():
        for i, h in enumerate(low):
            if h in names and i not in out.values():
                out[f] = i
                break
    if "email" not in out:
        for i, h in enumerate(low):
            if "mail" in h:
                out["email"] = i
                break
    return out


def preview(data: bytes, filename: str) -> dict:
    head, rows = read_table(data, filename)
    return {"kolommen": head, "voorbeeld": rows[:10], "regels": len(rows), "voorstel": guess_mapping(head)}


def run_import(db: Session, data: bytes, filename: str, mapping: dict, list_id: int | None, basis: str, source: str,
               confirmed: bool, overwrite: bool, actor: str, ip: str = "") -> dict:
    if basis not in ("toestemming", "klant", "geen"):
        raise ValueError("Ongeldige grondslag")
    if basis != "geen" and (not confirmed or not source.strip()):
        raise ValueError("Bij grondslag 'toestemming' of 'klant' moet u een bron opgeven en verklaren dat deze grondslag "
                         "aantoonbaar aanwezig is.")
    head, rows = read_table(data, filename)
    if "email" not in mapping:
        raise ValueError("Kies de kolom met het e-mailadres")
    idx = {k: int(v) for k, v in mapping.items() if v is not None and v != "" and k in FIELDS}
    existing = {c.email: c for c in db.query(Contact)}
    supp = {s.email for s in db.query(Suppression.email)}
    members = {cid for (cid,) in db.query(ListMember.contact_id).filter(ListMember.list_id == list_id)} if list_id else set()
    seen = set()
    stats = {"regels": len(rows), "nieuw": 0, "bijgewerkt": 0, "ongewijzigd": 0, "dubbel_in_bestand": 0, "ongeldig": 0,
             "afgemeld_blijft_afgemeld": 0, "onderdrukt": 0, "aan_lijst_toegevoegd": 0, "ongeldige_regels": []}
    for n, r in enumerate(rows, start=2):
        def get(f):
            i = idx.get(f)
            return (r[i] if i is not None and i < len(r) else "").strip()
        email = get("email").lower().replace(" ", "")
        if email.startswith("mailto:"):
            email = email[7:]
        if not valid_email(email):
            stats["ongeldig"] += 1
            if len(stats["ongeldige_regels"]) < 50:
                stats["ongeldige_regels"].append({"regel": n, "waarde": get("email")[:80]})
            continue
        if email in seen:
            stats["dubbel_in_bestand"] += 1
            continue
        seen.add(email)
        vals = {f: get(f)[:200] for f in ("first_name", "last_name", "company") if f in idx}
        c = existing.get(email)
        if c is None:
            c = Contact(email=email, **vals, basis=basis, status="actief")
            if basis != "geen":
                c.consent_source, c.consent_at, c.consent_ip = f"Import {filename}: {source}"[:200], now(), ip
                c.consent_text = f"Bij import verklaard door {actor}"
            db.add(c)
            db.flush()
            existing[email] = c
            stats["nieuw"] += 1
        else:
            changed = False
            for f, v in vals.items():
                if v and (overwrite or not getattr(c, f)) and getattr(c, f) != v:
                    setattr(c, f, v)
                    changed = True
            if c.status == "afgemeld":
                stats["afgemeld_blijft_afgemeld"] += 1
            elif basis != "geen" and c.basis == "geen":
                c.basis = basis
                c.consent_source, c.consent_at, c.consent_ip = f"Import {filename}: {source}"[:200], now(), ip
                c.consent_text = f"Bij import verklaard door {actor}"
                changed = True
            stats["bijgewerkt" if changed else "ongewijzigd"] += 1
        if email in supp:
            stats["onderdrukt"] += 1
        if list_id and c.id not in members:
            db.add(ListMember(list_id=list_id, contact_id=c.id))
            members.add(c.id)
            stats["aan_lijst_toegevoegd"] += 1
    db.commit()
    return stats
