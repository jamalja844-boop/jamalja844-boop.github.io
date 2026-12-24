"""Beheer van NFC-tags (toevoegen, programmeren, testen, wijzigen, vervangen, uitschakelen) en de bestanden waarmee Android en
iPhone een gescande tag rechtstreeks in de app openen (App Links en Universal Links)."""
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import SETTINGS_DEFAULTS, settings
from ..core.audit import get_setting, log
from ..core.db import get_db, now
from ..core.models import User
from ..core.security import require
from ..models import LocationCode
from ..services import loc_by_code, loc_or_404, tag_by_code

APP_ID = "nl.cleanschoonmaakbedrijf.tijdregistratie"
SERIAL = r"^([0-9a-f]{8,40})?$"
router = APIRouter(prefix="/api/nfc-tags", tags=["nfc"])
wellknown = APIRouter(include_in_schema=False)


def _link(db: Session) -> tuple[str, list[str]]:
    cfg = get_setting(db, "app_koppeling", SETTINGS_DEFAULTS["app_koppeling"])
    team = str(cfg["apple_team_id"] or "").strip().upper()
    prints = re.findall(r"(?:[0-9A-F]{2}:){31}[0-9A-F]{2}", str(cfg["android_sha256"] or "").upper())
    return team if re.fullmatch(r"[A-Z0-9]{10}", team) else "", prints


def view(c: LocationCode) -> dict:
    return {**c.to_dict(exclude=("code",)), "locatie": c.location.name, "klant": c.location.customer.name,
            "eind": c.code[-6:], "eigen_adres": not c.code.startswith("nfc-")}


def tag_or_404(db: Session, tid: int) -> LocationCode:
    c = db.get(LocationCode, tid)
    if not c or c.kind != "nfc":
        raise HTTPException(404, "NFC-tag niet gevonden")
    return c


@router.get("")
def tags(user: User = Depends(require("klanten:lezen")), db: Session = Depends(get_db)):
    team, prints = _link(db)
    return {"tags": [view(c) for c in db.query(LocationCode).filter_by(kind="nfc").order_by(LocationCode.active.desc(), LocationCode.id.desc())],
            "public_url": settings.public_url, "https": settings.public_url.startswith("https://"), "ios": bool(team), "android": bool(prints)}


class TagIn(BaseModel):
    label: str = Field("", max_length=100)
    location_id: int


class NewTag(TagIn):
    code: str | None = Field(None, pattern=r"^[A-Za-z0-9_-]{8,100}$")
    serial: str = Field("", pattern=SERIAL)


@router.post("")
def create(body: NewTag, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Zonder code krijgt de tag een nieuw geheim token; met code wordt een bestaande sticker gekoppeld."""
    loc = loc_or_404(db, body.location_id)
    old = tag_by_code(db, body.code) if body.code else None
    if old or (body.code and loc_by_code(db, body.code)):
        raise HTTPException(409, "Deze sticker is al gekoppeld")
    c = LocationCode(location_id=loc.id, kind="nfc", label=body.label.strip(), serial=body.serial,
                     code=body.code or secrets.token_urlsafe(24))
    db.add(c)
    db.commit()
    log(db, user.email, "nfc_tag_toegevoegd", "location_code", c.id, after={"locatie": loc.name, "naam": c.label})
    return view(c)


@router.put("/{tid}")
def update(tid: int, body: TagIn, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c, loc = tag_or_404(db, tid), loc_or_404(db, body.location_id)
    before = {"locatie": c.location.name, "naam": c.label}
    c.label, c.location = body.label.strip(), loc
    db.commit()
    log(db, user.email, "nfc_tag_gewijzigd", "location_code", c.id, before=before, after={"locatie": loc.name, "naam": c.label})
    return view(c)


@router.post("/{tid}/program")
def program(tid: int, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Het adres dat op de tag moet komen. Het geheime token wordt alleen hier afgegeven, en dat staat in het logboek."""
    c = tag_or_404(db, tid)
    if not c.active:
        raise HTTPException(409, "Deze NFC-tag is uitgeschakeld")
    if c.code.startswith("nfc-"):  # had nog geen eigen adres; tot het schrijven lukt blijft het chipnummer werken
        c.serial, c.code = c.code[4:], secrets.token_urlsafe(24)
        c.programmed_at = None
        db.commit()
    log(db, user.email, "nfc_tag_adres_opgevraagd", "location_code", c.id)
    return {"url": f"{settings.public_url.rstrip('/')}/nfc/{c.code}", "android_app": APP_ID}


class Serial(BaseModel):
    serial: str = Field("", pattern=SERIAL)


@router.post("/{tid}/programmed")
def programmed(tid: int, body: Serial, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Na geslaagd schrijven. Stond er een andere tag op dezelfde sticker, dan is die overschreven en gaat hij uit."""
    c = tag_or_404(db, tid)
    c.programmed_at, c.tested_at, c.serial = now(), None, body.serial
    old = (db.query(LocationCode).filter(LocationCode.serial == body.serial, LocationCode.id != c.id, LocationCode.active.is_(True)).all()
           + db.query(LocationCode).filter_by(code=f"nfc-{body.serial}", active=True).all()) if body.serial else []
    for o in old:
        o.active, o.replaced_by = False, c.id
    db.commit()
    log(db, user.email, "nfc_tag_geprogrammeerd", "location_code", c.id, after={"overschreven": sorted({o.id for o in old})})
    return view(c)


@router.post("/{tid}/replace")
def replace(tid: int, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Kapotte of verdwenen sticker: de oude werkt direct niet meer, de nieuwe krijgt een nieuw token voor dezelfde locatie."""
    c = tag_or_404(db, tid)
    if not c.active:
        raise HTTPException(409, "Deze NFC-tag is al uitgeschakeld")
    n = LocationCode(location_id=c.location_id, kind="nfc", label=c.label, code=secrets.token_urlsafe(24))
    db.add(n)
    db.flush()
    c.active, c.replaced_by = False, n.id
    db.commit()
    log(db, user.email, "nfc_tag_vervangen", "location_code", c.id, after={"nieuw": n.id}, level="waarschuwing")
    return view(n)


class Active(BaseModel):
    active: bool


@router.post("/{tid}/active")
def set_active(tid: int, body: Active, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    c = tag_or_404(db, tid)
    if body.active and c.replaced_by:
        raise HTTPException(409, "Deze NFC-tag is vervangen en kan niet opnieuw worden ingeschakeld")
    c.active = body.active
    db.commit()
    log(db, user.email, "nfc_tag_ingeschakeld" if c.active else "nfc_tag_uitgeschakeld", "location_code", c.id, level="waarschuwing")
    return view(c)


class Lookup(Serial):
    code: str = Field(max_length=100)
    test: bool = False


@router.post("/lookup")
def lookup(body: Lookup, user: User = Depends(require("klanten")), db: Session = Depends(get_db)):
    """Gescande sticker opzoeken, zonder iemand in of uit te klokken. Met test=true wordt een goede test vastgelegd."""
    c = tag_by_code(db, body.code)
    if not c or c.kind != "nfc":
        loc = loc_by_code(db, body.code)
        return {"tag": None, "locatie": f"{loc.customer.name} · {loc.name}" if loc else None, "ok": False}
    problem = ("Deze NFC-tag is uitgeschakeld." if not c.active else "De locatie van deze NFC-tag is niet actief." if not c.location.active
               else "Deze sticker is een kopie: het chipnummer klopt niet." if c.serial and body.serial and c.serial != body.serial else "")
    if body.test and not problem:
        c.tested_at = now()
        if body.code == c.code and not c.code.startswith("nfc-"):  # ook als een andere app hem heeft beschreven
            c.programmed_at = c.programmed_at or now()
            c.serial = c.serial or body.serial
        db.commit()
        log(db, user.email, "nfc_tag_getest", "location_code", c.id)
    return {"tag": view(c), "locatie": None, "ok": not problem, "probleem": problem}


@wellknown.get("/.well-known/apple-app-site-association")
def apple(db: Session = Depends(get_db)):
    team, _ = _link(db)
    if not team:
        raise HTTPException(404, "Apple Team ID niet ingesteld")
    return JSONResponse({"applinks": {"details": [{"appIDs": [f"{team}.{APP_ID}"], "components": [{"/": "/nfc/*"}, {"/": "/scan/*"}]}]}})


@wellknown.get("/.well-known/assetlinks.json")
def android(db: Session = Depends(get_db)):
    _, prints = _link(db)
    if not prints:
        raise HTTPException(404, "Android-vingerafdruk niet ingesteld")
    return JSONResponse([{"relation": ["delegate_permission/common.handle_all_urls"],
                          "target": {"namespace": "android_app", "package_name": APP_ID, "sha256_cert_fingerprints": prints}}])
