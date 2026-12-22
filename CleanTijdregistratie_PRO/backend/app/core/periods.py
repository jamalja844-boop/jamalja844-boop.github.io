# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Perioden: dag, week, maand, 4-weken (13 perioden per jaar), kwartaal, jaar en aangepast."""
from datetime import date, timedelta

KINDS = ("dag", "week", "maand", "4weken", "kwartaal", "jaar", "aangepast")
MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober",
           "november", "december"]


def iso_week1_monday(year: int) -> date:
    jan4 = date(year, 1, 4)
    return jan4 - timedelta(days=jan4.weekday())


def four_week_period(d: date) -> tuple[int, int, date, date]:
    """(jaar, periodenummer 1-13, start, eind). Periode 13 loopt door tot de laatste ISO-week van het jaar."""
    iy = d.isocalendar()[0]
    start_year = iso_week1_monday(iy)
    weeks = (d - start_year).days // 7
    n = min(weeks // 4 + 1, 13)
    start = start_year + timedelta(weeks=(n - 1) * 4)
    end = iso_week1_monday(iy + 1) - timedelta(days=1) if n == 13 else start + timedelta(days=27)
    return iy, n, start, end


def period_range(kind: str, ref: date, start: date | None = None, end: date | None = None) -> tuple[date, date, str]:
    if kind == "dag":
        return ref, ref, ref.strftime("%d-%m-%Y")
    if kind == "week":
        s = ref - timedelta(days=ref.weekday())
        y, w, _ = ref.isocalendar()
        return s, s + timedelta(days=6), f"Week {w} {y}"
    if kind == "maand":
        s = ref.replace(day=1)
        e = (s.replace(year=s.year + 1, month=1) if s.month == 12 else s.replace(month=s.month + 1)) - timedelta(days=1)
        return s, e, f"{MAANDEN[s.month - 1].capitalize()} {s.year}"
    if kind == "4weken":
        y, n, s, e = four_week_period(ref)
        return s, e, f"Periode {n} {y}"
    if kind == "kwartaal":
        q = (ref.month - 1) // 3
        s = date(ref.year, q * 3 + 1, 1)
        e = (date(ref.year + 1, 1, 1) if q == 3 else date(ref.year, q * 3 + 4, 1)) - timedelta(days=1)
        return s, e, f"Q{q + 1} {ref.year}"
    if kind == "jaar":
        return date(ref.year, 1, 1), date(ref.year, 12, 31), str(ref.year)
    if kind == "aangepast":
        if not start or not end or end < start:
            raise ValueError("Geef een geldige begin- en einddatum op")
        return start, end, f"{start:%d-%m-%Y} t/m {end:%d-%m-%Y}"
    raise ValueError(f"Onbekende periode '{kind}'")


def days(start: date, end: date):
    d = start
    while d <= end:
        yield d
        d += timedelta(days=1)
