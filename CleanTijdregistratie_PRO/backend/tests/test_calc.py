"""Rekenregels zonder database."""
from datetime import datetime

from app.calc import Rates, assign_overtime, q2, split_minutes
from app.core.db import TZ
from app.core.holidays import dutch_holidays, easter
from app.core.periods import four_week_period, period_range


def dt(s):
    return datetime.fromisoformat(s).replace(tzinfo=TZ)


def test_weekday_with_break():
    s = split_minutes(dt("2026-03-02T08:00"), dt("2026-03-02T16:30"), [(dt("2026-03-02T12:00"), dt("2026-03-02T12:30"))], 0, Rates())
    assert s.worked == 480 and s.pause == 30 and s.normal == 480


def test_saturday_sunday_holiday_night():
    r = Rates(night_pct=20)
    # zaterdag 22:00 -> zondag 02:00 : 2u zaterdag, 2u zondag, 4u nacht
    s = split_minutes(dt("2026-03-07T22:00"), dt("2026-03-08T02:00"), [], 0, r)
    assert (s.saturday, s.sunday, s.night, s.worked) == (120, 120, 240, 240)
    # Tweede Paasdag 2026 = 6 april
    assert easter(2026).isoformat() == "2026-04-05"
    h = split_minutes(dt("2026-04-06T09:00"), dt("2026-04-06T12:00"), [], 0, r)
    assert h.holiday == 180 and "Tweede Paasdag" in h.holiday_names
    assert "Koningsdag" in dutch_holidays(2026).values()


def test_manual_pause_proportional():
    s = split_minutes(dt("2026-03-06T20:00"), dt("2026-03-07T04:00"), [], 60, Rates(night_pct=10))
    assert s.worked == 420 and s.pause == 60
    assert s.normal + s.saturday == 420


def test_dst_change():
    # nacht van 28 op 29 maart 2026: klok gaat 02:00 -> 03:00, dus 22:00-06:00 = 7 echte uren
    s = split_minutes(dt("2026-03-28T22:00"), datetime.fromisoformat("2026-03-29T06:00").replace(tzinfo=TZ), [], 0, Rates())
    assert s.worked == 420


def test_overtime_weekly():
    class S:
        def __init__(self, w):
            self.worked, self.overtime = w, 0
    items = [{"start": i, "split": S(9 * 60)} for i in range(5)]  # 45 uur
    assign_overtime(items, 40)
    assert [i["split"].overtime for i in items] == [0, 0, 0, 0, 300]


def test_periods():
    s, e, label = period_range("4weken", datetime(2026, 1, 28).date())
    assert label == "Periode 2 2026" and (e - s).days == 27
    y, n, s, e = four_week_period(datetime(2026, 12, 28).date())
    assert n == 13 and e.isoformat() == "2027-01-03"
    s, e, label = period_range("kwartaal", datetime(2026, 8, 3).date())
    assert (s.isoformat(), e.isoformat(), label) == ("2026-07-01", "2026-09-30", "Q3 2026")


def test_rounding():
    assert q2(2.675) == 2.68 and q2(1 / 3) == 0.33
