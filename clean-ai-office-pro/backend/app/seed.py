"""Initiële inrichting en FICTIEVE testgegevens.

Alle demo-klanten, -medewerkers en -prospects zijn verzonnen. E-mailadressen gebruiken het
gereserveerde domein example.nl, zodat er nooit echte personen benaderd kunnen worden.
"""
import random
import secrets
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from . import integrations
from .agents import seed_agents
from .config import settings
from .core import TZ, get_setting, log, put_setting, today
from .models import (Absence, Availability, CalendarEvent, Competitor, Customer, Employee, EmployeeNote, Invoice,
                     KnowledgeItem, Location, Prospect, QualityCheck, ServiceTicket, Shift, Tender, TimeEntry, User)
from .security import hash_password
from .services import planning, sales, service


def ensure_admin(db: Session) -> str | None:
    if db.query(User).filter_by(role="directeur").first():
        return None
    pw = settings.admin_password or secrets.token_urlsafe(10)
    db.add(User(email=settings.admin_email, name=settings.admin_name, password_hash=hash_password(pw), role="directeur"))
    db.commit()
    if not settings.admin_password:
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        (settings.data_dir / "EERSTE_WACHTWOORD.txt").write_text(
            f"Gebruiker: {settings.admin_email}\nWachtwoord: {pw}\n\nWijzig dit wachtwoord na de eerste keer inloggen "
            "(Instellingen → Gebruikers) en verwijder dit bestand.\n", encoding="utf-8")
    return pw


CUSTOMERS = [
    ("Vastgoed Lindenhof B.V.", "zakelijk", "M. de Vries", "facilitair@lindenhof.example.nl", "Zeist",
     [("Kantoor Lindenhof", "Lindenlaan 12", "Zeist", 52.0890, 5.2410, "kantoor", 850, [0, 1, 2, 3, 4], time(18, 0), 12.5, 34.5)],
     "Sleutel ophalen bij receptie. Geen schoonmaak tijdens directievergadering op dinsdag 17:00-18:30."),
    ("Basisschool De Regenboog", "overheid", "J. Bakker", "conciërge@regenboog.example.nl", "Utrecht",
     [("Schoolgebouw De Regenboog", "Schoolstraat 4", "Utrecht", 52.0950, 5.1100, "school", 1400, [0, 1, 2, 3, 4], time(15, 30), 20, 33.5)],
     "Schoonmaak na 15:30. Gymzaal alleen op vrijdag."),
    ("Tandartspraktijk Smile", "zakelijk", "Dr. A. Yilmaz", "praktijk@smile.example.nl", "Bilthoven",
     [("Praktijk Smile", "Julianalaan 33", "Bilthoven", 52.1290, 5.2030, "zorg", 260, [0, 2, 4], time(18, 30), 6, 36.0)],
     "Behandelkamers volgens hygiëneprotocol. Afval in gele containers niet aanraken."),
    ("Accountantskantoor Van Dijk", "zakelijk", "S. van Dijk", "info@vandijk-accountants.example.nl", "Driebergen",
     [("Kantoor Van Dijk", "Hoofdstraat 120", "Driebergen-Rijsenburg", 52.0530, 5.2810, "kantoor", 420, [1, 3], time(17, 30), 4, 34.5)],
     "Klant wil vaste schoonmaker. Ramen 1x per kwartaal."),
    ("Sportcentrum Het Woud", "zakelijk", "R. Jansen", "beheer@hetwoud.example.nl", "Zeist",
     [("Sporthal Het Woud", "Bosweg 7", "Zeist", 52.0800, 5.2600, "overig", 1100, [0, 1, 2, 3, 4, 5], time(21, 0), 15, 34.5),
      ("Kantine Het Woud", "Bosweg 9", "Zeist", 52.0805, 5.2612, "horeca", 180, [5, 6], time(9, 0), 4, 35.5)],
     "Zaterdag extra aandacht voor kleedkamers."),
    ("Kinderopvang Zonnestraal", "zakelijk", "L. Peters", "locatie@zonnestraal.example.nl", "Soest",
     [("Kinderdagverblijf Zonnestraal", "Kerkpad 2", "Soest", 52.1730, 5.2920, "school", 380, [0, 1, 2, 3, 4], time(18, 30), 7.5, 33.5)],
     "Alleen parfumvrije middelen gebruiken."),
    ("Gemeentehuis Utrechtse Heuvelrug (demo)", "overheid", "Afd. Facilitair", "facilitair@heuvelrug-demo.example.nl", "Doorn",
     [("Gemeentekantoor Doorn", "Raadhuisplein 1", "Doorn", 52.0330, 5.3460, "kantoor", 1600, [0, 1, 2, 3, 4], time(18, 0), 22.5, 34.0)],
     "Raamcontract tot eind volgend jaar. Beveiligingspas verplicht."),
    ("Familie Hendriks", "particulier", "Fam. Hendriks", "hendriks@example.nl", "Zeist",
     [("Woning Hendriks", "Dorpsstraat 45", "Zeist", 52.0920, 5.2290, "woning", 140, [3], time(9, 0), 3, 32.0)],
     "Hond aanwezig. Sleutel in kluisje."),
]

EMPLOYEES = [
    ("Fatima El Amrani", "Zeist", 52.0870, 5.2380, 32, 15.20, "nl", True, [(0, 6), (1, 6), (2, 6), (3, 6), (4, 6)], "avond"),
    ("Piotr Kowalski", "Utrecht", 52.0900, 5.1200, 38, 15.80, "pl", True, [(0, 6), (1, 6), (2, 6), (3, 6), (4, 6), (5, 6)], "dag+avond"),
    ("Ayşe Demir", "Bilthoven", 52.1300, 5.1950, 24, 14.90, "tr", False, [(0, 6), (2, 6), (4, 6)], "avond"),
    ("Kees van Leeuwen", "Driebergen", 52.0550, 5.2850, 20, 15.50, "nl", True, [(1, 6), (3, 6), (5, 6), (6, 6)], "dag+avond"),
    ("Maria Popescu", "Soest", 52.1750, 5.2900, 28, 15.00, "en", False, [(0, 6), (1, 6), (2, 6), (3, 6), (4, 6)], "avond"),
    ("Youssef Benali", "Zeist", 52.0950, 5.2450, 36, 15.60, "ar", True, [(0, 6), (1, 6), (2, 6), (3, 6), (4, 6), (5, 6)], "laat"),
    ("Sanne de Graaf", "Doorn", 52.0350, 5.3400, 24, 15.10, "nl", True, [(0, 6), (1, 6), (2, 6), (3, 6), (4, 6)], "avond"),
    ("Tomasz Nowak", "Utrecht", 52.0800, 5.1300, 32, 15.40, "pl", True, [(0, 6), (1, 6), (2, 6), (3, 6), (4, 6)], "middag"),
    ("Linda Mulder", "Zeist", 52.0850, 5.2300, 16, 14.80, "nl", False, [(3, 6), (5, 6), (6, 6)], "dag"),
    ("Hamza Ouali", "Zeist", 52.0910, 5.2500, 20, 15.00, "nl", True, [(4, 6), (5, 6), (6, 6), (0, 6)], "laat"),
]
WINDOWS = {"avond": (time(15, 0), time(23, 0)), "dag+avond": (time(8, 0), time(23, 30)), "laat": (time(17, 0), time(23, 59)),
           "middag": (time(12, 0), time(21, 0)), "dag": (time(8, 0), time(18, 0))}


def seed_demo(db: Session) -> None:
    if db.query(Customer).count():
        return
    rnd = random.Random(42)
    t = today()
    for name, typ, contact, email, city, locs, agreements in CUSTOMERS:
        c = Customer(name=name, type=typ, contact_name=contact, email=email, phone="030-0000000", address=locs[0][1],
                     postal_code="3700 AA", city=city, agreements=agreements, status="actief")
        db.add(c)
        db.flush()
        for ln, addr, lcity, lat, lng, btype, m2, days, start, hours, rate in locs:
            db.add(Location(customer_id=c.id, name=ln, address=addr, city=lcity, lat=lat, lng=lng, building_type=btype,
                            surface_m2=m2, visit_days=days, preferred_start=start, contract_hours_per_week=hours,
                            hourly_rate=rate, contract_start=t - timedelta(days=rnd.randint(200, 900)),
                            contract_end=t + timedelta(days=rnd.choice([75, 200, 400, 600]))))
    for i, (name, city, lat, lng, hours, wage, lang, consent, days, window) in enumerate(EMPLOYEES):
        e = Employee(name=name, phone=f"06-0000{1000 + i}", email=f"medewerker{i + 1}@example.nl", home_city=city, lat=lat,
                     lng=lng, language=lang, contract_hours_week=hours, hourly_wage=wage, whatsapp_consent=consent,
                     contract_start=t - timedelta(days=rnd.randint(100, 1500)),
                     contract_end=(t + timedelta(days=[20, 45, None, 300, None, 120, None, 400, 50, None][i]))
                     if [20, 45, None, 300, None, 120, None, 400, 50, None][i] else None,
                     has_car=i % 2 == 0, skills=["kantoor", "sanitair"] + (["zorg"] if i in (2, 4, 6) else []))
        db.add(e)
        db.flush()
        ws, we = WINDOWS[window]
        for wd, _ in days:
            db.add(Availability(employee_id=e.id, weekday=wd, start_time=ws, end_time=we))
        db.add(EmployeeNote(employee_id=e.id, category="contract", created_by="seed",
                            content=f"Contract {hours} uur per week. Functioneringsgesprek gepland in Q{(t.month - 1) // 3 + 1}."))
    db.commit()
    emps = db.query(Employee).all()
    db.add(Absence(employee_id=emps[8].id, type="verlof", start_date=t + timedelta(days=3), end_date=t + timedelta(days=10)))
    db.commit()

    # Planning: 5 weken historie + deze week definitief, volgende week concept
    this_ws = planning.week_start(t)
    first_ws = this_ws - timedelta(days=35)
    planning.generate(db, first_ws, 42, actor="seed")
    for s in db.query(Shift).filter(Shift.date < this_ws + timedelta(days=7)).all():
        s.status = "definitief"
    planning.generate(db, this_ws + timedelta(days=7), 7, actor="seed")
    db.commit()

    # Weekbriefjes t/m gisteren, met realistische afwijkingen en een paar ontbrekende regels
    past = db.query(Shift).filter(Shift.date >= first_ws, Shift.date < t, Shift.employee_id.isnot(None)).order_by(Shift.id).all()
    for idx, s in enumerate(past):
        recent = s.date >= t - timedelta(days=7)
        if idx % 17 == 5 and recent:
            continue  # ontbrekende urenregistratie
        hours = planning.shift_hours(s)
        if idx % 9 == 3:
            hours += 0.75
        elif idx % 13 == 7:
            hours -= 0.5
        db.add(TimeEntry(employee_id=s.employee_id, location_id=s.location_id, date=s.date, hours=round(hours, 2),
                         status="ingediend" if recent else "goedgekeurd"))
    db.commit()

    # Facturen: vorige 2 maanden
    custs = db.query(Customer).all()
    n = 1
    for months_back in (2, 1):
        inv_date = (t.replace(day=1) - timedelta(days=1 + 30 * (months_back - 1))).replace(day=1)
        for c in custs:
            amount = round(sum(l.contract_hours_per_week * 52 / 12 * l.hourly_rate for l in c.locations), 2)
            due = inv_date + timedelta(days=14)
            paid = amount * 1.21 if (months_back == 2 and n % 4 != 0) or (months_back == 1 and n % 3 == 0) else 0
            db.add(Invoice(number=f"F{inv_date.year}-{n:04d}", customer_id=c.id, period=f"{inv_date:%Y-%m}",
                           invoice_date=inv_date, due_date=due, amount_excl=amount, vat_amount=round(amount * 0.21, 2),
                           amount_incl=round(amount * 1.21, 2), paid_amount=round(paid, 2),
                           status="betaald" if paid else "open"))
            n += 1
    db.commit()

    # Kwaliteit
    locs = db.query(Location).all()
    for i, l in enumerate(locs[:5]):
        db.add(QualityCheck(location_id=l.id, date=t - timedelta(days=5 + i), inspector="Kwaliteitsmanager",
                            score=[8.4, 7.1, 9.0, 6.3, 7.8][i], status="uitgevoerd",
                            findings=["Netjes", "Stof op vensterbanken", "Uitstekend", "Toiletten onvoldoende", "Pantry aandacht"][i]))
    from .models import Complaint
    db.add(Complaint(customer_id=locs[3].customer_id, location_id=locs[3].id, category="sanitair", severity="hoog",
                     description="Toiletten op 1e verdieping niet goed schoongemaakt.", status="open", recheck_date=t))
    db.add(Complaint(customer_id=locs[3].customer_id, location_id=locs[3].id, category="sanitair", severity="normaal",
                     description="Zeepdispensers leeg.", status="opgelost"))
    db.commit()

    # Sales (fictief)
    for p in [("Bouwbedrijf Groen B.V.", "bouw", "Amersfoort", "groenbouw.example.nl", "info@groenbouw.example.nl", "geen", 24000),
              ("Fysiotherapie Centrum Oost", "zorg", "Utrecht", "fysio-oost.example.nl", "j.devries@fysio-oost.example.nl", "geen", 9000),
              ("Coworking De Werkplaats", "kantoor", "Zeist", "werkplaats.example.nl", "contact@werkplaats.example.nl", "gegeven", 18000),
              ("Hotel Bosrand", "horeca", "Austerlitz", "bosrand.example.nl", "reserveringen@bosrand.example.nl", "afgemeld", 30000),
              ("Kantoorpark Noord VvE", "vastgoed", "Utrecht", "kantoorpark-noord.example.nl", "beheer@kantoorpark-noord.example.nl", "gevraagd", 45000)]:
        sales.add_prospect(db, {"company": p[0], "sector": p[1], "city": p[2], "website": p[3], "contact_email": p[4],
                                "consent_status": p[5], "value_estimate": p[6], "source": "demo"}, actor="seed")
    db.add(Tender(title="Schoonmaakonderhoud gemeentelijke gebouwen (DEMO)", buyer="Demo-gemeente", relevance=9,
                  deadline=t + timedelta(days=21), estimated_value=380000, source="demo", url="https://example.nl/tender/1"))
    db.add(Tender(title="Glasbewassing scholen regio Utrecht (DEMO)", buyer="Demo-onderwijsstichting", relevance=7,
                  deadline=t + timedelta(days=9), estimated_value=60000, source="demo", url="https://example.nl/tender/2"))
    db.add(Competitor(name="Demo Concurrent Schoon B.V.", website=None, region="Utrecht", services=["kantoor", "glas"],
                      price_indication=31.5, strengths="Lage prijs", weaknesses="Wisselende medewerkers"))
    db.add(Competitor(name="Demo Facilitair Totaal", website=None, region="Midden-Nederland", services=["kantoor", "zorg", "bouw"],
                      price_indication=37.0, strengths="Groot en landelijk", weaknesses="Minder persoonlijk"))

    # Kennisbank
    for title, content, cat, scopes in [
        ("Huisstijl", "Gebruik altijd het officiële Clean-logo. Hoofdkleur #13517C, accent #1B6CA8.", "marketing", ["algemeen"]),
        ("Werkwijze klachten", "Iedere klacht binnen 1 werkdag reageren, hercontrole binnen 3 werkdagen.", "kwaliteit", ["algemeen"]),
        ("Tarievenbeleid", "Standaard uurtarief zakelijk € 34,50 excl. btw; weekendtoeslag 25%.", "financieel", ["offertes", "financieel"]),
        ("Verzuimprotocol", "Ziekmelding vóór 07:00 telefonisch bij planner. Geen medische details vastleggen.", "hr", ["hr"]),
        ("Sleutelbeheer", "Sleutels altijd in de sleutelkluis; uitgifte registreren.", "algemeen", ["algemeen"]),
    ]:
        db.add(KnowledgeItem(title=title, content=content, category=cat, access_scopes=scopes))
    start = datetime.combine(t + timedelta(days=2), time(10, 0), TZ)
    db.add(CalendarEvent(title="Kennismaking Coworking De Werkplaats (demo)", start=start, end=start + timedelta(hours=1),
                         location="Zeist", type="afspraak", created_by="sales"))
    db.commit()
    log(db, "systeem", "demodata_geladen", details={"klanten": len(CUSTOMERS), "medewerkers": len(EMPLOYEES)})


def seed_proef(db: Session) -> None:
    """Alleen in de proefomgeving: fictieve bedrijfsgegevens en klantberichten, zodat het AI-team direct werk heeft."""
    if db.query(ServiceTicket).count():
        return
    put_setting(db, "bedrijf", {**get_setting(db, "bedrijf"), "kvk": "00000000", "btw_nummer": "NL000000000B00",
                                "iban": "NL00TEST0000000000"})
    c = {x.name: x for x in db.query(Customer).all()}
    a, b = list(c.values())[:2]
    b.phone = "06-00009999"
    db.commit()
    service.ingest_email(db, a.email, "Klacht toiletten", "De toiletten waren gisteren niet schoon en de zeep was op.", a.contact_name)
    service.ingest_email(db, "inkoop@demo-bedrijf.example.nl", "Offerte kantoorschoonmaak", "Wij zoeken een schoonmaakbedrijf voor "
                         "ons kantoor in Zeist van 450 m2, 3 keer per week. Kunt u een offerte sturen?", "Demo Bedrijf")
    service.ingest_email(db, None, "Vraag over factuur", "Hoi, klopt het dat onze laatste factuur nog openstaat?", b.contact_name,
                         source="whatsapp", from_phone=b.phone)


def init(db: Session) -> None:
    seed_agents(db)
    integrations.ensure_rows(db)
    ensure_admin(db)
    if settings.seed_demo_data:
        seed_demo(db)
    if settings.app_env == "proef":
        seed_proef(db)
