"""AI Directieassistent: dagelijks managementoverzicht (08:00), signalering en taakverdeling."""
from datetime import timedelta

from sqlalchemy.orm import Session

from .. import llm
from ..core import local_now, log, notify, post_chat, set_agent_status, today
from ..models import (AgentTask, Approval, Briefing, Complaint, Employee, Location, Quote, ServiceTicket, Shift)
from . import finance, hr, planning, projects, quality, quotes
from .documents import eur


def _dispatch(db: Session, agent: str, title: str, priority: str = "normaal", due=None, desc: str = "",
              action: str | None = None, params: dict | None = None) -> bool:
    exists = db.query(AgentTask).filter(AgentTask.agent_key == agent, AgentTask.title == title,
                                        AgentTask.status.in_(["open", "bezig", "wachtend"])).first()
    if exists:
        return False
    db.add(AgentTask(agent_key=agent, title=title, priority=priority, due_date=due, description=desc,
                     assigned_by="directie", action=action, params=params))
    return True


def run_briefing(db: Session, actor: str = "directie") -> Briefing:
    set_agent_status(db, "directie", "bezig", "Managementoverzicht opstellen", 10)
    t = today()
    week_end = t + timedelta(days=6)
    data: dict = {}

    # Openstaande taken en deadlines
    open_tasks = db.query(AgentTask).filter(AgentTask.status.in_(["open", "bezig", "wachtend"])).all()
    overdue = [x for x in open_tasks if x.due_date and x.due_date < t]
    data["taken"] = {"open": len(open_tasks), "te_laat": [{"id": x.id, "titel": x.title, "agent": x.agent_key} for x in overdue]}
    data["goedkeuringen"] = db.query(Approval).filter_by(status="in_afwachting").count()

    # Planning
    issues = planning.conflicts(db, t, week_end)
    unassigned = [i for i in issues if i["type"] == "geen_medewerker"]
    data["planning"] = {"diensten_vandaag": db.query(Shift).filter(Shift.date == t, Shift.status != "geannuleerd").count(),
                        "conflicten": len(issues), "zonder_medewerker": len(unassigned),
                        "concept_diensten": db.query(Shift).filter(Shift.date >= t, Shift.date <= week_end,
                                                                   Shift.status == "concept").count()}
    set_agent_status(db, "directie", "bezig", "Managementoverzicht opstellen", 35)

    # HR
    absences = hr.absences_overview(db, t)
    data["hr"] = {"afwezig_vandaag": [{"naam": a["name"], "type": a["type"]} for a in absences
                                      if a["start_date"] <= t.isoformat()],
                  "contracten_aflopend": hr.expiring_contracts(db, 60),
                  "ontbrekende_uren": len(hr.missing_timesheets(db, t - timedelta(days=7), t - timedelta(days=1)))}

    # Klanten, kwaliteit, offertes
    data["klantenservice"] = {"nieuw": db.query(ServiceTicket).filter(ServiceTicket.status.in_(["nieuw", "concept_klaar"])).count(),
                              "spoed": db.query(ServiceTicket).filter(ServiceTicket.category == "spoed",
                                                                      ServiceTicket.status != "gesloten",
                                                                      ServiceTicket.status != "beantwoord").count()}
    data["kwaliteit"] = {"open_klachten": db.query(Complaint).filter(Complaint.status != "opgelost").count(),
                         "hercontroles_vandaag": len(quality.due_rechecks(db)),
                         "terugkerend": quality.recurring_problems(db)}
    fu = quotes.follow_ups(db)
    data["offertes"] = {"wacht_op_goedkeuring": db.query(Quote).filter_by(status="wacht_op_goedkeuring").count(),
                        "opvolgen": [f["number"] for f in fu if f["actie"] == "opvolgen"],
                        "btw": quotes.check_vat(db)["status"]}
    set_agent_status(db, "directie", "bezig", "Managementoverzicht opstellen", 65)

    # Financieel
    fin = finance.overview(db)
    data["financieel"] = {"totaal_open": fin["totaal_open"], "ouderdom": fin["ouderdom"],
                          "vervallen": sum(1 for f in fin["facturen"] if f["dagen_vervallen"] > 0)}
    cc = projects.contract_check(db)
    data["projecten"] = {"afwijkend": [c for c in cc if c["status"] != "ok"],
                         "contract_loopt_af": [c["location"] for c in cc if c["contract_loopt_af"]]}

    # Taken verdelen
    dispatched = 0
    if unassigned:
        dispatched += _dispatch(db, "planner", f"Vervanging zoeken voor {len(unassigned)} dienst(en) zonder medewerker", "hoog", t,
                                "\n".join(u["tekst"] for u in unassigned[:20]), action="vervanging")
    if data["planning"]["concept_diensten"]:
        dispatched += _dispatch(db, "planner", "Conceptrooster komende week ter goedkeuring aanbieden", "normaal", t,
                                action="weekplanning", params={"start": t.isoformat()})
    for c in data["hr"]["contracten_aflopend"]:
        dispatched += _dispatch(db, "hr", f"Contract {c['name']} loopt af op {c['contract_end']}: verlenging voorbereiden",
                                "hoog" if c["dagen_resterend"] < 30 else "normaal")
    if data["hr"]["ontbrekende_uren"]:
        dispatched += _dispatch(db, "hr", f"{data['hr']['ontbrekende_uren']} ontbrekende urenregistraties nabellen", "normaal", t,
                                action="uren_opvragen")
    for n in data["offertes"]["opvolgen"]:
        dispatched += _dispatch(db, "offerte", f"Offerte {n} opvolgen", "normaal", t, action="offerte_opvolgen", params={"nummer": n})
    if data["financieel"]["vervallen"]:
        dispatched += _dispatch(db, "debiteuren", f"{data['financieel']['vervallen']} vervallen facturen: herinneringen voorbereiden", "normaal", t,
                                action="herinneringen")
    for r in data["kwaliteit"]["terugkerend"]:
        dispatched += _dispatch(db, "kwaliteit", f"Terugkerend probleem {r['categorie']} bij {r['location']} aanpakken", "hoog")
    for c in data["projecten"]["afwijkend"][:10]:
        dispatched += _dispatch(db, "projectmanager", f"Uren {c['location']}: gepland {c['gepland']} vs contract {c['contracturen']}")
    if data["offertes"]["btw"] != "ok":
        dispatched += _dispatch(db, "offerte", "Btw-tarieven controleren en datum bijwerken")
    db.commit()
    data["taken_verdeeld"] = dispatched

    # Rapport opstellen
    L = [f"# Managementoverzicht {planning.DAGEN[t.weekday()]} {t:%d-%m-%Y}", "",
         "## Vandaag",
         f"- {data['planning']['diensten_vandaag']} diensten gepland, {len(data['hr']['afwezig_vandaag'])} medewerker(s) afwezig",
         f"- {data['goedkeuringen']} actie(s) wachten op uw goedkeuring",
         f"- {data['klantenservice']['nieuw']} klantmelding(en) open, waarvan {data['klantenservice']['spoed']} spoed",
         "", "## Aandachtspunten"]
    attn = []
    if unassigned:
        attn.append(f"⚠️ {len(unassigned)} dienst(en) deze week zonder medewerker")
    if issues and len(issues) > len(unassigned):
        attn.append(f"⚠️ {len(issues) - len(unassigned)} planningsconflict(en) (dubbel, reistijd, contracturen)")
    if data["hr"]["contracten_aflopend"]:
        attn.append("📄 Aflopende contracten: " + ", ".join(f"{c['name']} ({c['contract_end']})" for c in data["hr"]["contracten_aflopend"]))
    if data["hr"]["ontbrekende_uren"]:
        attn.append(f"⏱️ {data['hr']['ontbrekende_uren']} ontbrekende urenregistratie(s) vorige week")
    if data["kwaliteit"]["open_klachten"]:
        attn.append(f"🧽 {data['kwaliteit']['open_klachten']} open klacht(en), {data['kwaliteit']['hercontroles_vandaag']} hercontrole(s) vandaag")
    for r in data["kwaliteit"]["terugkerend"]:
        attn.append(f"🔁 Terugkerend: {r['categorie']} bij {r['location']} ({r['aantal']}x)")
    if data["financieel"]["vervallen"]:
        attn.append(f"💶 {data['financieel']['vervallen']} vervallen factu(u)r(en), totaal open {eur(data['financieel']['totaal_open'])}")
    if data["offertes"]["opvolgen"]:
        attn.append("📨 Offertes opvolgen: " + ", ".join(data["offertes"]["opvolgen"]))
    if data["projecten"]["contract_loopt_af"]:
        attn.append("📅 Klantcontract loopt binnen 90 dagen af: " + ", ".join(data["projecten"]["contract_loopt_af"]))
    if data["offertes"]["btw"] != "ok":
        attn.append("🧾 Btw-tarieven moeten opnieuw gecontroleerd worden")
    if overdue:
        attn.append(f"⏰ {len(overdue)} taak/taken over de deadline")
    L += attn or ["Geen bijzonderheden. 👍"]
    L += ["", "## Taakverdeling", f"{dispatched} nieuwe taak/taken verdeeld onder de AI-medewerkers.", "",
          "## Financieel", f"Openstaand: {eur(fin['totaal_open'])} (1-30 d: {eur(fin['ouderdom']['1-30'])}, "
          f"31-60 d: {eur(fin['ouderdom']['31-60'])}, 60+ d: {eur(fin['ouderdom']['60+'])})"]
    content = "\n".join(L)
    ai = llm.try_complete(db, "directie", "Je bent de directieassistent van Clean Schoonmaakbedrijf. Vat het overzicht "
                          "samen in maximaal 5 zinnen met de 3 belangrijkste acties voor de directeur. Verzin niets.",
                          content, purpose="briefing", max_tokens=400)
    if ai:
        content = content.replace("## Vandaag", f"## Samenvatting\n{ai}\n\n## Vandaag", 1)
    b = Briefing(date=t, content=content, data=data)
    db.add(b)
    db.commit()
    post_chat(db, "agent:directie", "directie", content, {"briefing_id": b.id})
    post_chat(db, "groep", "directie", f"Goedemorgen! Het managementoverzicht van vandaag staat klaar; "
              f"{dispatched} taak/taken verdeeld.")
    notify(db, "Managementoverzicht van vandaag staat klaar", f"{len(attn)} aandachtspunt(en)", "info", "/", "directie")
    set_agent_status(db, "directie", "gereed", "Managementoverzicht gereed", 100)
    log(db, actor, "briefing_gemaakt", "briefing", b.id, {"aandachtspunten": len(attn), "taken": dispatched})
    return b
