"""AI Kwaliteitsmanager: checklists, fotoanalyse, klachten, hercontroles, terugkerende problemen, rapportages."""
import base64
from collections import Counter
from datetime import date, datetime, time, timedelta
from pathlib import Path

from PIL import Image, ImageFilter, ImageStat
from sqlalchemy.orm import Session

from .. import llm
from ..core import TZ, log, notify, today
from ..security import get_secret
from ..models import CalendarEvent, Checklist, Complaint, Location, QualityCheck

TEMPLATES = {
    "kantoor": [("Werkplekken", "Bureaus vrij van stof en vlekken", "dagelijks"),
                ("Werkplekken", "Prullenbakken geleegd", "dagelijks"),
                ("Sanitair", "Toiletten, wastafels en spiegels schoon", "dagelijks"),
                ("Sanitair", "Zeep, papier en handdoeken aangevuld", "dagelijks"),
                ("Pantry", "Aanrecht, koffieautomaat en koelkastfront schoon", "dagelijks"),
                ("Vloeren", "Harde vloeren gedweild, tapijt gezogen", "per bezoek"),
                ("Contactpunten", "Deurklinken, schakelaars, leuningen gedesinfecteerd", "dagelijks"),
                ("Glas", "Glazen deuren en binnenruiten vlekvrij", "wekelijks")],
    "school": [("Lokalen", "Tafels en stoelen schoon", "dagelijks"), ("Lokalen", "Whiteboards/borden gereinigd", "wekelijks"),
               ("Sanitair", "Toiletten en kranen schoon en gedesinfecteerd", "dagelijks"),
               ("Gangen", "Vloeren gedweild, entreematten uitgeklopt", "dagelijks"),
               ("Kantine", "Tafels en vloer schoon", "dagelijks"), ("Afval", "Afval gescheiden afgevoerd", "dagelijks")],
    "zorg": [("Behandelkamers", "Contactoppervlakken gedesinfecteerd", "per bezoek"),
             ("Wachtruimte", "Stoelen en tafels schoon", "dagelijks"),
             ("Sanitair", "Volgens hygiëneprotocol gereinigd", "dagelijks"),
             ("Vloeren", "Vochtig gereinigd met juiste middel", "dagelijks"),
             ("Afval", "Afval volgens protocol afgevoerd", "dagelijks")],
}
TEMPLATES["overig"] = TEMPLATES["kantoor"]


def make_checklist(db: Session, location_id: int) -> Checklist:
    loc = db.get(Location, location_id)
    tpl = TEMPLATES.get(loc.building_type, TEMPLATES["overig"])
    items = [{"ruimte": r, "taak": t, "frequentie": f} for r, t, f in tpl]
    for wp in loc.work_program or []:
        items.append({"ruimte": wp.get("ruimte", "Extra"), "taak": wp.get("taak", ""), "frequentie": wp.get("frequentie", "")})
    cl = Checklist(location_id=location_id, name=f"Checklist {loc.name}", items=items)
    db.add(cl)
    db.commit()
    return cl


def analyse_photo(db: Session, path: Path, context: str = "") -> dict:
    """Technische beeldcontrole + (optioneel) inhoudelijke analyse via een vision-taalmodel."""
    img = Image.open(path)
    img.thumbnail((1024, 1024))
    gray = img.convert("L")
    brightness = ImageStat.Stat(gray).mean[0]
    edges = ImageStat.Stat(gray.filter(ImageFilter.FIND_EDGES)).var[0]
    issues = []
    if brightness < 60:
        issues.append("Foto is te donker om goed te beoordelen")
    if brightness > 230:
        issues.append("Foto is overbelicht")
    if edges < 80:
        issues.append("Foto is waarschijnlijk onscherp")
    if min(img.size) < 400:
        issues.append("Resolutie is laag")
    result = {"bestand": path.name, "afmeting": list(img.size), "helderheid": round(brightness, 1),
              "scherpte_index": round(edges, 1), "technisch_bruikbaar": not issues, "technische_opmerkingen": issues,
              "inhoudelijke_analyse": None}
    ai = _vision(db, path, context)
    if ai:
        result["inhoudelijke_analyse"] = ai
    else:
        result["opmerking"] = ("Inhoudelijke beoordeling (vuil, vlekken, achtergebleven afval) vereist een vision-taalmodel "
                               "(OpenAI of Claude). Technische controle is wel uitgevoerd.")
    return result


def _vision(db: Session, path: Path, context: str) -> str | None:
    provider, model = llm.resolve_provider(db, "kwaliteit")
    if provider not in ("openai", "claude"):
        return None
    key = get_secret(db, "openai_api_key" if provider == "openai" else "anthropic_api_key")
    if not key:
        return None
    import httpx
    b64 = base64.b64encode(path.read_bytes()).decode()
    mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    prompt = ("Beoordeel deze controlefoto van een schoonmaaklocatie. Benoem zichtbare vervuiling, vlekken, afval of "
              f"aandachtspunten en geef een score 1-10. Context: {context[:300]}")
    try:
        if provider == "openai":
            r = httpx.post("https://api.openai.com/v1/chat/completions", timeout=60,
                           headers={"Authorization": f"Bearer {key}"},
                           json={"model": model, "messages": [{"role": "user", "content": [
                               {"type": "text", "text": prompt},
                               {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}}]}]})
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]
        r = httpx.post("https://api.anthropic.com/v1/messages", timeout=60,
                       headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                       json={"model": model, "max_tokens": 600, "messages": [{"role": "user", "content": [
                           {"type": "image", "source": {"type": "base64", "media_type": mime, "data": b64}},
                           {"type": "text", "text": prompt}]}]})
        r.raise_for_status()
        return "".join(b.get("text", "") for b in r.json()["content"])
    except Exception as e:
        log(db, "kwaliteit", "vision_fout", details={"fout": str(e)[:200]}, level="fout")
        return None


def plan_recheck(db: Session, complaint_id: int, days: int = 3) -> QualityCheck:
    c = db.get(Complaint, complaint_id)
    d = today() + timedelta(days=days)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    c.recheck_date = d
    c.status = "in_behandeling"
    qc = QualityCheck(location_id=c.location_id, date=d, status="gepland", inspector="Kwaliteitsmanager",
                      findings=f"Hercontrole n.a.v. klacht #{c.id}")
    db.add(qc)
    loc = db.get(Location, c.location_id) if c.location_id else None
    start = datetime.combine(d, time(9, 0), TZ)
    db.add(CalendarEvent(title=f"Hercontrole {loc.name if loc else 'klacht #' + str(c.id)}", start=start,
                         end=start + timedelta(hours=1), location=f"{loc.address}, {loc.city}" if loc else "",
                         type="hercontrole", created_by="kwaliteit"))
    db.commit()
    return qc


def recurring_problems(db: Session, days: int = 90, threshold: int = 2) -> list[dict]:
    since = datetime.now(TZ) - timedelta(days=days)
    rows = db.query(Complaint).filter(Complaint.created_at >= since).all()
    cnt = Counter((c.location_id, c.category) for c in rows if c.location_id)
    out = []
    for (loc_id, cat), n in cnt.items():
        if n >= threshold:
            loc = db.get(Location, loc_id)
            out.append({"location_id": loc_id, "location": loc.name, "categorie": cat, "aantal": n,
                        "advies": f"Structureel probleem '{cat}' bij {loc.name}: werkinstructie aanscherpen, "
                                  "extra controle inplannen en bespreken met vaste medewerker."})
    return sorted(out, key=lambda x: -x["aantal"])


def report(db: Session, start: date, end: date) -> dict:
    checks = db.query(QualityCheck).filter(QualityCheck.date >= start, QualityCheck.date <= end,
                                           QualityCheck.status == "uitgevoerd").all()
    comps = db.query(Complaint).filter(Complaint.created_at >= datetime.combine(start, time(0), TZ),
                                       Complaint.created_at <= datetime.combine(end, time(23, 59), TZ)).all()
    per_loc = {}
    for q in checks:
        per_loc.setdefault(q.location_id, []).append(q.score or 0)
    return {"periode": [start.isoformat(), end.isoformat()], "controles": len(checks),
            "gemiddelde_score": round(sum(q.score or 0 for q in checks) / len(checks), 1) if checks else None,
            "per_locatie": [{"location": db.get(Location, k).name, "gemiddelde": round(sum(v) / len(v), 1),
                             "aantal": len(v)} for k, v in per_loc.items()],
            "klachten": len(comps), "open_klachten": sum(1 for c in comps if c.status != "opgelost"),
            "categorieen": dict(Counter(c.category for c in comps)), "terugkerend": recurring_problems(db)}


def due_rechecks(db: Session) -> list[Complaint]:
    rows = db.query(Complaint).filter(Complaint.status != "opgelost", Complaint.recheck_date.isnot(None),
                                      Complaint.recheck_date <= today()).all()
    for c in rows:
        notify(db, f"Hercontrole vandaag: klacht #{c.id}", c.description[:200], "info", "/kwaliteit", "kwaliteit", commit=False)
    db.commit()
    return rows
