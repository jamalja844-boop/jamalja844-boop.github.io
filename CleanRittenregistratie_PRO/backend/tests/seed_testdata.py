"""Vult een LEGE ontwikkel-/testinstallatie met FICTIEVE gegevens via de API (verzonnen namen, kentekens en adressen;
er worden geen echte locaties vastgelegd). Nooit gebruiken op productie.

    python -m tests.seed_testdata http://127.0.0.1:8130 eigenaar@test.local <wachtwoord>

Weigert als er al voertuigen zijn."""
import io
import random
import sys

import httpx
from PIL import Image, ImageDraw, ImageFont


def km_photo(km: int) -> bytes:
    """Gegenereerd dashboardbeeld (geen echte foto) om de OCR-keten te testen."""
    im = Image.new("RGB", (900, 400), (10, 10, 20))
    d = ImageDraw.Draw(im)
    try:
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 50)
    except OSError:
        font = ImageFont.load_default()
    d.text((40, 60), "TRIP A 0.0 km", font=font, fill=(240, 240, 255))
    d.text((40, 160), f"ODO {km} km", font=font, fill=(240, 240, 255))
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


def main(base: str, email: str, password: str):
    c = httpx.Client(base_url=base, timeout=60)
    tok = c.post("/api/auth/login", json={"email": email, "password": password}).json()["token"]
    H = {"Authorization": f"Bearer {tok}"}

    def P(path, h=None, **kw):
        r = c.post(path, headers=h or H, **kw)
        r.raise_for_status()
        return r.json()

    if c.get("/api/vehicles", headers=H).json():
        raise SystemExit("Er zijn al voertuigen; testgegevens niet toegevoegd.")
    ds = [P("/api/drivers", json={"name": n, "personnel_number": pn, "reimburse_own_car": own, "license_expiry": le})
          for n, pn, own, le in [("Testchauffeur Anna", "T1001", False, "2031-05-01"), ("Testchauffeur Bram", "T1002", True, "2027-01-10"),
                                 ("Testchauffeur Chris", "T1003", False, "2029-09-09")]]
    P("/api/admin/users", json={"email": "chauffeur@test.local", "name": ds[0]["name"], "role": "chauffeur", "password": "Chauffeur-Dev-1", "person_id": ds[0]["id"]})
    vs = [P("/api/vehicles", json=v) for v in [
        {"plate": "TX-001-Z", "brand": "Testmerk", "model": "Bestelbus L2", "vehicle_type": "Bedrijfsauto", "fuel": "Diesel", "start_km": 84210,
         "ownership": "lease", "lessor": "Fictieve Lease B.V.", "lease_end": "2027-01-05", "apk_expiry": "2027-06-30", "driver_id": ds[0]["id"],
         "available_from": "2024-01-01", "no_private_use": True},
        {"plate": "TX-002-Z", "brand": "Proefmerk", "model": "Stadsauto", "vehicle_type": "Personenauto", "fuel": "Elektriciteit", "start_km": 23050,
         "ownership": "prive", "driver_id": ds[1]["id"], "available_from": "2024-01-01", "apk_expiry": "2026-12-28"},
        {"plate": "TX-003-Z", "brand": "Testmerk", "model": "Kleine bestel", "vehicle_type": "Bedrijfsauto", "fuel": "Benzine", "start_km": 151900,
         "ownership": "eigendom", "available_from": "2024-01-01", "service_due_km": 152500, "apk_expiry": "2027-03-01"}]]
    P("/api/favorites", json={"name": "Kantoor (test)", "address": "Laan van Vollenhove 2081, Zeist"})
    P("/api/favorites", json={"name": "Testklant Utrecht", "address": "Proefstraat 12, Utrecht"})
    random.seed(4)
    places = ["Proefstraat 12, Utrecht", "Testweg 5, Amersfoort", "Voorbeeldlaan 3, Houten", "Fictiefplein 8, Bilthoven",
              "Laan van Vollenhove 2081, Zeist"]
    km = {v["id"]: v["start_km"] for v in vs}
    for day in range(1, 19):
        d = f"2026-12-{day:02d}"
        for vi, v in enumerate(vs):
            if random.random() < 0.3:
                continue
            hour = 7 + vi
            for _ in range(random.randint(1, 3)):
                dist = random.randint(6, 45)
                kind = random.choice(["zakelijk", "zakelijk", "materiaal", "woon_werk"] + ([] if v["no_private_use"] else ["prive"]))
                s, e = km[v["id"]], km[v["id"]] + dist
                P("/api/trips", json={"vehicle_id": v["id"], "driver_id": v["driver_id"] or ds[2]["id"], "kind": kind,
                                      "start_at": f"{d}T{hour:02d}:00:00+01:00", "end_at": f"{d}T{hour:02d}:{min(59, 10 + dist):02d}:00+01:00",
                                      "start_km": s, "end_km": e, "start_address": random.choice(places), "end_address": random.choice(places),
                                      "purpose": "Schoonmaak testobject" if kind != "prive" else "", "reason": "fictieve testgegevens"})
                km[v["id"]] = e
                hour += 3
    for i, (cat, amt, lit) in enumerate([("brandstof", 82.40, 45.1), ("parkeren", 6.20, None), ("onderhoud", 312.00, None),
                                         ("brandstof", 71.90, 39.4), ("wassen", 14.50, None)]):
        P("/api/expenses", json={"vehicle_id": vs[i % 3]["id"], "expense_date": f"2026-12-{3 + i * 3:02d}", "category": cat, "amount": amt,
                                 "vat": round(amt * 21 / 121, 2), "liters": lit, "supplier": "Fictief tankstation"})
    dt = c.post("/api/auth/login", json={"email": "chauffeur@test.local", "password": "Chauffeur-Dev-1"}).json()["token"]
    DH = {"Authorization": f"Bearer {dt}"}
    P("/api/me/expenses", h=DH, json={"vehicle_id": vs[0]["id"], "expense_date": "2026-12-19", "category": "parkeren", "amount": 4.80,
                                       "payment": "zelf_betaald"})
    photo = P("/api/me/odometer-photo", h=DH, data={"vehicle_id": str(vs[0]["id"])},
              files={"photo": ("km.png", km_photo(km[vs[0]["id"]]), "image/png")})
    start_km = photo["km_totaal"] or km[vs[0]["id"]]
    r = P("/api/me/trips/start", h=DH, json={"vehicle_id": vs[0]["id"], "kind": "zakelijk", "km": start_km, "address": "Laan van Vollenhove 2081, Zeist",
                                             "purpose": "Testklant Utrecht", "photo_id": photo["file_id"]})
    print(f"Klaar: {len(vs)} voertuigen, {len(ds)} bestuurders, actieve rit {r['ritnummer']} (OCR las {photo['km_totaal']}).")
    print("Chauffeur-login: chauffeur@test.local / Chauffeur-Dev-1 (moet bij eerste aanmelding worden gewijzigd)")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
