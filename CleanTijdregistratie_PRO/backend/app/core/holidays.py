# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Nederlandse feestdagen (berekend, geen externe dienst). Bevrijdingsdag telt standaard elk jaar mee;
pas dit aan in de instellingen als uw cao het alleen in lustrumjaren als vrije dag rekent."""
from datetime import date, timedelta


def easter(year: int) -> date:
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return date(year, month, day)


def dutch_holidays(year: int, bevrijdingsdag_elk_jaar: bool = True) -> dict[date, str]:
    e = easter(year)
    koning = date(year, 4, 27)
    if koning.weekday() == 6:
        koning = date(year, 4, 26)
    out = {
        date(year, 1, 1): "Nieuwjaarsdag",
        e - timedelta(days=2): "Goede Vrijdag",
        e: "Eerste Paasdag",
        e + timedelta(days=1): "Tweede Paasdag",
        koning: "Koningsdag",
        e + timedelta(days=39): "Hemelvaartsdag",
        e + timedelta(days=49): "Eerste Pinksterdag",
        e + timedelta(days=50): "Tweede Pinksterdag",
        date(year, 12, 25): "Eerste Kerstdag",
        date(year, 12, 26): "Tweede Kerstdag",
    }
    if bevrijdingsdag_elk_jaar or year % 5 == 0:
        out[date(year, 5, 5)] = "Bevrijdingsdag"
    return out


def holiday_name(d: date, **kw) -> str | None:
    return dutch_holidays(d.year, **kw).get(d)
