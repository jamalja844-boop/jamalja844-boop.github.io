#!/usr/bin/env python3
"""Fictieve testdata voor Sellbird — Clean Schoonmaakbedrijf B.V.

Alle bedrijven, personen, adressen en domeinen zijn VERZONNEN. Domeinen eindigen
op .example (gereserveerd, RFC 2606), zodat er nooit per ongeluk een echt bedrijf
wordt gemaild. Het script is deterministisch (vaste seed).

Gebruik:
    python3 demo_data.py                 # schrijft ../dashboard/demo-data.js en demo-data.json
"""
from __future__ import annotations

import json
import random
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

SEED = 2081
NOW = datetime(2026, 12, 14, 9, 0, tzinfo=timezone.utc)

SEGMENTS = {
    "Kantoren": ("Office manager", ["Adviesbureau", "Accountantskantoor", "ICT-bureau", "Advocatenkantoor"]),
    "Vastgoedbeheerders": ("Vastgoedbeheerder", ["Vastgoedbeheer", "Property Management"]),
    "VvE-beheerders": ("VvE-beheerder", ["VvE Beheer", "VvE Diensten"]),
    "Tandartspraktijken": ("Praktijkmanager", ["Tandartspraktijk", "Mondzorg"]),
    "Huisartsenpraktijken": ("Praktijkmanager", ["Huisartsenpraktijk", "Gezondheidscentrum"]),
    "Scholen": ("Facilitair coördinator", ["Basisschool", "College"]),
    "Kinderopvang": ("Locatiemanager", ["Kinderopvang", "Kindcentrum"]),
    "Hotels": ("Hotelmanager", ["Hotel", "Boutique Hotel"]),
    "Horecabedrijven": ("Bedrijfsleider", ["Grand Café", "Brasserie"]),
    "Bedrijfsverzamelgebouwen": ("Facilitair manager", ["Bedrijvencentrum", "Business Center"]),
    "Logistieke bedrijven": ("Operationeel manager", ["Logistiek", "Distributie"]),
}
NAMES = ["De Linde", "Het Baken", "Zonnehoek", "De Brug", "Kromme Rijn", "Vollenhove", "Eemhof",
         "Maasoever", "Hofstede", "Parkzicht", "De Wetering", "Lindelaan", "Stationsplein",
         "Waterkant", "De Horst", "Molenzicht", "Beukenrode", "Slotlaan", "Nieuwe Haven", "De Kroon"]
CITIES = {"Zeist": "030", "Utrecht": "030", "Amersfoort": "033", "Amsterdam": "020",
          "Rotterdam": "010", "Den Haag": "070", "Eindhoven": "040"}
STREETS = ["Hoofdstraat", "Stationsweg", "Kerkplein", "Industrieweg", "Parkweg", "Dorpsstraat", "Handelsweg"]
FIRST = ["Sanne", "Mark", "Fatima", "Joost", "Esther", "Daan", "Yasmina", "Pieter", "Linda", "Rachid",
         "Annelies", "Bram", "Noor", "Kees", "Ilse", "Tim", "Meryem", "Ruud", "Femke", "Sven"]
LAST = ["de Vries", "Jansen", "El Amrani", "Bakker", "Visser", "Smit", "Mulder", "de Boer", "Bos",
        "Kramer", "Hendriks", "van Dijk", "Yilmaz", "Peters", "van Leeuwen", "Dekker"]

STAGES = [  # (stage, label, weight)
    ("nieuw", "Nieuw gevonden", 7),
    ("concept", "Concept klaar", 6),
    ("verstuurd", "Verstuurd", 5),
    ("geantwoord", "Geantwoord", 3),
    ("offerte_aangevraagd", "Offerte aangevraagd", 2),
    ("offerte_verstuurd", "Offerte verstuurd", 2),
    ("gewonnen", "Gewonnen", 1),
    ("verloren", "Verloren", 1),
    ("afgemeld", "Afgemeld", 1),
]


def slug(text: str) -> str:
    text = text.lower().replace("&", "en")
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def norm_domain(url: str) -> str:
    url = (url or "").strip().lower()
    url = re.sub(r"^https?://", "", url)
    url = re.sub(r"^www\.", "", url)
    return url.split("/")[0]


def norm_name(name: str) -> str:
    name = name.lower()
    name = re.sub(r"\b(b\.?v\.?|v\.?o\.?f\.?|holding)\b", "", name)
    return re.sub(r"[^a-z0-9]+", "", name)


def norm_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    return digits[-9:]


def analyse(rng: random.Random, segment: str) -> dict:
    """Een fictieve websiteanalyse zoals Sellbird die uit openbare pagina's haalt."""
    a = {
        "website_bereikbaar": True,
        "contactformulier": rng.random() < 0.8,
        "vacature_facilitair": rng.random() < 0.25,
        "noemt_hygiene": segment in ("Tandartspraktijken", "Huisartsenpraktijken", "Kinderopvang", "Scholen")
        or rng.random() < 0.2,
        "nieuwe_locatie_of_verbouwing": rng.random() < 0.2,
        "aantal_vestigingen": rng.choice([1, 1, 1, 2, 3]),
        "geschatte_m2": rng.choice([150, 250, 400, 600, 900, 1500, 3000]),
        "openingstijden_avond": rng.random() < 0.3,
        "site_laatst_bijgewerkt": rng.choice(["2026", "2025", "2024", "2022"]),
    }
    return a


def score(a: dict, city: str, segment: str) -> tuple[int, list[str]]:
    s, why = 40, []
    if a["geschatte_m2"] >= 400:
        s += 15; why.append(f"Groot pand (± {a['geschatte_m2']} m²)")
    if a["vacature_facilitair"]:
        s += 15; why.append("Vacature facilitair / huismeester op de site")
    if a["noemt_hygiene"]:
        s += 10; why.append("Hygiëne is kernthema voor deze sector")
    if a["nieuwe_locatie_of_verbouwing"]:
        s += 12; why.append("Nieuwe locatie of verbouwing genoemd")
    if a["aantal_vestigingen"] > 1:
        s += 8; why.append(f"{a['aantal_vestigingen']} vestigingen: één schoonmaakpartner")
    if city in ("Zeist", "Utrecht", "Amersfoort"):
        s += 8; why.append("Dicht bij Zeist: snelle inzet")
    if not a["contactformulier"]:
        s -= 5
    return max(5, min(100, s)), why


def concept_email(c: dict) -> dict:
    p, a = c["contact"], c["analyse"]
    observatie = (
        f"Ik zag op uw website dat u een {('nieuwe locatie' if a['nieuwe_locatie_of_verbouwing'] else 'pand')} "
        f"in {c['plaats']} heeft"
    )
    if a["vacature_facilitair"]:
        observatie = f"Ik zag dat {c['naam']} een facilitaire vacature heeft openstaan"
    gevolg = {
        "Tandartspraktijken": "In een praktijk telt hygiëne in elke behandelkamer en wachtruimte, ook buiten spreekuur.",
        "Huisartsenpraktijken": "In een huisartsenpraktijk telt hygiëne in wachtkamer en spreekkamers elke dag.",
        "Scholen": "Schone lokalen en sanitair na schooltijd maken echt verschil voor leerlingen en team.",
        "Kinderopvang": "Bij jonge kinderen is een vast, hygiënisch schoonmaakrooster extra belangrijk.",
        "VvE-beheerders": "Schone trappenhuizen en entrees scheelt bewoners ergernis en u klachten.",
        "Vastgoedbeheerders": "Een vast schoonmaakrooster met aantoonbare uren scheelt u controlewerk.",
        "Hotels": "Gastklare kamers en een frisse lobby bepalen de eerste indruk.",
        "Horecabedrijven": "Een schone zaak na sluitingstijd scheelt uw team uren.",
        "Logistieke bedrijven": "Kantine, sanitair en kantoordeel blijven zo netjes naast de operatie.",
    }.get(c["segment"], "Een vaste schoonmaker die uw pand kent, scheelt u elke week regelwerk.")
    aanhef = f"Beste {p['voornaam']}," if p["voornaam"] else "Goedemiddag,"
    body = (
        f"{aanhef}\n\n{observatie}. {gevolg}\n\n"
        f"Wij zijn Clean Schoonmaakbedrijf uit Zeist en werken met vaste schoonmakers die in- en uitklokken "
        f"met een QR-code, zodat u ziet wat er geleverd is.\n\n"
        f"Mag ik een gratis locatiebezoek inplannen? U ontvangt binnen 48 uur een schoonmaakplan en offerte op maat.\n\n"
        f"Met vriendelijke groet,\nClean Schoonmaakbedrijf B.V.\n030-2378037 · www.cleanschoonmaakbedrijf.nl\n\n"
        f"Liever geen e-mail meer van ons? Laat het even weten, dan mailen wij u niet opnieuw."
    )
    return {"onderwerp": f"schoonmaak {c['naam']}".lower(), "tekst": body,
            "woorden": len(body.split())}


REPLIES = {
    "geantwoord": "Goedemorgen, interessant. Wat kost zoiets ongeveer per maand voor ons pand?",
    "offerte_aangevraagd": "Kunt u volgende week dinsdag langskomen voor een locatiebezoek? Graag een offerte.",
    "offerte_verstuurd": "Dank voor het bezoek. We wachten de offerte af en bespreken hem intern.",
    "gewonnen": "Akkoord met de offerte, wanneer kunt u starten?",
    "verloren": "Dank u, we blijven bij onze huidige partij.",
    "afgemeld": "Graag afmelden, geen interesse.",
}


def build(rng: random.Random) -> list[dict]:
    rows = []
    stage_pool = [s for s, _, w in STAGES for _ in range(w)]
    i = 0
    for segment, (titel, prefixes) in SEGMENTS.items():
        for _ in range(rng.choice([2, 3, 3])):
            i += 1
            city = rng.choice(list(CITIES))
            naam = f"{rng.choice(prefixes)} {rng.choice(NAMES)}"
            dom = f"{slug(naam)}-{slug(city)}.example"
            voornaam, achternaam = rng.choice(FIRST), rng.choice(LAST)
            a = analyse(rng, segment)
            sc, why = score(a, city, segment)
            stage = rng.choice(stage_pool)
            gevonden = NOW - timedelta(days=rng.randint(1, 40), hours=rng.randint(0, 20))
            email_status = rng.choice(["geverifieerd", "geverifieerd", "geverifieerd", "riskant", "gok"])
            c = {
                "id": f"demo-{i:03d}",
                "naam": naam + rng.choice(["", " B.V.", ""]),
                "segment": segment,
                "plaats": city,
                "adres": f"{rng.choice(STREETS)} {rng.randint(1, 240)}, {city}",
                "telefoon": f"{CITIES[city]}-{rng.randint(100, 999)} {rng.randint(1000, 9999)}",
                "website": f"https://www.{dom}",
                "domein": dom,
                "bron": rng.choice(["OpenStreetMap", "OpenStreetMap", "Websiteformulier", "Eigen lijst (CSV)"]),
                "analyse": a,
                "score": sc,
                "score_redenen": why,
                "contact": {
                    "voornaam": voornaam, "achternaam": achternaam, "functie": titel,
                    "email": f"{slug(voornaam)}.{slug(achternaam)}@{dom}",
                    "email_status": email_status,
                },
                "fase": stage,
                "gevonden_op": gevonden.isoformat(),
                "waarde_per_maand": rng.choice([0, 0, 450, 650, 900, 1250, 1800, 2400])
                if stage in ("offerte_aangevraagd", "offerte_verstuurd", "gewonnen", "verloren") else 0,
            }
            c["concept"] = concept_email(c)
            if stage in REPLIES:
                c["reactie"] = {
                    "tekst": REPLIES[stage],
                    "ontvangen_op": (gevonden + timedelta(days=rng.randint(2, 9))).isoformat(),
                }
            if stage in ("verstuurd", "geantwoord", "offerte_aangevraagd", "offerte_verstuurd",
                         "gewonnen", "verloren", "afgemeld"):
                c["verstuurd_op"] = (gevonden + timedelta(days=1)).isoformat()
            rows.append(c)
    return rows


def with_duplicates(rng: random.Random, rows: list[dict]) -> list[dict]:
    """Ruwe zoekresultaten bevatten dubbelingen (Zeist/Utrecht overlappen, www vs. geen www)."""
    raw = [dict(r) for r in rows]
    for r in rng.sample(rows, 7):
        d = json.loads(json.dumps(r))
        d["id"] = r["id"] + "-dup"
        variant = rng.choice(["www", "bv", "telefoon"])
        if variant == "www":
            d["website"] = d["website"].replace("https://www.", "http://") + "/contact"
        elif variant == "bv":
            d["naam"] = r["naam"].replace(" B.V.", "") + " B.V."
        else:
            d["website"] = ""
            d["domein"] = ""
        d["bron"] = "OpenStreetMap (overlap zoekgebied)"
        raw.append(d)
    rng.shuffle(raw)
    return raw


def dedupe(raw: list[dict]) -> tuple[list[dict], list[dict]]:
    """Ontdubbelen op domein, dan genormaliseerde naam+plaats, dan telefoonnummer."""
    seen: dict[str, dict] = {}
    unique, removed = [], []
    for r in sorted(raw, key=lambda x: x["id"]):
        keys = [k for k in (
            "d:" + norm_domain(r.get("website") or r.get("domein")) if (r.get("website") or r.get("domein")) else "",
            "n:" + norm_name(r["naam"]) + "|" + r["plaats"].lower(),
            "t:" + norm_phone(r.get("telefoon", "")) if r.get("telefoon") else "",
        ) if k]
        hit = next((seen[k] for k in keys if k in seen), None)
        if hit:
            removed.append({"id": r["id"], "naam": r["naam"], "dubbel_van": hit["id"],
                            "reden": next(k for k in keys if k in seen).split(":")[0]})
            continue
        for k in keys:
            seen[k] = r
        unique.append(r)
    return unique, removed


def main() -> None:
    rng = random.Random(SEED)
    rows = build(rng)
    raw = with_duplicates(rng, rows)
    unique, removed = dedupe(raw)
    reden = {"d": "zelfde domein", "n": "zelfde naam en plaats", "t": "zelfde telefoonnummer"}
    for r in removed:
        r["reden"] = reden[r["reden"]]
    out = {
        "fictief": True,
        "gegenereerd_op": NOW.isoformat(),
        "bedrijf": {
            "naam": "Clean Schoonmaakbedrijf B.V.",
            "adres": "Laan van Vollenhove 2081, 3706 GS Zeist",
            "telefoon": "030-2378037", "website": "https://www.cleanschoonmaakbedrijf.nl",
        },
        "ruw_aantal": len(raw),
        "dubbelingen": removed,
        "leads": unique,
    }
    here = Path(__file__).resolve().parent.parent / "dashboard"
    here.mkdir(parents=True, exist_ok=True)
    text = json.dumps(out, ensure_ascii=False, indent=1)
    (here / "demo-data.json").write_text(text, encoding="utf-8")
    (here / "demo-data.js").write_text("window.CLEAN_DEMO = " + text + ";\n", encoding="utf-8")
    print(f"{len(raw)} ruwe resultaten → {len(unique)} unieke leads ({len(removed)} dubbelingen verwijderd)")


if __name__ == "__main__":
    main()
