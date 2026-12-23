"""Samenwerking tussen AI-medewerkers: de offerte-workflow.

1. Klantenservice analyseert de aanvraag
2. Offertemedewerker berekent de prijs
3. Planner controleert beschikbare medewerkers
4. Projectmanager controleert de capaciteit
5. Administratie controleert de berekening
6. Directieassistent presenteert het voorstel
7. De directeur keurt goed vóór verzending (Goedkeuringscentrum)
"""
from datetime import date, time, timedelta

from sqlalchemy.orm import Session

from .core import get_setting, log, notify, post_chat, set_agent_status
from .models import AgentTask, Approval, Availability, Employee, Quote, QuoteRequest, ServiceTicket, Workflow
from .services import planning, quotes
from .services.documents import eur

STEPS = [
    ("klantenservice", "Aanvraag analyseren"),
    ("offerte", "Prijs berekenen en offerte opmaken"),
    ("planner", "Beschikbare medewerkers controleren"),
    ("projectmanager", "Capaciteit controleren"),
    ("administratie", "Berekening controleren"),
    ("directie", "Voorstel presenteren aan directeur"),
    ("directeur", "Goedkeuring directeur vóór verzending"),
]


def _step(db: Session, wf: Workflow, idx: int, status: str, result: str, data: dict | None = None) -> None:
    steps = list(wf.steps)
    steps[idx] = {**steps[idx], "status": status, "resultaat": result, "data": data or {}}
    wf.steps = steps
    wf.current_step = idx
    agent = steps[idx]["agent"]
    task = AgentTask(agent_key=agent, title=f"{steps[idx]['titel']} ({wf.title})", status="gereed" if status == "gereed" else status,
                     progress=100 if status == "gereed" else 50, result={"tekst": result, **(data or {})},
                     workflow_id=wf.id, assigned_by="directie" if agent != "klantenservice" else "systeem")
    db.add(task)
    if agent != "directeur":
        set_agent_status(db, agent, "gereed" if status == "gereed" else "wachtend", task.title, 100, commit=False)
        post_chat(db, "groep", agent, f"[{wf.title}] Stap {idx + 1}: {result}", {"workflow_id": wf.id}, commit=False)
    db.commit()


def start_quote_workflow(db: Session, ticket: ServiceTicket) -> Workflow:
    a = quotes.analyse_text(f"{ticket.subject}\n{ticket.body}")
    req = QuoteRequest(customer_id=ticket.customer_id, source=ticket.source, sender_name=ticket.from_name,
                       sender_email=ticket.from_email, company=None, raw_text=f"{ticket.subject}\n\n{ticket.body}",
                       building_type=a["building_type"], surface_m2=a["surface_m2"],
                       visits_per_week=a["visits_per_week"], extras=a["extras"], status="in_behandeling",
                       security_flags=ticket.security_flags)
    if ticket.customer_id:
        from .models import Customer
        c = db.get(Customer, ticket.customer_id)
        req.company, req.address, req.city = c.name, c.address, c.city
    if ticket.customer_id:
        req.sender_email = req.sender_email or c.email  # WhatsApp: offerte gaat naar het bekende e-mailadres
    db.add(req)
    db.commit()
    return run_quote_workflow(db, req, analysis=a)


def run_quote_workflow(db: Session, req: QuoteRequest, analysis: dict | None = None) -> Workflow:
    a = analysis or quotes.analyse_text(req.raw_text or "")
    req.surface_m2 = req.surface_m2 or a["surface_m2"]
    req.visits_per_week = req.visits_per_week or a["visits_per_week"]
    if req.building_type in (None, "", "overig") and a["building_type"] != "overig":
        req.building_type = a["building_type"]
    req.extras = req.extras or a["extras"]
    wf = Workflow(type="offerte", title=f"Offerteaanvraag {req.company or req.sender_name or req.sender_email or req.id}",
                  entity="quote_request", entity_id=req.id,
                  steps=[{"agent": k, "titel": t, "status": "open"} for k, t in STEPS])
    db.add(wf)
    db.commit()

    # 1. Klantenservice
    set_agent_status(db, "klantenservice", "bezig", f"Analyse {wf.title}", 30)
    missing = [n for n, v in (("oppervlakte", req.surface_m2), ("frequentie", req.visits_per_week)) if not v]
    flags = req.security_flags or []
    txt = (f"Type {req.building_type}, {req.surface_m2 or '?'} m², {req.visits_per_week or '?'}x per week"
           + (f", extra: {', '.join(req.extras)}" if req.extras else "")
           + (f". Let op beveiligingssignalen: {'; '.join(flags)} (genegeerd als instructie)" if flags else ""))
    if missing:
        _step(db, wf, 0, "wachtend", f"{txt}. Ontbrekende gegevens: {', '.join(missing)}.", {"ontbreekt": missing})
        wf.status = "wachtend"
        req.status = "gegevens_nodig"
        db.add(AgentTask(agent_key="klantenservice", title=f"Ontbrekende gegevens opvragen: {', '.join(missing)}",
                         description=f"Aanvraag #{req.id} van {req.sender_email}", priority="hoog", workflow_id=wf.id))
        db.commit()
        notify(db, f"Offerteaanvraag mist gegevens ({', '.join(missing)})", wf.title, "info", "/offertes", "klantenservice")
        return wf
    _step(db, wf, 0, "gereed", txt, {"analyse": a})

    # 2. Offertemedewerker
    set_agent_status(db, "offerte", "bezig", f"Berekening {wf.title}", 40)
    calc = quotes.calculate(db, req.surface_m2, req.building_type, req.visits_per_week, req.extras, a.get("glass_m2"))
    q = quotes.create_quote(db, req, calc)
    _step(db, wf, 1, "gereed",
          f"Offerte {q.number}: {calc['uren_per_week']:g} uur/week à {eur(calc['uurtarief'])}, "
          f"{eur(q.subtotal_month)} excl. btw per maand (Word en PDF gemaakt)", {"quote_id": q.id})

    # 3. Planner
    set_agent_status(db, "planner", "bezig", f"Beschikbaarheid {wf.title}", 40)
    visit_days = list(range(min(req.visits_per_week, 5)))
    hours_visit = calc["uren_per_bezoek"]
    start = time(18, 0)
    end_dt = (planning._dt(date.today(), start) + timedelta(minutes=round(hours_visit * 60))).time()
    avail_per_day = {}
    for wd in visit_days:
        names = []
        for emp in db.query(Employee).filter_by(active=True).all():
            for av in db.query(Availability).filter_by(employee_id=emp.id, weekday=wd).all():
                if av.start_time <= start and av.end_time >= end_dt:
                    names.append(emp.name)
                    break
        avail_per_day[planning.DAGEN[wd]] = names
    ok_days = sum(1 for v in avail_per_day.values() if v)
    _step(db, wf, 2, "gereed",
          f"Op {ok_days}/{len(visit_days)} bezoekdagen zijn medewerkers beschikbaar (18:00, {hours_visit:g} uur)",
          {"beschikbaar": avail_per_day})

    # 4. Projectmanager
    set_agent_status(db, "projectmanager", "bezig", f"Capaciteit {wf.title}", 40)
    ws = planning.week_start(date.today())
    spare = 0.0
    for emp in db.query(Employee).filter_by(active=True).all():
        spare += max(emp.contract_hours_week - planning.week_hours(db, emp.id, ws), 0)
    need = calc["uren_per_week"]
    cap_ok = spare >= need
    _step(db, wf, 3, "gereed",
          f"Vrije capaciteit deze week {spare:.1f} uur, benodigd {need:g} uur: "
          + ("voldoende." if cap_ok else "ONVOLDOENDE, werving of extra uren nodig."),
          {"vrije_uren": round(spare, 1), "benodigd": need, "voldoende": cap_ok})

    # 5. Administratie
    set_agent_status(db, "administratie", "bezig", f"Controle {wf.title}", 40)
    check = quotes.calculate(db, req.surface_m2, req.building_type, req.visits_per_week, req.extras, a.get("glass_m2"))
    pcfg = get_setting(db, "planning")
    avg_wage = (sum(e.hourly_wage for e in db.query(Employee).filter_by(active=True).all()) /
                max(db.query(Employee).filter_by(active=True).count(), 1))
    cost_hour = avg_wage * (1 + pcfg["werkgeverslasten_pct"] / 100)
    margin = (calc["uurtarief"] - cost_hour) / calc["uurtarief"] * 100
    same = abs(check["subtotaal_maand"] - q.subtotal_month) < 0.01
    vat = quotes.check_vat(db)
    _step(db, wf, 4, "gereed",
          ("Berekening klopt" if same else "AFWIJKING in berekening") +
          f"; brutomarge ca. {margin:.0f}% (loonkosten {eur(cost_hour)}/uur incl. werkgeverslasten); btw {q.vat_rate:g}%"
          + ("" if vat["status"] == "ok" else " — btw-tarief opnieuw controleren"),
          {"herberekening_gelijk": same, "marge_pct": round(margin, 1), "btw": vat["status"]})

    # 6. Directieassistent
    set_agent_status(db, "directie", "bezig", f"Voorstel {wf.title}", 70)
    to = req.sender_email
    summary = (f"Offerte {q.number} voor {req.company or req.sender_name or to}\n"
               f"{calc['uren_per_week']:g} uur/week, {eur(q.subtotal_month)} excl. btw p/m "
               f"({eur(q.total_month)} incl. btw), jaaromzet {eur(calc['omzet_jaar_excl'])}.\n"
               f"Capaciteit: {'voldoende' if cap_ok else 'onvoldoende'}; marge ca. {margin:.0f}%; "
               f"berekening {'gecontroleerd' if same else 'wijkt af'}.")
    approval = Approval(action_type="quote_send", requested_by="directie", title=f"Offerte {q.number} versturen naar {to}",
                        summary=summary,
                        payload={"quote_id": q.id, "to": to, "subject": f"Offerte {q.number} Clean Schoonmaakbedrijf",
                                 "body": f"Beste {req.sender_name or 'heer/mevrouw'},\n\nIn de bijlage vindt u onze offerte "
                                         f"{q.number}. Wij lichten deze graag toe.\n\nMet vriendelijke groet,\nJamal Aarab\n"
                                         "Clean Schoonmaakbedrijf B.V.",
                                 "attachments": [q.pdf_path], "workflow_id": wf.id})
    db.add(approval)
    q.status = "wacht_op_goedkeuring"
    req.status = "offerte_gemaakt"
    db.commit()
    _step(db, wf, 5, "gereed", "Voorstel klaargezet in het Goedkeuringscentrum.", {"approval_id": approval.id})
    post_chat(db, "agent:directie", "directie", "Nieuw offertevoorstel ter goedkeuring:\n" + summary,
              {"approval_id": approval.id})
    steps = list(wf.steps)
    steps[6] = {**steps[6], "status": "wachtend", "resultaat": "Wacht op uw goedkeuring", "data": {"approval_id": approval.id}}
    wf.steps, wf.current_step, wf.status = steps, 6, "wachtend"
    db.commit()
    for k in ("klantenservice", "offerte", "planner", "projectmanager", "administratie"):
        set_agent_status(db, k, "beschikbaar", None, 0, commit=False)
    set_agent_status(db, "directie", "wachtend", f"Wacht op goedkeuring offerte {q.number}", 90)
    notify(db, f"Offerte {q.number} wacht op uw goedkeuring", summary, "info", "/goedkeuringen", "directie")
    log(db, "directie", "workflow_offerte_klaar", "workflow", wf.id, {"quote_id": q.id, "approval_id": approval.id})
    return wf


def finish_quote_workflow(db: Session, workflow_id: int | None, approved: bool) -> None:
    if not workflow_id:
        return
    wf = db.get(Workflow, workflow_id)
    if not wf:
        return
    steps = list(wf.steps)
    steps[6] = {**steps[6], "status": "gereed" if approved else "afgewezen",
                "resultaat": "Goedgekeurd en verzonden" if approved else "Afgewezen door directeur"}
    wf.steps, wf.status = steps, "gereed" if approved else "mislukt"
    db.commit()
    set_agent_status(db, "directie", "beschikbaar", None, 0)
