"""Optionele koppeling met CLEAN TIJDREGISTRATIE PRO via de /api/v1-koppelings-API (API-sleutel met recht 'inklokken').
Werkstroom: rit naar klant -> inklokken -> uitklokken -> nieuwe rit. Reistijd (rit) en werktijd (Tijd) blijven gescheiden."""
import httpx
from fastapi import HTTPException
from sqlalchemy.orm import Session

from .core.crypto import decrypt_str
from .services import cfg


def _conn(db: Session):
    c = cfg(db, "koppelingen")
    url, key = (c.get("tijd_url") or "").rstrip("/"), c.get("tijd_key")
    if not url or not key:
        return None
    try:
        key = decrypt_str(key)
    except Exception:
        pass
    return url, key


def enabled(db: Session) -> bool:
    return _conn(db) is not None


def call(db: Session, method: str, path: str, json: dict | None = None, client: httpx.Client | None = None):
    conn = _conn(db)
    if not conn:
        raise HTTPException(409, "Koppeling met Tijdregistratie is niet ingesteld (Beheer > Instellingen > koppelingen)")
    url, key = conn
    own = client is None
    client = client or httpx.Client(timeout=10)
    try:
        r = client.request(method, f"{url}/api/v1{path}", json=json, headers={"X-API-Key": key})
    except httpx.HTTPError as e:
        raise HTTPException(502, f"Tijdregistratie niet bereikbaar ({e.__class__.__name__})")
    finally:
        if own:
            client.close()
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail")
        except ValueError:
            detail = r.text[:200]
        raise HTTPException(r.status_code if r.status_code < 500 else 502, f"Tijdregistratie: {detail}")
    return r.json()


# testhaak: tests vervangen dit door een client die rechtstreeks de Tijd-app aanroept
CLIENT_FACTORY = None


def request(db: Session, method: str, path: str, json: dict | None = None):
    return call(db, method, path, json, CLIENT_FACTORY() if CLIENT_FACTORY else None)
