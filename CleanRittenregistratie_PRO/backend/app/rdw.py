"""RDW Open Data (gratis, geen API-sleutel): voertuiggegevens op kenteken.

Datasets: 'Gekentekende voertuigen' (m9d7-ebf2) en 'Gekentekende voertuigen brandstof' (8ys7-d773) op
opendata.rdw.nl. Bevat geen persoonsgegevens van de eigenaar. De gebruiker controleert de gegevens vóór opslaan.
"""
from datetime import date

import httpx

BASE = "https://opendata.rdw.nl/resource"
VOERTUIG = "m9d7-ebf2"
BRANDSTOF = "8ys7-d773"


class RdwError(Exception):
    pass


def _d(v):
    if not v:
        return None
    v = str(v)[:10].replace("-", "")
    try:
        return date(int(v[:4]), int(v[4:6]), int(v[6:8])).isoformat()
    except ValueError:
        return None


def _i(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def lookup(plate: str, client: httpx.Client | None = None) -> dict:
    plate = "".join(ch for ch in plate.upper() if ch.isalnum())
    if len(plate) != 6:
        raise RdwError("Een Nederlands kenteken heeft 6 tekens (zonder streepjes).")
    own = client is None
    client = client or httpx.Client(timeout=10, headers={"User-Agent": "CleanRittenregistratiePRO/1.0"})
    try:
        r = client.get(f"{BASE}/{VOERTUIG}.json", params={"kenteken": plate})
        r.raise_for_status()
        rows = r.json()
        if not rows:
            raise RdwError("Kenteken niet gevonden bij de RDW.")
        v = rows[0]
        fuel_rows = []
        try:
            f = client.get(f"{BASE}/{BRANDSTOF}.json", params={"kenteken": plate})
            f.raise_for_status()
            fuel_rows = f.json()
        except httpx.HTTPError:
            pass
    except httpx.HTTPError as e:
        raise RdwError(f"RDW niet bereikbaar: {e.__class__.__name__}") from e
    finally:
        if own:
            client.close()
    fuels = [x.get("brandstof_omschrijving", "") for x in fuel_rows if x.get("brandstof_omschrijving")]
    co2 = next((_i(x.get("co2_uitstoot_gecombineerd")) for x in fuel_rows if x.get("co2_uitstoot_gecombineerd")), None)
    return {
        "kenteken": plate,
        "merk": (v.get("merk") or "").title(),
        "model": (v.get("handelsbenaming") or "").title(),
        "voertuigsoort": v.get("voertuigsoort", ""),
        "brandstof": " / ".join(fuels),
        "kleur": (v.get("eerste_kleur") or "").title(),
        "datum_eerste_toelating": _d(v.get("datum_eerste_toelating")),
        "apk_vervaldatum": _d(v.get("vervaldatum_apk")),
        "catalogusprijs": _i(v.get("catalogusprijs")),
        "co2": co2,
        "zitplaatsen": _i(v.get("aantal_zitplaatsen")),
        "massa_ledig": _i(v.get("massa_ledig_voertuig")),
        "wam_verzekerd": v.get("wam_verzekerd", ""),
        "bron": "RDW Open Data",
    }
