"""Tekstherkenning met Tesseract (lokaal, open source; geen externe dienst).

Alles hier is een VOORSTEL: de gebruiker controleert en bevestigt altijd zelf de waarde voordat iets wordt opgeslagen.
Is Tesseract niet geïnstalleerd of is de foto onleesbaar, dan wordt dat eerlijk gemeld en vult de gebruiker zelf in.

- read_odometer: onderscheidt totale km-stand, dagteller (trip), snelheid en actieradius op basis van de omringende
  tekst (ODO/TRIP/km/h/RANGE/bereik), decimalen en de laatst bekende km-stand van het voertuig.
- read_registration: haalt voertuiggegevens van een kentekencard (A, B, D.1, D.3, E). Persoonsgegevens (C-velden)
  en een eventuele tenaamstellingscode worden nooit teruggegeven of opgeslagen.
- read_receipt: totaalbedrag, btw, liters/kWh, prijs per liter, datum en leverancier van een tank-/laadbon.
"""
import io
import os
import re
import shutil
from datetime import date
from statistics import mean

from .config import settings

LANG = "nld+eng"


def tesseract_cmd() -> str | None:
    for c in (settings.tesseract_cmd, shutil.which("tesseract"), r"C:\Program Files\Tesseract-OCR\tesseract.exe",
              r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"):
        if c and os.path.exists(c):
            return c
    return None


def status() -> dict:
    cmd = tesseract_cmd()
    if not cmd:
        return {"beschikbaar": False, "detail": "Tesseract OCR is niet geïnstalleerd; km-standen en bonnen worden handmatig ingevuld."}
    try:
        import pytesseract
        pytesseract.pytesseract.tesseract_cmd = cmd
        langs = pytesseract.get_languages()
        return {"beschikbaar": True, "versie": str(pytesseract.get_tesseract_version()), "talen": langs,
                "detail": "" if "nld" in langs else "Nederlands taalpakket (nld) ontbreekt; Engels wordt gebruikt."}
    except Exception as e:  # pragma: no cover - afhankelijk van installatie
        return {"beschikbaar": False, "detail": f"Tesseract niet bruikbaar: {e}"}


class OcrUnavailable(Exception):
    pass


def _tess():
    cmd = tesseract_cmd()
    if not cmd:
        raise OcrUnavailable("Tesseract OCR is niet geïnstalleerd.")
    import pytesseract
    pytesseract.pytesseract.tesseract_cmd = cmd
    return pytesseract


def _lang(pt) -> str:
    try:
        langs = pt.get_languages()
    except Exception:
        return "eng"
    return "+".join(l for l in ("nld", "eng") if l in langs) or "eng"


def _images(data: bytes):
    """Varianten van de foto: grijs + contrast, vergroot, en omgekeerd (lichte cijfers op donker display)."""
    from PIL import Image, ImageOps
    img = Image.open(io.BytesIO(data))
    img = ImageOps.exif_transpose(img).convert("L")
    if img.width < 1400:
        f = 1400 / img.width
        img = img.resize((int(img.width * f), int(img.height * f)), Image.LANCZOS)
    elif img.width > 2600:
        f = 2600 / img.width
        img = img.resize((int(img.width * f), int(img.height * f)), Image.LANCZOS)
    base = ImageOps.autocontrast(img, cutoff=1)
    inv = ImageOps.invert(base)
    dark = mean(base.resize((32, 32)).getdata()) < 110  # donker display -> eerst omgekeerd proberen
    return [inv, base] if dark else [base, inv]


def _lines(pt, img, psm: int, lang: str) -> list[list[tuple[str, float]]]:
    d = pt.image_to_data(img, lang=lang, config=f"--psm {psm}", output_type=pt.Output.DICT)
    rows: dict = {}
    for i, txt in enumerate(d["text"]):
        txt = (txt or "").strip()
        if not txt:
            continue
        key = (d["block_num"][i], d["par_num"][i], d["line_num"][i])
        rows.setdefault(key, []).append((txt, float(d["conf"][i])))
    return [rows[k] for k in sorted(rows)]


def _text(pt, img, psm: int, lang: str) -> str:
    return pt.image_to_string(img, lang=lang, config=f"--psm {psm}")


# ------------------------------------------------------------------ km-teller
NUM = re.compile(r"^\D{0,2}(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:([.,])(\d{1,2}))?\D{0,4}$")
SPEED = re.compile(r"km/?h|kmh|mph|km/u", re.I)
RANGE = re.compile(r"range|bereik|actieradius|rest|reach|autonomie|resterend|⛽", re.I)
TRIP = re.compile(r"\btrip\b|dagteller|\btrp\b|^[ab]$|\b(trip|t)\s*[ab]\b", re.I)
ODO = re.compile(r"\bodo\b|totaal|total|kilometerstand|\bkm[- ]?stand", re.I)


def _classify(tokens: list[tuple[str, float]]):
    line = " ".join(t for t, _ in tokens)
    out = []
    for i, (tok, conf) in enumerate(tokens):
        m = NUM.match(tok)
        if not m:
            continue
        whole, dec = m.group(1), m.group(3)
        nxt = tokens[i + 1][0] if i + 1 < len(tokens) else ""
        prev = tokens[i - 1][0] if i > 0 else ""
        ctx = f"{prev} {tok} {nxt}"
        digits = re.sub(r"\D", "", whole)
        if not digits:
            continue
        if SPEED.search(ctx) or SPEED.search(tok):
            kind, reason = "snelheid", "km/h"
        elif RANGE.search(line):
            kind, reason = "actieradius", "bereik/range"
        elif TRIP.search(line) or (dec is not None and len(dec) == 1):
            kind, reason = "dagteller", "TRIP of decimaal"
        elif ODO.search(line):
            kind, reason = "totaal", "ODO/totaal"
        else:
            kind, reason = "onbekend", ""
        value = float(f"{digits}.{dec}") if (dec is not None and kind in ("dagteller", "onbekend") and len(dec) == 1) else int(digits)
        out.append({"waarde": value, "soort": kind, "reden": reason, "zekerheid": round(max(conf, 0) / 100, 2), "regel": line[:80]})
    return out


def read_odometer(data: bytes, last_km: int | None = None, max_jump: int = 3000) -> dict:
    pt = _tess()
    lang = _lang(pt)
    cands = []
    for img in _images(data):
        for psm in (11, 6):
            for row in _lines(pt, img, psm, lang):
                cands.extend(_classify(row))
        if any(c["soort"] == "totaal" for c in cands):
            break
    # samenvoegen: zelfde waarde+soort -> hoogste zekerheid
    seen: dict = {}
    for c in cands:
        k = (c["waarde"], c["soort"])
        if k not in seen or c["zekerheid"] > seen[k]["zekerheid"]:
            seen[k] = c
    cands = sorted(seen.values(), key=lambda c: (-c["zekerheid"]))

    def plausible(v):
        return isinstance(v, int) and (last_km is None or last_km <= v <= last_km + max_jump)

    totals = [c for c in cands if c["soort"] == "totaal" and isinstance(c["waarde"], int)]
    unknown = [c for c in cands if c["soort"] == "onbekend" and isinstance(c["waarde"], int) and c["waarde"] >= 100]
    choice, how = None, ""
    pool = [c for c in totals if plausible(c["waarde"])] or [c for c in unknown if plausible(c["waarde"])]
    if pool:
        if last_km is not None:
            choice = min(pool, key=lambda c: (c["waarde"] - last_km, -c["zekerheid"]))
            how = "past bij de vorige km-stand"
        else:
            choice = max(pool, key=lambda c: (c["soort"] == "totaal", len(str(c["waarde"])), c["zekerheid"]))
            how = "langste getal zonder decimaal"
    elif totals:
        choice, how = totals[0], "ODO gevonden maar niet passend bij de vorige km-stand"
    warnings = []
    if not cands:
        warnings.append({"code": "onleesbaar", "niveau": "waarschuwing", "tekst": "Geen getallen herkend. Maak een scherpe foto recht van voren of vul de km-stand zelf in."})
    elif not choice:
        warnings.append({"code": "onzeker", "niveau": "waarschuwing", "tekst": "De totale km-stand is niet met zekerheid herkend. Vul deze zelf in."})
    conf = choice["zekerheid"] if choice else 0.0
    if choice and how.startswith("ODO gevonden"):
        conf = min(conf, 0.4)
    pick = lambda kind: next((c["waarde"] for c in cands if c["soort"] == kind), None)  # noqa: E731
    return {"km_totaal": choice["waarde"] if choice else None, "zekerheid": round(conf, 2), "toelichting": how,
            "dagteller": pick("dagteller"), "snelheid": pick("snelheid"), "actieradius": pick("actieradius"),
            "kandidaten": cands[:12], "waarschuwingen": warnings}


# ------------------------------------------------------------------ kentekenbewijs
PLATE = re.compile(r"\b([A-Z0-9]{1,3})[-\s]([A-Z0-9]{2,3})[-\s]([A-Z0-9]{1,3})\b")
VIN = re.compile(r"\b([A-HJ-NPR-Z0-9]{17})\b")
DATE = re.compile(r"\b(\d{2})[-./](\d{2})[-./](\d{4})\b")
FORBIDDEN = re.compile(r"tenaamstel|\bcode\b|\bC\.\d|naam|adres|woonplaats", re.I)


def normalize_plate(s: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (s or "").upper())


def _date(s: str):
    m = DATE.search(s)
    if not m:
        return None
    try:
        return date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
    except ValueError:
        return None


def _vin_fix(s: str) -> str:
    """Een VIN bevat nooit I, O of Q; OCR leest 1/0 vaak als I/O."""
    return s.replace(" ", "").replace("I", "1").replace("O", "0").replace("Q", "0")


def parse_registration_text(text: str) -> dict:
    """Alleen voertuigvelden. Regels met persoonsgegevens of codes worden overgeslagen."""
    out: dict = {}
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    for l in lines:
        if FORBIDDEN.search(l):
            continue  # C-velden (naam/adres) en tenaamstellingscode: nooit gebruiken
        up = l.upper()
        if "kenteken" not in out:
            m = PLATE.search(up)
            if m and len(normalize_plate(m.group(0))) == 6 and re.search(r"[A-Z]", m.group(0)) and re.search(r"\d", m.group(0)):
                out["kenteken"] = normalize_plate(m.group(0))
        m = re.match(r"^D\.?\s?1\b[.:\s-]*(.+)$", l, re.I)
        if m:
            out["merk"] = m.group(1).strip()[:80]
        m = re.match(r"^D\.?\s?3\b[.:\s-]*(.+)$", l, re.I)
        if m:
            out["handelsbenaming"] = m.group(1).strip()[:120]
        m = re.match(r"^B\b[.:\s-]*(.+)$", l, re.I)
        if m and _date(m.group(1)):
            out["datum_eerste_toelating"] = _date(m.group(1))
        if re.match(r"^E\b", l, re.I):
            m = VIN.search(_vin_fix(up[1:]))
            if m:
                out["vin"] = m.group(1)
    if "vin" not in out:
        for l in lines:
            if FORBIDDEN.search(l):
                continue
            m = VIN.search(_vin_fix(l.upper()))
            if m and re.search(r"[A-Z]", m.group(1)) and re.search(r"\d", m.group(1)):
                out["vin"] = m.group(1)
                break
    return out


def read_registration(data: bytes) -> dict:
    pt = _tess()
    lang = _lang(pt)
    found: dict = {}
    for img in _images(data)[:1]:
        for psm in (6, 4, 11):
            for k, v in parse_registration_text(_text(pt, img, psm, lang)).items():
                found.setdefault(k, v)
    warnings = []
    if not found:
        warnings.append({"code": "onleesbaar", "niveau": "waarschuwing", "tekst": "Geen gegevens herkend; vul ze zelf in of gebruik RDW-opzoeken."})
    return {"velden": found, "waarschuwingen": warnings,
            "privacy": "Naam, adres en tenaamstellingscode worden niet uitgelezen of opgeslagen; de foto wordt niet bewaard."}


# ------------------------------------------------------------------ bonnen
AMOUNT = r"(\d{1,4}[.,]\d{2})(?!\d)"


def _num(s):
    return float(s.replace(".", "").replace(",", ".")) if s.count(",") == 1 or s.count(".") > 1 else float(s.replace(",", "."))


def parse_receipt_text(text: str) -> dict:
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    out: dict = {}
    for l in lines[:4]:
        if re.search(r"[A-Za-z]{3,}", l) and not re.search(r"\d{2}[-./]\d{2}", l):
            out["leverancier"] = l[:120]
            break
    totals = []
    for l in lines:
        low = l.lower()
        if re.search(r"totaal|total|te betalen|bedrag|pin|amount", low) and not re.search(r"btw|vat|excl|subtot", low):
            totals += [_num(x) for x in re.findall(AMOUNT, l)]
        m = re.search(r"(?:btw|vat)[^\d]*(?:21\s*%)?[^\d]*" + AMOUNT, low)
        if m and "btw" not in out:
            out["btw"] = _num(m.group(1))
        m = re.search(r"(\d{1,3}[.,]\d{2,3})\s*(?:l|ltr|liter|litres?)\b", low)
        if m and "liters" not in out:
            out["liters"] = _num(m.group(1))
        m = re.search(r"(\d{1,3}[.,]\d{1,3})\s*kwh\b", low)
        if m and "kwh" not in out:
            out["kwh"] = _num(m.group(1))
        m = re.search(r"(\d[.,]\d{3})\s*(?:/|per)\s*(?:l|ltr|liter)", low)
        if m and "prijs_per_liter" not in out:
            out["prijs_per_liter"] = _num(m.group(1))
        d = _date(l)
        if d and "datum" not in out:
            out["datum"] = d
    if totals:
        out["totaal"] = max(totals)
    low = text.lower()
    out["categorie"] = ("laden" if "kwh" in low else "brandstof" if re.search(r"euro ?95|e10|diesel|benzine|lpg|liter|ltr", low)
                        else "parkeren" if "parkeer" in low else "wassen" if "wasstraat" in low or "car wash" in low else "overig")
    return out


def read_receipt(data: bytes) -> dict:
    pt = _tess()
    lang = _lang(pt)
    img = _images(data)[0]
    text = _text(pt, img, 6, lang)
    fields = parse_receipt_text(text)
    warnings = []
    if "totaal" not in fields:
        warnings.append({"code": "geen_totaal", "niveau": "waarschuwing", "tekst": "Totaalbedrag niet herkend; vul het zelf in."})
    if fields.get("liters") and fields.get("prijs_per_liter") and fields.get("totaal"):
        calc = round(fields["liters"] * fields["prijs_per_liter"], 2)
        if abs(calc - fields["totaal"]) > 0.05:
            warnings.append({"code": "controle", "niveau": "waarschuwing",
                             "tekst": f"Liters × prijs ({calc:.2f}) wijkt af van het totaal ({fields['totaal']:.2f}); controleer de bon."})
    return {"velden": fields, "waarschuwingen": warnings}
