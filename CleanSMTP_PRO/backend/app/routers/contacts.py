"""Contacten, lijsten, import (CSV/XLSX met ontdubbeling), toestemmingsregistratie en onderdrukkingslijst."""
import csv
import io
import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from .. import importer
from ..core.audit import diff, log
from ..core.db import get_db, now
from ..core.models import User
from ..core.security import client_ip, require
from ..models import Contact, ContactList, Event, ListMember, Message, Suppression
from ..sender import norm, suppress, unsubscribe

router = APIRouter(prefix="/api", tags=["contacten"])
BASES = ("toestemming", "klant", "geen")


class ContactIn(BaseModel):
    email: str
    first_name: str = ""
    last_name: str = ""
    company: str = ""
    basis: str = "geen"
    consent_source: str = ""
    consent_text: str = ""
    note: str = ""
    list_ids: list[int] = []


def _c(db, c: Contact) -> dict:
    d = c.to_dict(exclude=("token",))
    d["lijsten"] = [lid for (lid,) in db.query(ListMember.list_id).filter_by(contact_id=c.id)]
    d["onderdrukt"] = bool(db.query(Suppression).filter_by(email=c.email).first())
    return d


@router.get("/contacts")
def list_contacts(q: str = "", list_id: int | None = None, status: str = "", page: int = 1, per_page: int = 50,
                  user: User = Depends(require("contacten:lezen")), db: Session = Depends(get_db)):
    qr = db.query(Contact)
    if q:
        like = f"%{q.strip().lower()}%"
        qr = qr.filter(or_(func.lower(Contact.email).like(like), func.lower(Contact.first_name).like(like),
                           func.lower(Contact.last_name).like(like), func.lower(Contact.company).like(like)))
    if list_id:
        qr = qr.join(ListMember, ListMember.contact_id == Contact.id).filter(ListMember.list_id == list_id)
    if status:
        qr = qr.filter(Contact.status == status)
    total = qr.count()
    per_page = max(1, min(per_page, 200))
    rows = qr.order_by(Contact.email).offset((max(page, 1) - 1) * per_page).limit(per_page).all()
    return {"totaal": total, "pagina": page, "per_pagina": per_page, "contacten": [_c(db, c) for c in rows]}


def _apply(db, c: Contact, body: ContactIn, user: User, ip: str):
    if body.basis not in BASES:
        raise HTTPException(422, "Grondslag: toestemming, klant of geen")
    if body.basis != "geen" and body.basis != c.basis:
        if not body.consent_source.strip():
            raise HTTPException(422, "Vul de bron van de toestemming of klantrelatie in (bv. 'offerteformulier 12-03-2026')")
        c.consent_at, c.consent_ip = now(), ip
    c.first_name, c.last_name, c.company = body.first_name[:100], body.last_name[:100], body.company[:200]
    c.basis, c.consent_source, c.consent_text, c.note = body.basis, body.consent_source[:200], body.consent_text, body.note
    db.flush()
    db.query(ListMember).filter(ListMember.contact_id == c.id, ListMember.list_id.notin_(body.list_ids or [0])).delete(
        synchronize_session=False)
    have = {lid for (lid,) in db.query(ListMember.list_id).filter_by(contact_id=c.id)}
    for lid in body.list_ids:
        if lid not in have and db.get(ContactList, lid):
            db.add(ListMember(list_id=lid, contact_id=c.id))


@router.post("/contacts")
def create_contact(body: ContactIn, request: Request, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    email = norm(body.email)
    if not importer.valid_email(email):
        raise HTTPException(422, "Ongeldig e-mailadres")
    if db.query(Contact).filter_by(email=email).first():
        raise HTTPException(409, "Dit e-mailadres bestaat al (geen dubbele contacten)")
    c = Contact(email=email)
    db.add(c)
    db.flush()
    _apply(db, c, body, user, client_ip(request))
    db.commit()
    log(db, user.email, "contact_aangemaakt", "contact", c.id, after={"email": email, "grondslag": c.basis}, ip=client_ip(request))
    return _c(db, c)


@router.put("/contacts/{cid}")
def update_contact(cid: int, body: ContactIn, request: Request, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    c = db.get(Contact, cid) or _404()
    if norm(body.email) != c.email:
        raise HTTPException(422, "Het e-mailadres kan niet worden gewijzigd; maak een nieuw contact aan")
    before = c.to_dict(exclude=("token",))
    _apply(db, c, body, user, client_ip(request))
    db.commit()
    b, a = diff(before, c.to_dict(exclude=("token",)))
    log(db, user.email, "contact_gewijzigd", "contact", c.id, before=b, after=a, ip=client_ip(request))
    return _c(db, c)


@router.post("/contacts/{cid}/unsubscribe")
def unsubscribe_contact(cid: int, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    """Afmelding namens het contact registreren (bv. na een telefoontje of e-mail)."""
    c = db.get(Contact, cid) or _404()
    unsubscribe(db, c, f"Handmatig geregistreerd door {user.email}")
    log(db, user.email, "contact_afgemeld", "contact", c.id)
    return _c(db, c)


@router.get("/contacts/{cid}/export")
def export_contact(cid: int, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    """AVG-inzageverzoek: alle gegevens die over dit contact zijn opgeslagen."""
    c = db.get(Contact, cid) or _404()
    data = {"contact": c.to_dict(exclude=("token",)),
            "lijsten": [lst.name for lst in db.query(ContactList).join(ListMember).filter(ListMember.contact_id == c.id)],
            "berichten": [m.public() for m in db.query(Message).filter(Message.to_email == c.email).order_by(Message.id)],
            "gebeurtenissen": [e.to_dict() for e in db.query(Event).filter(Event.email == c.email).order_by(Event.id)],
            "onderdrukking": [s.to_dict() for s in db.query(Suppression).filter_by(email=c.email)]}
    log(db, user.email, "contact_inzage_export", "contact", c.id)
    return Response(json.dumps(data, ensure_ascii=False, indent=2, default=str), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="contact-{c.id}.json"'})


@router.delete("/contacts/{cid}")
def delete_contact(cid: int, request: Request, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    """AVG-verwijderverzoek: contact en berichtinhoud worden verwijderd. Een afmelding blijft op de onderdrukkingslijst
    staan (alleen het e-mailadres), zodat het adres nooit opnieuw per ongeluk wordt gemaild."""
    c = db.get(Contact, cid) or _404()
    email = c.email
    if c.status == "afgemeld" and not db.query(Suppression).filter_by(email=email).first():
        suppress(db, email, "afgemeld", "bewaard bij verwijderen contact")
    db.query(Message).filter(Message.to_email == email, Message.status.in_(["wachtrij", "uitgesteld"])).update(
        {"status": "geannuleerd", "last_error": "Contact verwijderd"}, synchronize_session=False)
    db.query(Message).filter(Message.to_email == email).update({"html": "", "text": "", "to_name": ""}, synchronize_session=False)
    db.delete(c)
    db.commit()
    log(db, user.email, "contact_verwijderd", "contact", cid, before={"email": email}, ip=client_ip(request), level="waarschuwing")
    return {"ok": True}


@router.get("/contacts-export.csv")
def export_csv(list_id: int | None = None, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    qr = db.query(Contact)
    if list_id:
        qr = qr.join(ListMember, ListMember.contact_id == Contact.id).filter(ListMember.list_id == list_id)
    out = io.StringIO()
    w = csv.writer(out, delimiter=";")
    w.writerow(["email", "voornaam", "achternaam", "bedrijf", "grondslag", "bron", "datum_grondslag", "status"])
    for c in qr.order_by(Contact.email):
        w.writerow([c.email, c.first_name, c.last_name, c.company, c.basis, c.consent_source,
                    c.consent_at.isoformat() if c.consent_at else "", c.status])
    log(db, user.email, "contacten_geexporteerd", "contact", None, after={"lijst": list_id})
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="contacten.csv"'})


# ------------------------------------------------------------------ import
@router.post("/contacts/import/preview")
async def import_preview(file: UploadFile = File(...), user: User = Depends(require("contacten"))):
    data = await file.read()
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(413, "Bestand groter dan 15 MB")
    try:
        return importer.preview(data, file.filename or "import.csv")
    except (ValueError, KeyError) as e:
        raise HTTPException(422, f"Bestand niet leesbaar: {e}")
    except Exception as e:  # noqa: BLE001  (bv. beschadigd xlsx-bestand)
        raise HTTPException(422, f"Bestand niet leesbaar als CSV of XLSX ({type(e).__name__})")


@router.post("/contacts/import")
async def import_commit(request: Request, file: UploadFile = File(...), mapping: str = Form(...), list_id: int | None = Form(None),
                        basis: str = Form("geen"), source: str = Form(""), confirmed: bool = Form(False),
                        overwrite: bool = Form(False), user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    data = await file.read()
    if list_id and not db.get(ContactList, list_id):
        raise HTTPException(404, "Lijst niet gevonden")
    try:
        res = importer.run_import(db, data, file.filename or "import.csv", json.loads(mapping), list_id, basis, source, confirmed,
                                  overwrite, user.email, client_ip(request))
    except ValueError as e:
        raise HTTPException(422, str(e))
    log(db, user.email, "contacten_geimporteerd", "contact", None,
        after={k: v for k, v in res.items() if k != "ongeldige_regels"} | {"bestand": file.filename, "grondslag": basis, "bron": source})
    return res


# ------------------------------------------------------------------ lijsten
class ListIn(BaseModel):
    name: str
    description: str = ""


@router.get("/lists")
def lists(user: User = Depends(require("contacten:lezen")), db: Session = Depends(get_db)):
    counts = dict(db.query(ListMember.list_id, func.count()).group_by(ListMember.list_id).all())
    active = dict(db.query(ListMember.list_id, func.count()).join(Contact, Contact.id == ListMember.contact_id)
                  .filter(Contact.status == "actief", Contact.basis.in_(["toestemming", "klant"])).group_by(ListMember.list_id).all())
    return [{**lst.to_dict(), "leden": counts.get(lst.id, 0), "bereikbaar": active.get(lst.id, 0)}
            for lst in db.query(ContactList).order_by(ContactList.name)]


@router.get("/lists/options")
def list_options(user: User = Depends(require("campagnes:lezen")), db: Session = Depends(get_db)):
    return lists(user, db)


@router.post("/lists")
def create_list(body: ListIn, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    if not body.name.strip():
        raise HTTPException(422, "Naam is verplicht")
    if db.query(ContactList).filter(func.lower(ContactList.name) == body.name.strip().lower()).first():
        raise HTTPException(409, "Er bestaat al een lijst met deze naam")
    lst = ContactList(name=body.name.strip()[:120], description=body.description)
    db.add(lst)
    db.commit()
    log(db, user.email, "lijst_aangemaakt", "lijst", lst.id, after={"name": lst.name})
    return lst.to_dict()


@router.put("/lists/{lid}")
def update_list(lid: int, body: ListIn, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    lst = db.get(ContactList, lid) or _404()
    lst.name, lst.description = body.name.strip()[:120], body.description
    db.commit()
    return lst.to_dict()


@router.delete("/lists/{lid}")
def delete_list(lid: int, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    """Verwijdert alleen de lijst; de contacten zelf blijven bestaan."""
    lst = db.get(ContactList, lid) or _404()
    log(db, user.email, "lijst_verwijderd", "lijst", lid, before={"name": lst.name}, level="waarschuwing")
    db.delete(lst)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ onderdrukkingslijst
class SuppressIn(BaseModel):
    email: str
    detail: str = ""


@router.get("/suppressions")
def suppressions(q: str = "", user: User = Depends(require("contacten:lezen")), db: Session = Depends(get_db)):
    qr = db.query(Suppression)
    if q:
        qr = qr.filter(Suppression.email.like(f"%{q.strip().lower()}%"))
    return [s.to_dict() for s in qr.order_by(Suppression.created_at.desc()).limit(500)]


@router.post("/suppressions")
def add_suppression(body: SuppressIn, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    email = norm(body.email)
    if not importer.valid_email(email):
        raise HTTPException(422, "Ongeldig e-mailadres")
    s = suppress(db, email, "handmatig", body.detail, user.email)
    db.commit()
    log(db, user.email, "onderdrukking_toegevoegd", "onderdrukking", s.id, after={"email": email})
    return s.to_dict()


@router.delete("/suppressions/{sid}")
def remove_suppression(sid: int, user: User = Depends(require("contacten")), db: Session = Depends(get_db)):
    s = db.get(Suppression, sid) or _404()
    if s.reason == "afgemeld":
        raise HTTPException(409, "Een afmelding kan niet door een medewerker worden opgeheven. Het contact kan zich zelf "
                                 "opnieuw aanmelden (met bevestiging per e-mail).")
    log(db, user.email, "onderdrukking_verwijderd", "onderdrukking", sid, before=s.to_dict(), level="waarschuwing")
    c = db.query(Contact).filter_by(email=s.email, status="bounce").first()
    if c and s.reason == "hard_bounce":
        c.status = "actief"
    db.delete(s)
    db.commit()
    return {"ok": True}


def _404():
    raise HTTPException(404, "Niet gevonden")
