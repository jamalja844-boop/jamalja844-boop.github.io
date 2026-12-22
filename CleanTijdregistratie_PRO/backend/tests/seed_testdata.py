"""Vult een LEGE ontwikkel-/testdatabase met fictieve gegevens (namen en adressen zijn verzonnen).
Nooit gebruiken op de productiedatabase:  python -m tests.seed_testdata  (weigert als er al medewerkers zijn)."""
from datetime import date, datetime, timedelta

from app import models  # noqa: F401
from app.core.db import TZ, SessionLocal
from app.core.factory import init_db
from app.core.models import User
from app.core.security import hash_password
from app.models import Customer, Employee, Location, PayRate, Shift, TimeEntry, WageHistory


def main():
    init_db()
    with SessionLocal() as db:
        if db.query(Employee).count():
            raise SystemExit("Database bevat al medewerkers; testgegevens niet toegevoegd.")
        emps = [Employee(personnel_number=f"TEST{i:03d}", name=n, hourly_wage=w, contract_hours_week=c, travel_km_single=k, travel_allowance=k > 0)
                for i, (n, w, c, k) in enumerate([("Fictief: Anna de Test", 15.2, 24, 8), ("Fictief: Bram Voorbeeld", 14.8, 32, 0),
                                                  ("Fictief: Chantal Proef", 16.1, 20, 14), ("Fictief: Dirk Demo", 15.0, 0, 5)], 1)]
        db.add_all(emps)
        db.flush()
        for e in emps:
            db.add(WageHistory(employee_id=e.id, valid_from=date(2024, 1, 1), hourly_wage=e.hourly_wage))
        db.add(PayRate(valid_from=date(2024, 1, 1), saturday_pct=0, sunday_pct=0, note="TESTWAARDEN - vul in volgens cao"))
        c1, c2 = Customer(name="Testklant Kantoren BV"), Customer(name="Testklant Zorgcentrum")
        db.add_all([c1, c2])
        db.flush()
        locs = [Location(customer_id=c1.id, name="Hoofdkantoor (test)", address="Teststraat 1", city="Testdorp", checklist=["Prullenbakken legen", "Toiletten reinigen", "Vloer stofzuigen"]),
                Location(customer_id=c1.id, name="Bijkantoor (test)", address="Proeflaan 5", city="Testdorp"),
                Location(customer_id=c2.id, name="Afdeling A (test)", address="Voorbeeldweg 9", city="Teststad", checklist=["Desinfecteren klinken"])]
        db.add_all(locs)
        db.flush()
        u = User(email="medewerker@test.local", name=emps[0].name, role="medewerker", password_hash=hash_password("Test-Medewerker-1"), person_id=emps[0].id)
        db.add(u)
        today = datetime.now(TZ).date()
        mon = today - timedelta(days=today.weekday())
        for d in range(-14, 7):
            day = mon + timedelta(days=d)
            if day.weekday() == 6:
                continue
            for i, e in enumerate(emps[:3]):
                loc = locs[(i + d) % 3]
                st = "gepubliceerd" if d < 3 else "concept"
                db.add(Shift(employee_id=e.id, location_id=loc.id, date=day, start=["06:00", "08:00", "17:00"][i], end=["10:00", "12:30", "21:00"][i], status=st))
                if day < today:
                    s = datetime.combine(day, datetime.strptime(["06:03", "08:10", "16:58"][i], "%H:%M").time(), TZ)
                    db.add(TimeEntry(employee_id=e.id, location_id=loc.id, work_date=day, start_at=s, end_at=s + timedelta(hours=4, minutes=5 * i),
                                     status="afgerond", source="app", pause_min=15 if i == 1 else 0))
        db.add(Shift(employee_id=None, location_id=locs[1].id, date=today + timedelta(days=2), start="18:00", end="20:00", status="concept"))
        db.commit()
        print("Fictieve testgegevens toegevoegd. Testlogin medewerker: medewerker@test.local / Test-Medewerker-1")


if __name__ == "__main__":
    main()
