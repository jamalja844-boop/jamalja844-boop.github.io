"""OCR op gegenereerde beelden (geen echte foto's). Controleert dat totale km-stand, dagteller, snelheid en actieradius
uit elkaar worden gehouden, dat persoonsgegevens/tenaamstellingscode niet worden teruggegeven, en bonnen."""
import pytest

from app import ocr
from conftest import dashboard_photo, make_image

pytestmark = pytest.mark.skipif(not ocr.tesseract_cmd(), reason="Tesseract niet geïnstalleerd")


def test_odometer_distinguishes_total_trip_speed_range():
    r = ocr.read_odometer(dashboard_photo(123456, "345.6", speed=120, rng=450), last_km=123300)
    assert r["km_totaal"] == 123456
    assert r["dagteller"] == 345.6 and r["snelheid"] == 120 and r["actieradius"] == 450
    assert r["zekerheid"] > 0.5


def test_odometer_without_label_uses_previous_km():
    r = ocr.read_odometer(make_image([("45 km/h", 70), ("087654", 60), ("12.3", 40)]), last_km=87600)
    assert r["km_totaal"] == 87654 and r["snelheid"] == 45 and r["dagteller"] == 12.3


def test_odometer_implausible_value_is_not_chosen_silently():
    r = ocr.read_odometer(dashboard_photo(500000, seed=3), last_km=20000, max_jump=3000)
    assert r["zekerheid"] <= 0.4 and "niet passend" in r["toelichting"]


def test_odometer_unreadable_photo():
    r = ocr.read_odometer(make_image([("", 10)]))
    assert r["km_totaal"] is None and r["waarschuwingen"][0]["code"] == "onleesbaar"


def test_registration_card_no_personal_data_or_code():
    img = make_image([("A. AB-123-C", 40), ("B. 15-03-2021", 40), ("C.1.1 Jansen", 40), ("C.1.3 Teststraat 1 Zeist", 34),
                      ("D.1 VOLKSWAGEN", 40), ("D.3 CADDY", 40), ("E. WVWZZZ1KZAW123456", 36),
                      ("Tenaamstellingscode 1234567890", 30)], dark=False, size=(1100, 800))
    r = ocr.read_registration(img)
    v = r["velden"]
    assert v["kenteken"] == "AB123C" and v["merk"] == "VOLKSWAGEN" and v["handelsbenaming"] == "CADDY"
    assert v["vin"] == "WVWZZZ1KZAW123456" and v["datum_eerste_toelating"] == "2021-03-15"
    flat = str(r)
    assert "1234567890" not in flat and "Jansen" not in flat and "Teststraat" not in flat


def test_receipt():
    img = make_image([("Tankstation De Test", 40), ("12-11-2026 14:32", 34), ("Euro95 E10", 34), ("38,52 L  1,899 /L", 34),
                      ("TOTAAL EUR 73,15", 40), ("BTW 21% 12,70", 34)], dark=False, size=(900, 600))
    v = ocr.read_receipt(img)["velden"]
    assert v["totaal"] == 73.15 and v["liters"] == 38.52 and v["btw"] == 12.7 and v["datum"] == "2026-11-12"
    assert v["categorie"] == "brandstof"


def test_parsers_without_tesseract():
    assert ocr.parse_registration_text("A. 12-ABC-3\nC.1.1 Piet\nTenaamstellingscode 9876543210")["kenteken"] == "12ABC3"
    assert "9876543210" not in str(ocr.parse_registration_text("tenaamstellingscode 9876543210"))
    assert ocr.parse_receipt_text("Laadpaal\n22,5 kWh\nTotaal 9,90")["categorie"] == "laden"
