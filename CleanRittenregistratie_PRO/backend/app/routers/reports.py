"""Rapportages: rittenregistratie volgens de eisen van de Belastingdienst, kilometervergoeding, kosten en vloot.
Alle totalen zijn sommen van dezelfde ritregels (services.trip_row) als het dashboard; dit wordt getest."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..core import reports as R
from ..core.audit import log
from ..core.db import get_db
from ..core.models import User
from ..core.periods import period_range
from ..core.security import require
from ..models import Driver, Expense, Vehicle
from ..services import summary

router = APIRouter(prefix="/api/reports", tags=["rapportages"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# Breedtes in mm (A4 liggend, 267 mm): vaste kolommen 191 mm, de vier tekstkolommen delen de rest (± 19 mm elk).
TRIP_COLS = [R.Col("datum", "Datum", "date", width=17), R.Col("ritnummer", "Rit", width=17), R.Col("start", "Begin", "time", width=10),
             R.Col("eind", "Eind", "time", width=10), R.Col("beginstand", "Begin km", "int", width=13),
             R.Col("eindstand", "Eind km", "int", width=13), R.Col("van", "Vertrekadres"), R.Col("naar", "Aankomstadres"),
             R.Col("soort", "Soort rit", width=14), R.Col("doel", "Doel / klant"), R.Col("bijzonderheden", "Afwijkende route / opmerking"),
             R.Col("omrij_km", "Privé-omrij km", "int", True, 10), R.Col("zakelijk_km", "Zakelijk km", "int", True, 11),
             R.Col("prive_km", "Privé km", "int", True, 10), R.Col("km", "Totaal km", "int", True, 10),
             R.Col("reistijd_min", "Reistijd min", "int", True, 11), R.Col("vergoeding", "Vergoeding", "money", True, 13),
             R.Col("bestuurder", "Bestuurder", width=18), R.Col("km_bron", "Km-stand", width=14)]
CUST_COLS = [R.Col("klant", "Klant / locatie"), R.Col("bezoeken", "Bezoeken", "int", True, 14),
             R.Col("km", "Km (ritten naar klant)", "int", True, 20), R.Col("reistijd_min", "Reistijd (min)", "int", True, 16),
             R.Col("laatste", "Laatste bezoek", "date", width=18)]
ALLOW_COLS = [R.Col("bestuurder", "Bestuurder"), R.Col("ritten", "Ritten", "int", True, 13), R.Col("zakelijk_km", "Zakelijk km", "int", True, 16),
              R.Col("vergoeding", "Vergoeding", "money", True, 18), R.Col("onbelast", "Onbelast", "money", True, 18),
              R.Col("belast", "Belast", "money", True, 16)]
COST_COLS = [R.Col("expense_date", "Datum", "date", width=17), R.Col("voertuig", "Voertuig", width=18), R.Col("bestuurder", "Bestuurder"),
             R.Col("category", "Soort", width=18), R.Col("supplier", "Leverancier"), R.Col("liters", "Liter/kWh", "num", True, 15),
             R.Col("vat", "Btw", "money", True, 16), R.Col("amount", "Bedrag incl. btw", "money", True, 20), R.Col("status", "Status", width=17)]
VEH_COLS = [R.Col("voertuig", "Kenteken", width=18), R.Col("merk_type", "Merk en type"), R.Col("ritten", "Ritten", "int", True, 13),
            R.Col("zakelijk_km", "Zakelijk km", "int", True, 16), R.Col("prive_km", "Privé km", "int", True, 13), R.Col("km", "Totaal km", "int", True, 14)]
FLEET_VEH_COLS = VEH_COLS + [R.Col("kosten", "Kosten", "money", True, 16)]


def _period(kind, ref, start, end):
    try:
        return period_range(kind, ref or date.today(), start, end)
    except ValueError as e:
        raise HTTPException(422, str(e))


def _send(rep: R.Report, fmt: str, name: str):
    if fmt == "xlsx":
        return Response(R.to_xlsx(rep), media_type=XLSX, headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'})
    if fmt != "pdf":
        raise HTTPException(422, "Formaat pdf, xlsx of json")
    return Response(R.to_pdf(rep), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{name}.pdf"'})


def merge_private(rows: list[dict]) -> list[dict]:
    """Belastingdienst: opeenvolgende privéritten mogen worden samengevoegd (beginstand 1e rit, eindstand laatste)."""
    out = []
    for r in rows:
        prev = out[-1] if out else None
        if (prev and r["fiscaal"] == "prive" and prev["fiscaal"] == "prive" and prev["voertuig"] == r["voertuig"]
                and prev["eindstand"] == r["beginstand"]):
            prev.update(eindstand=r["eindstand"], eind=r["eind"], naar=r["naar"], km=prev["km"] + r["km"],
                        prive_km=prev["prive_km"] + r["prive_km"], ritnummer=prev["ritnummer"].split(" ")[0] + " (samengevoegd)")
        else:
            out.append(dict(r))
    return out


def trips_report(db: Session, s: date, e: date, label: str, vehicle_id=None, driver_id=None, merge=False) -> R.Report:
    data = summary(db, s, e, vehicle_id, driver_id)
    vehicles = {v.plate: v for v in db.query(Vehicle)}
    rep = R.Report("Rittenregistratie", label, landscape=True,
                   subject=(db.get(Vehicle, vehicle_id).plate if vehicle_id else db.get(Driver, driver_id).name if driver_id else "Alle voertuigen"))
    rep.sections.append(R.KeyValues("Totalen", [("Ritten", str(data["aantal_ritten"])), ("Totaal km", R.fmt_num(data["km"], 0)),
                                                ("Zakelijk km", R.fmt_num(data["zakelijk_km"], 0)), ("Privé km", R.fmt_num(data["prive_km"], 0))]))
    rep.sections.append(R.Text("Volgens de eisen van de Belastingdienst (gecontroleerd 20-12-2026): per zakelijke rit datum, begin- en "
                               "eindstand, vertrek- en aankomstadres, soort rit en bijzonderheden (afwijkende route, privé-omrijkilometers); "
                               "per privérit begin- en eindstand en soort rit. Woon-werkverkeer is zakelijk. Bewaar deze registratie "
                               "tot 5 jaar na afloop van het kalenderjaar."))
    by_vehicle: dict = {}
    for r in data["ritten"]:
        by_vehicle.setdefault(r["voertuig"], []).append(r)
    for plate, rows in by_vehicle.items():
        v = vehicles.get(plate)
        rep.sections.append(R.KeyValues(f"Voertuig {plate}", [
            ("Merk", v.brand if v else ""), ("Model/type", v.model if v else ""), ("Kenteken", plate),
            ("Beschikbaar vanaf", v.available_from.strftime("%d-%m-%Y") if v and v.available_from else "-"),
            ("Beschikbaar tot", v.available_until.strftime("%d-%m-%Y") if v and v.available_until else "-")]))
        rep.sections.append(R.Table(f"Ritten {plate}", TRIP_COLS, merge_private(rows) if merge else rows, sheet=f"Ritten {plate}"))
    if len(by_vehicle) > 1:
        rep.sections.append(R.Table("Per voertuig", VEH_COLS, data["per_voertuig"], sheet="Per voertuig"))
        rep.sections.append(R.Chart("Kilometers per voertuig", [x["voertuig"] for x in data["per_voertuig"]],
                                    [("Zakelijk", [x["zakelijk_km"] for x in data["per_voertuig"]]),
                                     ("Privé", [x["prive_km"] for x in data["per_voertuig"]])], "km"))
    rep.sections.append(R.Text("Km-stand 'gemeten' = afgelezen (foto, handmatig of OBD-teller). 'Berekend' = automatische rit: "
                               "vorige eindstand plus de GPS-afstand. Laat berekende standen regelmatig controleren met een "
                               "foto van de km-teller; verschillen verschijnen als ontbrekende kilometers."))
    rep.signatures = ["Bestuurder", "Akkoord administratie"]
    return rep


def customer_rows(data: dict) -> list[dict]:
    by: dict = {}
    for r in data["ritten"]:
        if r["fiscaal"] != "zakelijk" or not r["klant"]:
            continue
        c = by.setdefault(r["klant"], {"klant": r["klant"], "bezoeken": 0, "km": 0, "reistijd_min": 0, "laatste": r["datum"]})
        c["bezoeken"] += 1
        c["km"] += r["km"]
        c["reistijd_min"] += r["reistijd_min"]
        c["laatste"] = max(c["laatste"], r["datum"])
    return sorted(by.values(), key=lambda x: (-x["bezoeken"], x["klant"]))


@router.get("/customers")
def report_customers(kind: str = "maand", ref: date | None = None, start: date | None = None, end: date | None = None,
                     driver_id: int | None = None, vehicle_id: int | None = None, format: str = "pdf",
                     user: User = Depends(require("rapporten")), db: Session = Depends(get_db)):
    """Klantbezoeken: ritten die bij een klant eindigden (automatisch herkend of ingevuld), met km en reistijd."""
    s, e, label = _period(kind, ref, start, end)
    data = summary(db, s, e, vehicle_id, driver_id)
    rows = customer_rows(data)
    detail = [r for r in data["ritten"] if r["fiscaal"] == "zakelijk" and r["klant"]]
    rep = R.Report("Klantbezoeken", label, subject=(db.get(Driver, driver_id).name if driver_id else
                                                     db.get(Vehicle, vehicle_id).plate if vehicle_id else "Alle bestuurders"))
    rep.sections.append(R.KeyValues("Totalen", [("Bezoeken", str(len(detail))), ("Klanten", str(len(rows))),
                                                ("Km", R.fmt_num(sum(r["km"] for r in detail), 0)),
                                                ("Reistijd", f"{sum(r['reistijd_min'] for r in detail) // 60} u "
                                                             f"{sum(r['reistijd_min'] for r in detail) % 60} min")]))
    if rows:
        top = rows[:12]
        rep.sections.append(R.Chart("Bezoeken per klant", [x["klant"][:18] for x in top], [("Bezoeken", [x["bezoeken"] for x in top])], ""))
    rep.sections.append(R.Table("Per klant", CUST_COLS, rows, sheet="Per klant"))
    rep.sections.append(R.Table("Ritten naar klanten", [c for c in TRIP_COLS if c.key in ("datum", "ritnummer", "start", "eind", "van", "naar", "doel",
                                                                                          "bestuurder", "km", "reistijd_min")] +
                                [R.Col("voertuig", "Kenteken", width=16)], detail, sheet="Ritten"))
    rep.signatures = ["Akkoord administratie"]
    log(db, user.email, "rapport_gemaakt", "report", "klanten", after={"periode": label})
    if format == "json":
        return {"periode": label, "per_klant": rep.sections[-2].totals(), "ritten": rep.sections[-1].totals(), "klanten": rows}
    return _send(rep, format, f"klantbezoeken-{s}-{e}")


@router.get("/trips")
def report_trips(kind: str = "maand", ref: date | None = None, start: date | None = None, end: date | None = None,
                 vehicle_id: int | None = None, driver_id: int | None = None, merge_private_trips: bool = False,
                 format: str = "pdf", user: User = Depends(require("rapporten")), db: Session = Depends(get_db)):
    s, e, label = _period(kind, ref, start, end)
    rep = trips_report(db, s, e, label, vehicle_id, driver_id, merge_private_trips)
    log(db, user.email, "rapport_gemaakt", "report", "ritten", after={"periode": label, "formaat": format})
    if format == "json":
        tables = [x for x in rep.sections if isinstance(x, R.Table) and x.title.startswith("Ritten ")]
        tot: dict = {}
        for t in tables:
            for k, v in t.totals().items():
                tot[k] = tot.get(k, 0) + v
        return {"periode": label, "totaal": tot, "regels": sum(len(t.rows) for t in tables)}
    return _send(rep, format, f"rittenregistratie-{s}-{e}")


@router.get("/allowance")
def report_allowance(kind: str = "maand", ref: date | None = None, start: date | None = None, end: date | None = None,
                     format: str = "pdf", user: User = Depends(require("rapporten")), db: Session = Depends(get_db)):
    s, e, label = _period(kind, ref, start, end)
    data = summary(db, s, e)
    rows = [r for r in data["per_bestuurder"] if r["vergoeding"]]
    rep = R.Report("Kilometervergoeding", label)
    rep.sections.append(R.Text("Alleen zakelijke kilometers met een eigen (privé)auto van bestuurders met vergoeding. 'Onbelast' is "
                               "begrensd op het maximum per kilometer dat in Instellingen per periode is vastgelegd "
                               "(Belastingdienst: € 0,23 in 2024-2025, € 0,25 in 2026). Het meerdere is belast loon."))
    rep.sections.append(R.Table("Per bestuurder", ALLOW_COLS, rows, sheet="Vergoeding"))
    detail = [r for r in data["ritten"] if r["vergoeding"]]
    rep.sections.append(R.Table("Ritten met vergoeding", [c for c in TRIP_COLS if c.key in ("datum", "ritnummer", "van", "naar", "doel")] +
                                [R.Col("bestuurder", "Bestuurder"), R.Col("zakelijk_km", "Zakelijk km", "int", True, 16),
                                 R.Col("vergoeding", "Vergoeding", "money", True, 18), R.Col("onbelast", "Onbelast", "money", True, 18),
                                 R.Col("belast", "Belast", "money", True, 16)], detail, sheet="Ritten"))
    rep.signatures = ["Akkoord administratie"]
    log(db, user.email, "rapport_gemaakt", "report", "kilometervergoeding", after={"periode": label})
    if format == "json":
        return {"periode": label, "totaal": rep.sections[1].totals(), "detail": rep.sections[2].totals()}
    return _send(rep, format, f"kilometervergoeding-{s}-{e}")


@router.get("/costs")
def report_costs(kind: str = "maand", ref: date | None = None, start: date | None = None, end: date | None = None,
                 vehicle_id: int | None = None, format: str = "pdf", user: User = Depends(require("rapporten")),
                 db: Session = Depends(get_db)):
    s, e, label = _period(kind, ref, start, end)
    q = db.query(Expense).filter(Expense.expense_date >= s, Expense.expense_date <= e, Expense.status != "afgewezen")
    if vehicle_id:
        q = q.filter(Expense.vehicle_id == vehicle_id)
    rows = [{**x.to_dict(), "voertuig": x.vehicle.plate if x.vehicle else "", "bestuurder": x.driver.name if x.driver else ""}
            for x in q.order_by(Expense.expense_date)]
    data = summary(db, s, e, vehicle_id)
    rep = R.Report("Voertuigkosten", label)
    rep.sections.append(R.KeyValues("Kerncijfers", [("Kosten incl. btw", R.fmt_money(data["kosten"])), ("Kilometers", R.fmt_num(data["km"], 0)),
                                                    ("Kosten per km", R.fmt_money(data["kosten_per_km"]) if data["kosten_per_km"] is not None else "-"),
                                                    ("Verbruik", f"{R.fmt_num(data['verbruik_l_100km'])} l/100 km" if data["verbruik_l_100km"] else "-")]))
    cats = data["kosten_per_soort"]
    if cats:
        rep.sections.append(R.Chart("Kosten per soort", list(cats.keys()), [("Bedrag", list(cats.values()))], "€"))
    rep.sections.append(R.Table("Alle kosten", COST_COLS, rows, sheet="Kosten"))
    rep.signatures = ["Akkoord administratie"]
    log(db, user.email, "rapport_gemaakt", "report", "kosten", after={"periode": label})
    if format == "json":
        return {"periode": label, "totaal": rep.sections[-1].totals(), "dashboard": data["kosten"]}
    return _send(rep, format, f"voertuigkosten-{s}-{e}")


@router.get("/fleet")
def report_fleet(kind: str = "jaar", ref: date | None = None, start: date | None = None, end: date | None = None,
                 format: str = "pdf", user: User = Depends(require("rapporten")), db: Session = Depends(get_db)):
    s, e, label = _period(kind, ref, start, end)
    data = summary(db, s, e)
    rep = R.Report("Vlootoverzicht", label, landscape=True)
    rep.sections.append(R.KeyValues("Kerncijfers", [("Ritten", str(data["aantal_ritten"])), ("Totaal km", R.fmt_num(data["km"], 0)),
                                                    ("Zakelijk km", R.fmt_num(data["zakelijk_km"], 0)), ("Privé km", R.fmt_num(data["prive_km"], 0)),
                                                    ("Kosten", R.fmt_money(data["kosten"]))]))
    rep.sections.append(R.Chart("Kilometers per voertuig", [x["voertuig"] for x in data["per_voertuig"]],
                                [("Zakelijk", [x["zakelijk_km"] for x in data["per_voertuig"]]),
                                 ("Privé", [x["prive_km"] for x in data["per_voertuig"]])], "km"))
    rep.sections.append(R.Table("Per voertuig", FLEET_VEH_COLS, data["per_voertuig"], sheet="Voertuigen"))
    rep.sections.append(R.Table("Per bestuurder", [R.Col("bestuurder", "Bestuurder")] + VEH_COLS[2:], data["per_bestuurder"], sheet="Bestuurders"))
    vrows = [{"kenteken": v.plate, "merk": v.brand, "model": v.model, "eigendom": v.ownership,
              "apk": v.apk_expiry.isoformat() if v.apk_expiry else None, "lease_einde": v.lease_end.isoformat() if v.lease_end else None}
             for v in db.query(Vehicle).filter_by(active=True).order_by(Vehicle.plate)]
    rep.sections.append(R.Table("Voertuiggegevens", [R.Col("kenteken", "Kenteken", width=18), R.Col("merk", "Merk"), R.Col("model", "Model"),
                                                     R.Col("eigendom", "Eigendom", width=18), R.Col("apk", "APK tot", "date", width=18),
                                                     R.Col("lease_einde", "Lease tot", "date", width=18)], vrows, sheet="Gegevens"))
    log(db, user.email, "rapport_gemaakt", "report", "vloot", after={"periode": label})
    if format == "json":
        return {"periode": label, "per_voertuig": rep.sections[2].totals(), "per_bestuurder": rep.sections[3].totals()}
    return _send(rep, format, f"vlootoverzicht-{s}-{e}")
