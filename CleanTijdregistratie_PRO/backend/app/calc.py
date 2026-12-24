"""Urenberekening: gewerkte minuten, pauzes, toeslagen (zaterdag/zondag/feestdag/nacht), overuren per week,
reiskosten en loonkosten. Zuivere functies, zodat dashboard, PDF, Excel en looneexport precies hetzelfde rekenen.

Afronding: per registratie op 2 decimalen (uren en euro's). Alle totalen zijn sommen van die regelwaarden.
"""
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal

from .core.db import TZ
from .core.holidays import dutch_holidays


def q2(v) -> float:
    return float(Decimal(str(v)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def hhmm(s: str) -> time:
    h, m = s.split(":")
    return time(int(h), int(m))


@dataclass
class Rates:
    saturday_pct: float = 0
    sunday_pct: float = 0
    holiday_pct: float = 0
    night_pct: float = 0
    night_start: str = "22:00"
    night_end: str = "06:00"
    overtime_pct: float = 0
    overtime_after_week: float = 40
    overtime_basis: str = "contract"
    travel_per_km: float = 0
    travel_max_km_day: float = 0

    @classmethod
    def of(cls, r) -> "Rates":
        if r is None:
            return cls()
        return cls(**{k: (float(getattr(r, k)) if isinstance(getattr(r, k), (int, float, Decimal)) else getattr(r, k))
                      for k in cls.__dataclass_fields__})


@dataclass
class Split:
    worked: int = 0       # minuten netto
    pause: int = 0        # minuten pauze totaal
    normal: int = 0       # werkdag (ma-vr, geen feestdag)
    saturday: int = 0
    sunday: int = 0
    holiday: int = 0
    night: int = 0        # overlapt met bovenstaande (nacht is een extra dimensie)
    overtime: int = 0
    holiday_names: set = field(default_factory=set)


def _is_night(t: time, start: time, end: time) -> bool:
    if start <= end:
        return start <= t < end
    return t >= start or t < end


def split_minutes(start: datetime, end: datetime, breaks: list[tuple[datetime, datetime]], extra_pause_min: int,
                  rates: Rates, holiday_cache: dict | None = None) -> Split:
    """Verdeelt elke minuut tussen start en eind (lokale tijd) over de categorieën."""
    if end <= start:
        return Split()
    holiday_cache = holiday_cache if holiday_cache is not None else {}
    # rekenen in UTC (echte minuten, ook bij zomer-/wintertijd), classificeren op lokale kloktijd
    s_utc, e_utc = start.astimezone(timezone.utc), end.astimezone(timezone.utc)
    br = [(b0.astimezone(timezone.utc), b1.astimezone(timezone.utc)) for b0, b1 in breaks if b1 and b1 > b0]
    ns, ne = hhmm(rates.night_start), hhmm(rates.night_end)
    out = Split()
    t = s_utc.replace(second=0, microsecond=0)
    if t < s_utc:
        t += timedelta(minutes=1)
    cats = defaultdict(int)
    total = 0
    while t < e_utc:
        if not any(b0 <= t < b1 for b0, b1 in br):
            lt = t.astimezone(TZ)
            d = lt.date()
            if d.year not in holiday_cache:
                holiday_cache[d.year] = dutch_holidays(d.year)
            hname = holiday_cache[d.year].get(d)
            if hname:
                cats["holiday"] += 1
                out.holiday_names.add(hname)
            elif d.weekday() == 6:
                cats["sunday"] += 1
            elif d.weekday() == 5:
                cats["saturday"] += 1
            else:
                cats["normal"] += 1
            if rates.night_pct and _is_night(lt.time(), ns, ne):
                cats["night"] += 1
            total += 1
        else:
            out.pause += 1
        t += timedelta(minutes=1)
    # handmatige pauze naar verhouding aftrekken van de dagcategorieën en de nachtminuten
    extra = min(max(int(extra_pause_min or 0), 0), total)
    if extra and total:
        factor = (total - extra) / total
        for k in ("normal", "saturday", "sunday", "holiday"):
            cats[k] = round(cats[k] * factor)
        cats["night"] = round(cats["night"] * factor)
        diff = (total - extra) - sum(cats[k] for k in ("normal", "saturday", "sunday", "holiday"))
        biggest = max(("normal", "saturday", "sunday", "holiday"), key=lambda k: cats[k])
        cats[biggest] += diff  # afrondingsverschil op grootste categorie
        out.pause += extra
        total -= extra
    out.worked = total
    out.normal, out.saturday, out.sunday, out.holiday, out.night = (cats["normal"], cats["saturday"], cats["sunday"],
                                                                     cats["holiday"], cats["night"])
    return out


def assign_overtime(items: list[dict], threshold_hours: float) -> None:
    """items: registraties van één medewerker in één ISO-week, met 'start' en 'split'. Minuten boven de drempel
    worden toegewezen aan de chronologisch laatste registraties."""
    limit = int(round(threshold_hours * 60))
    acc = 0
    for it in sorted(items, key=lambda x: x["start"]):
        w = it["split"].worked
        before = acc
        acc += w
        if threshold_hours <= 0:
            it["split"].overtime = 0
            continue
        it["split"].overtime = max(0, acc - max(limit, before)) if acc > limit else 0


def rate_for(rates: list, d: date):
    """Kies het tarief dat geldig is op datum d (laatste valid_from <= d)."""
    best = None
    for r in rates:
        if r.valid_from <= d and (best is None or r.valid_from > best.valid_from):
            best = r
    return best


def wage_for(employee, history: list, d: date) -> float:
    best = None
    for h in history:
        if h.employee_id == employee.id and h.valid_from <= d and (best is None or h.valid_from > best.valid_from):
            best = h
    return float(best.hourly_wage if best else employee.hourly_wage or 0)


def entry_rows(entries, employees: dict, rates_list: list, wages: list) -> list[dict]:
    """Berekent per registratie alle waarden. 'entries' moeten afgeronde registraties zijn (end_at gevuld);
    lopende registraties worden tot 'nu' meegeteld en gemarkeerd."""
    now = datetime.now(TZ)
    cache: dict = {}
    rows = []
    for e in entries:
        end = e.end_at or now
        rr = Rates.of(rate_for(rates_list, e.work_date))
        br = [(b.start_at, b.end_at or now) for b in e.breaks]
        sp = split_minutes(e.start_at, end, br, e.pause_min, rr, cache)
        rows.append({"entry": e, "split": sp, "rates": rr, "start": e.start_at})
    # overuren per medewerker per ISO-week
    groups = defaultdict(list)
    for r in rows:
        y, w, _ = r["entry"].work_date.isocalendar()
        groups[(r["entry"].employee_id, y, w)].append(r)
    for (emp_id, _, _), items in groups.items():
        emp = employees[emp_id]
        rr = items[0]["rates"]
        thr = emp.contract_hours_week if (rr.overtime_basis == "contract" and emp.contract_hours_week) else rr.overtime_after_week
        assign_overtime(items, thr)
    # reiskosten: één keer per medewerker per dag
    travel_days = set()
    out = []
    for r in sorted(rows, key=lambda x: (x["entry"].work_date, x["start"])):
        e, sp, rr = r["entry"], r["split"], r["rates"]
        emp = employees[e.employee_id]
        wage = wage_for(emp, wages, e.work_date)
        h = lambda m: q2(m / 60)  # noqa: E731
        base = q2(wage * sp.worked / 60)
        surcharge = q2(wage / 60 * (sp.saturday * rr.saturday_pct + sp.sunday * rr.sunday_pct +
                                    sp.holiday * rr.holiday_pct + sp.night * rr.night_pct +
                                    sp.overtime * rr.overtime_pct) / 100)
        km = 0.0
        if emp.travel_allowance and emp.travel_km_single and (e.employee_id, e.work_date) not in travel_days:
            travel_days.add((e.employee_id, e.work_date))
            km = 2 * emp.travel_km_single
            if rr.travel_max_km_day:
                km = min(km, rr.travel_max_km_day)
        travel = q2(km * rr.travel_per_km)
        out.append({
            "id": e.id, "employee_id": e.employee_id, "medewerker": emp.name, "personeelsnummer": emp.personnel_number,
            "location_id": e.location_id, "klant": e.location.customer.name if e.location and e.location.customer else "",
            "object": e.location.name if e.location else "", "adres": (e.location.address + ", " + e.location.city).strip(", ") if e.location else "",
            "datum": e.work_date.isoformat(), "week": e.work_date.isocalendar()[1],
            "gepland_start": None, "start": e.start_at.astimezone(TZ).isoformat(),
            "eind": e.end_at.astimezone(TZ).isoformat() if e.end_at else None,
            "pauze_min": sp.pause, "uren": h(sp.worked), "uren_normaal": h(sp.normal), "uren_zaterdag": h(sp.saturday),
            "uren_zondag": h(sp.sunday), "uren_feestdag": h(sp.holiday), "uren_nacht": h(sp.night),
            "overuren": h(sp.overtime), "feestdagen": sorted(sp.holiday_names),
            "uurloon": wage, "loon_basis": base, "toeslagen": surcharge, "reis_km": q2(km), "reiskosten": travel,
            "kosten_totaal": q2(base + surcharge + travel), "status": e.status, "bron": e.source,
            "werk_gedaan": sum(1 for v in (e.checklist or {}).values() if v),
            "werk_totaal": len(e.checklist or {}) if e.end_at else len(e.location.checklist or []) if e.location else 0,
            "opmerkingen": e.remarks, "lopend": e.end_at is None, "shift_id": e.shift_id,
        })
    return out


SUM_KEYS = ("uren", "uren_normaal", "uren_zaterdag", "uren_zondag", "uren_feestdag", "uren_nacht", "overuren",
            "loon_basis", "toeslagen", "reis_km", "reiskosten", "kosten_totaal")


def totals(rows: list[dict], key: str | None = None) -> dict:
    """Totaal (of per groep als key gegeven is) als som van regelwaarden."""
    def add(acc, r):
        for k in SUM_KEYS:
            acc[k] = q2(Decimal(str(acc.get(k, 0))) + Decimal(str(r.get(k) or 0)))
        acc["registraties"] = acc.get("registraties", 0) + 1
        return acc
    if key is None:
        acc: dict = {k: 0.0 for k in SUM_KEYS}
        acc["registraties"] = 0
        for r in rows:
            add(acc, r)
        return acc
    groups: dict = {}
    for r in rows:
        g = groups.setdefault(r[key], {k: 0.0 for k in SUM_KEYS} | {"registraties": 0})
        add(g, r)
    return groups


def planned_minutes(shift) -> int:
    s, e = hhmm(shift.start), hhmm(shift.end)
    m = (e.hour * 60 + e.minute) - (s.hour * 60 + s.minute)
    if m <= 0:
        m += 24 * 60
    return max(m - (shift.pause_min or 0), 0)


def shift_start_dt(shift) -> datetime:
    return datetime.combine(shift.date, hhmm(shift.start), TZ)
