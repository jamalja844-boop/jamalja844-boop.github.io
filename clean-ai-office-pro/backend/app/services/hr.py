"""AI HR-medewerker: dossiers, verlof/ziekte (zonder medische details), contracten, uren, werkinstructies."""
from datetime import date, timedelta

from sqlalchemy.orm import Session

from .. import llm
from ..core import today, wrap_untrusted
from ..models import Absence, Employee, Shift, TimeEntry
from .planning import shift_hours

MEDICAL_WORDS = ["griep", "corona", "covid", "burn-out", "burnout", "zwanger", "operatie", "ziekenhuis", "rug",
                 "depressie", "migraine", "kanker", "diagnose", "medicijn", "huisarts", "koorts", "gebroken"]


def contains_medical(text: str) -> list[str]:
    low = (text or "").lower()
    return [w for w in MEDICAL_WORDS if w in low]


def expiring_contracts(db: Session, days: int = 60) -> list[dict]:
    t = today()
    out = []
    for e in db.query(Employee).filter(Employee.active.is_(True), Employee.contract_end.isnot(None)).all():
        left = (e.contract_end - t).days
        if left <= days:
            out.append({"employee_id": e.id, "name": e.name, "contract_end": e.contract_end.isoformat(),
                        "dagen_resterend": left, "status": "verlopen" if left < 0 else "loopt af"})
    return sorted(out, key=lambda x: x["dagen_resterend"])


def worked_hours(db: Session, start: date, end: date) -> list[dict]:
    out = []
    for e in db.query(Employee).filter_by(active=True).all():
        entries = db.query(TimeEntry).filter(TimeEntry.employee_id == e.id, TimeEntry.date >= start,
                                             TimeEntry.date <= end, TimeEntry.status != "afgekeurd").all()
        shifts = db.query(Shift).filter(Shift.employee_id == e.id, Shift.date >= start, Shift.date <= end,
                                        Shift.status != "geannuleerd").all()
        worked = round(sum(t.hours for t in entries), 2)
        planned = round(sum(shift_hours(s) for s in shifts), 2)
        weeks = max(((end - start).days + 1) / 7, 1 / 7)
        out.append({"employee_id": e.id, "name": e.name, "gewerkt": worked, "gepland": planned,
                    "contract": round(e.contract_hours_week * weeks, 2), "verschil_gepland": round(worked - planned, 2)})
    return out


def missing_timesheets(db: Session, start: date, end: date) -> list[dict]:
    out = []
    end = min(end, today() - timedelta(days=1))
    for s in db.query(Shift).filter(Shift.date >= start, Shift.date <= end, Shift.status == "definitief",
                                    Shift.employee_id.isnot(None)).all():
        has = db.query(TimeEntry).filter_by(employee_id=s.employee_id, location_id=s.location_id, date=s.date).first()
        if not has:
            e = db.get(Employee, s.employee_id)
            out.append({"shift_id": s.id, "employee_id": s.employee_id, "name": e.name, "date": s.date.isoformat(),
                        "location_id": s.location_id})
    return out


def absences_overview(db: Session, d: date | None = None) -> list[dict]:
    d = d or today()
    out = []
    for a in db.query(Absence).filter(Absence.start_date <= d + timedelta(days=14)).all():
        if a.end_date and a.end_date < d:
            continue
        e = db.get(Employee, a.employee_id)
        out.append({**a.to_dict(), "name": e.name})
    return out


INSTRUCTIONS = {
    "sanitair": {
        "nl": ["Draag handschoenen (rood voor toiletten).", "Spray toilet en urinoir in met sanitairreiniger, laat 5 minuten inwerken.",
               "Reinig van schoon naar vuil: wastafel, kranen, spiegel, daarna toilet.", "Vul zeep, papier en handdoeken bij.",
               "Dweil de vloer als laatste en zet het bordje 'Gladde vloer' neer."],
        "en": ["Wear gloves (red for toilets).", "Spray toilet and urinal with sanitary cleaner, let it work for 5 minutes.",
               "Clean from clean to dirty: sink, taps, mirror, then the toilet.", "Refill soap, paper and towels.",
               "Mop the floor last and place the 'Wet floor' sign."],
        "pl": ["Załóż rękawice (czerwone do toalet).", "Spryskaj toaletę i pisuar środkiem do sanitariatów, odczekaj 5 minut.",
               "Sprzątaj od czystego do brudnego: umywalka, krany, lustro, potem toaleta.", "Uzupełnij mydło, papier i ręczniki.",
               "Na końcu umyj podłogę i postaw znak 'Śliska podłoga'."],
        "tr": ["Eldiven giyin (tuvaletler için kırmızı).", "Tuvaleti ve pisuarı sıhhi tesisat temizleyicisiyle spreyleyin, 5 dakika bekleyin.",
               "Temizden kirliye doğru temizleyin: lavabo, musluklar, ayna, sonra tuvalet.", "Sabun, kağıt ve havluları doldurun.",
               "Zemini en son paspaslayın ve 'Kaygan zemin' levhasını koyun."],
        "ar": ["ارتدِ القفازات (الحمراء للمراحيض).", "رشّ المرحاض والمبولة بمنظف الحمامات واتركه 5 دقائق.",
               "نظّف من النظيف إلى المتسخ: الحوض، الصنابير، المرآة، ثم المرحاض.", "أعد ملء الصابون والورق والمناشف.",
               "امسح الأرضية في النهاية وضع لافتة 'أرضية زلقة'."],
    },
    "kantoor": {
        "nl": ["Leeg alle prullenbakken en vervang de zakken.", "Neem bureaus af die leeg zijn; verplaats geen papieren.",
               "Reinig deurklinken, lichtschakelaars en trapleuningen.", "Stofzuig tapijt en dweil harde vloeren.",
               "Sluit ramen, doe het licht uit en controleer of de deur op slot is."],
        "en": ["Empty all bins and replace the bags.", "Wipe desks that are clear; do not move papers.",
               "Clean door handles, light switches and handrails.", "Vacuum carpets and mop hard floors.",
               "Close windows, switch off the lights and check that the door is locked."],
        "pl": ["Opróżnij wszystkie kosze i wymień worki.", "Przetrzyj puste biurka; nie przesuwaj dokumentów.",
               "Wyczyść klamki, włączniki światła i poręcze.", "Odkurz wykładziny i umyj twarde podłogi.",
               "Zamknij okna, wyłącz światło i sprawdź, czy drzwi są zamknięte."],
        "tr": ["Tüm çöp kutularını boşaltın ve poşetleri değiştirin.", "Boş masaları silin; kağıtların yerini değiştirmeyin.",
               "Kapı kollarını, ışık anahtarlarını ve tırabzanları temizleyin.", "Halıları süpürün ve sert zeminleri paspaslayın.",
               "Pencereleri kapatın, ışıkları söndürün ve kapının kilitli olduğunu kontrol edin."],
        "ar": ["أفرغ جميع سلال المهملات واستبدل الأكياس.", "امسح المكاتب الفارغة؛ لا تحرّك الأوراق.",
               "نظّف مقابض الأبواب ومفاتيح الإضاءة والدرابزين.", "نظّف السجاد بالمكنسة الكهربائية وامسح الأرضيات الصلبة.",
               "أغلق النوافذ وأطفئ الأنوار وتأكد من إغلاق الباب."],
    },
    "veiligheid": {
        "nl": ["Meng nooit schoonmaakmiddelen.", "Lees het etiket en gebruik de juiste dosering.",
               "Meld schade of gevaarlijke situaties direct bij de planner.", "Gebruik een trapje, nooit een stoel."],
        "en": ["Never mix cleaning products.", "Read the label and use the correct dosage.",
               "Report damage or dangerous situations to the planner immediately.", "Use a step ladder, never a chair."],
        "pl": ["Nigdy nie mieszaj środków czystości.", "Przeczytaj etykietę i stosuj właściwe dawkowanie.",
               "Natychmiast zgłaszaj szkody lub niebezpieczne sytuacje planiście.", "Używaj drabinki, nigdy krzesła."],
        "tr": ["Temizlik ürünlerini asla karıştırmayın.", "Etiketi okuyun ve doğru dozu kullanın.",
               "Hasar veya tehlikeli durumları hemen planlamacıya bildirin.", "Sandalye değil, her zaman merdiven kullanın."],
        "ar": ["لا تخلط مواد التنظيف أبداً.", "اقرأ الملصق واستخدم الجرعة الصحيحة.",
               "أبلغ المخطِّط فوراً عن أي ضرر أو موقف خطير.", "استخدم سلّماً صغيراً، وليس كرسياً أبداً."],
    },
}
LANG_NAMES = {"nl": "Nederlands", "en": "English", "pl": "Polski", "tr": "Türkçe", "ar": "العربية"}


def work_instruction(db: Session, topic: str, languages: list[str], custom_text: str | None = None) -> dict:
    out = {}
    if custom_text:
        for lang in languages:
            if lang == "nl":
                out[lang] = custom_text
                continue
            t = llm.try_complete(db, "hr", "Vertaal deze schoonmaakwerkinstructie eenvoudig en duidelijk. Geef alleen de vertaling.",
                                 f"Doeltaal: {lang}\n" + wrap_untrusted(custom_text, "werkinstructie"), purpose="werkinstructie")
            out[lang] = t or f"[Vertaling naar {lang} vereist een taalmodel]\n{custom_text}"
        return {"topic": "eigen tekst", "instructies": out}
    base = INSTRUCTIONS.get(topic, INSTRUCTIONS["kantoor"])
    for lang in languages:
        out[lang] = "\n".join(f"{i}. {s}" for i, s in enumerate(base.get(lang, base["nl"]), 1))
    return {"topic": topic, "instructies": out, "talen": {l: LANG_NAMES.get(l, l) for l in languages}}
