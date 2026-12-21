"""Adres bij coördinaten en coördinaten bij adres via de PDOK Locatieserver (gratis dienst van de Nederlandse overheid,
geen account of sleutel). Instelbaar onder Instellingen > adressen; 'uit' = niets naar buiten sturen.
Alleen vertrek- en aankomstpunten worden opgevraagd, zonder naam of andere gegevens van de bestuurder."""
import logging
import re
from functools import lru_cache

import httpx
from sqlalchemy.orm import Session

from .services import cfg

log = logging.getLogger("clean.geocode")
FIELDS = "weergavenaam,straatnaam,huisnummer,huisletter,huisnummertoevoeging,postcode,woonplaatsnaam,centroide_ll"

# testhaak: tests vervangen dit door een functie (url, params) -> dict
FETCH = None


def _fetch(url: str, params: dict) -> dict:
    if FETCH:
        return FETCH(url, params)
    with httpx.Client(timeout=5, headers={"User-Agent": "CLEAN-RITTENREGISTRATIE-PRO"}) as c:
        r = c.get(url, params=params)
        r.raise_for_status()
        return r.json()


def _doc_to_address(doc: dict) -> dict:
    nr = "".join(str(doc.get(k) or "") for k in ("huisnummer", "huisletter"))
    if doc.get("huisnummertoevoeging"):
        nr += f"-{doc['huisnummertoevoeging']}"
    pc = str(doc.get("postcode") or "")
    if re.fullmatch(r"\d{4}[A-Z]{2}", pc):
        pc = f"{pc[:4]} {pc[4:]}"
    out = {"street": doc.get("straatnaam") or "", "house_number": nr, "postcode": pc, "city": doc.get("woonplaatsnaam") or ""}
    street = " ".join(x for x in (out["street"], nr) if x)
    out["address"] = ", ".join(x for x in (street, " ".join(x for x in (pc, out["city"]) if x)) if x) or doc.get("weergavenaam", "")
    m = re.match(r"POINT\(([-\d.]+) ([-\d.]+)\)", str(doc.get("centroide_ll") or ""))
    if m:
        out["lon"], out["lat"] = float(m.group(1)), float(m.group(2))
    return out


@lru_cache(maxsize=2048)
def _reverse(url: str, lat: float, lon: float) -> dict | None:
    data = _fetch(f"{url}/reverse", {"lat": lat, "lon": lon, "rows": 1, "type": "adres", "fl": FIELDS})
    docs = (data.get("response") or {}).get("docs") or []
    return _doc_to_address(docs[0]) if docs else None


def enabled(db: Session) -> bool:
    return cfg(db, "adressen").get("opzoeken") == "pdok"


def reverse(db: Session, lat: float, lon: float) -> dict | None:
    """Adres bij een punt (ca. 1 m afgerond voor de cache) of None als opzoeken uit staat of niet lukt."""
    if not enabled(db):
        return None
    try:
        return _reverse(cfg(db, "adressen").get("pdok_url", "").rstrip("/"), round(lat, 5), round(lon, 5))
    except Exception as e:  # netwerk, time-out, onverwacht antwoord: geen adres, rit gaat gewoon door
        log.info("Adres opzoeken mislukt: %s", e.__class__.__name__)
        return None


def forward(db: Session, text: str) -> dict | None:
    """Coördinaten bij een adres (bij import van locaties zonder coördinaten)."""
    if not enabled(db) or not text.strip():
        return None
    try:
        data = _fetch(f"{cfg(db, 'adressen').get('pdok_url', '').rstrip('/')}/free",
                      {"q": text, "fq": "type:adres", "rows": 1, "fl": FIELDS})
    except Exception as e:
        log.info("Coördinaten opzoeken mislukt: %s", e.__class__.__name__)
        return None
    docs = (data.get("response") or {}).get("docs") or []
    res = _doc_to_address(docs[0]) if docs else None
    return res if res and "lat" in res else None
