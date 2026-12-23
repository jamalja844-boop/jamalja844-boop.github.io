"""AI-team: laat de AI-medewerkers zelfstandig samenwerken aan een doel.

Verloop van een taak:
  open -> bezig (uitvoeren + controle door een andere medewerker) -> wachtend (op goedkeuring, op informatie of op Codex/Ollama)
       -> gereed | afgewezen | mislukt | geannuleerd
De directieassistent (Eva) splitst een doel in taken, bewaakt de volgorde en rapporteert als alles klaar is.

Grenzen, afgedwongen in code:
- het team maakt alleen concepten en goedkeuringsverzoeken (zie team_actions);
- geen betaalde API's: llm.ALLEEN_GRATIS staat aan zolang het team werkt;
- zelfstandig nieuw werk oppakken gebeurt alleen als de directeur dat heeft aangezet (instelling ai_team.autonoom).
"""
import re
import threading
from datetime import timedelta

from sqlalchemy.orm import Session

from .. import agents, llm
from ..core import get_setting, log, notify, post_chat, set_agent_status, today
from ..models import AgentTask, AiCommand, Approval, ServiceTicket, User, Workflow, now
from .team_actions import ACTIES, VraagDirecteur

MAX_POGINGEN = 3
VASTGELOPEN_MIN = 10
EIND = ("gereed", "afgewezen", "mislukt", "geannuleerd")
STEDEN = ["Zeist", "Utrecht", "Bilthoven", "De Bilt", "Driebergen", "Doorn", "Soest", "Amersfoort", "Nieuwegein", "Houten", "Bunnik"]
_lock = threading.Lock()


# ------------------------------------------------------------------ doel -> taken
def plan(tekst: str) -> dict:
    """Vertaalt een opdracht naar taken. Vaste regels, dus voorspelbaar en zonder taalmodel."""
    low = tekst.lower()

    def heeft(*w):
        return any(x in low for x in w)

    stappen: list[dict] = []

    def stap(action, params=None, na=None):
        if not any(s["action"] == action for s in stappen):
            stappen.append({"action": action, "params": params or {}, "na": na or []})
        return next(i for i, s in enumerate(stappen) if s["action"] == action)

    t = today()
    maand = t if heeft("deze maand", "huidige maand") else t.replace(day=1) - timedelta(days=1)
    periode = {"jaar": maand.year, "maand": maand.month}
    if heeft("dagstart", "werkdag starten", "start de dag"):
        for a in ("herinneringen", "vervanging", "uren_opvragen", "offerte_opvolgen", "contracten"):
            stap(a)
    if heeft("maandafsluiting", "maand afsluiten", "sluit de maand", "facturen van", "facturen maken", "facturen klaar", "factureer"):
        stap("facturen", periode, [stap("uren_controleren", periode)])
    elif heeft("uren controleren", "controleer de uren", "controleer uren"):
        stap("uren_controleren", periode)
    if heeft("rooster", "planning", "inplannen"):
        start = t - timedelta(days=t.weekday()) + timedelta(days=0 if heeft("deze week") else 7)
        stap("weekplanning", {"start": start.isoformat()})
    if heeft("vervanging", "open diensten", "zonder medewerker"):
        stap("vervanging")
    if heeft("herinnering", "aanmaning", "openstaande factu", "debiteur"):
        stap("herinneringen")
    if heeft("ontbrekende uren", "uren opvragen", "uren nog niet"):
        stap("uren_opvragen")
    if heeft("offerte"):
        stap(*(("offerte_opvolgen", {}) if heeft("opvolg") or re.search(r"\bvolg\b.*\bop\b", low) else ("offerte", {"tekst": tekst})))
    if heeft("marketing", "social", "instagram", "facebook", "linkedin", "berichten voor"):
        stap("social", {"aantal": 3})
    if heeft("seo", "webpagina", "landingspagina", "marketingweek"):
        stap("seo", {"plaats": next((s for s in STEDEN if s.lower() in low), "Zeist"),
                     "dienst": next((d for d in ("glasbewassing", "vloeronderhoud", "sanitairreiniging") if d in low), "kantoorschoonmaak")})
    if heeft("contract") and heeft("aflop", "lopen af", "loopt af", "verleng"):
        stap("contracten")
    if not stappen:
        stappen = [{"action": "vrij", "params": {"tekst": tekst, "agent": agents.route_group(tekst)[0]}, "na": []}]
    for s in stappen:
        a = ACTIES.get(s["action"])
        s["titel"] = a.titel if a else tekst[:200]
        s["agent"] = a.agent if a else s["params"]["agent"]
        s["controleur"] = a.controleur if a else ("projectmanager" if s["params"]["agent"] == "directie" else "directie")
    return {"titel": tekst.strip()[:120], "stappen": stappen}


def _taak(wf_id: int | None, action: str, params: dict, title: str | None = None, na: list[int] | None = None,
          door: str = "directie", agent: str | None = None, controleur: str | None = None, prio: str = "normaal") -> AgentTask:
    a = ACTIES.get(action)
    return AgentTask(workflow_id=wf_id, action=action, params=params, depends_on=na or [], assigned_by=door, priority=prio,
                     title=(title or a.titel)[:300], agent_key=agent or a.agent, reviewer=controleur or a.controleur)


def start_goal(db: Session, tekst: str, door: str) -> Workflow:
    p = plan(tekst)
    wf = Workflow(type="team", title=p["titel"], goal=tekst, created_by=door, steps=[])
    db.add(wf)
    db.flush()
    ids: list[int] = []
    for s in p["stappen"]:
        t = _taak(wf.id, s["action"], s["params"], s["titel"], [ids[i] for i in s["na"]], agent=s["agent"], controleur=s["controleur"])
        db.add(t)
        db.flush()
        ids.append(t.id)
    _sync(db, wf)
    log(db, door, "teamdoel_gestart", "workflow", wf.id, {"taken": len(ids)})
    namen = ", ".join(dict.fromkeys(agents.BY_KEY[s["agent"]]["name"] for s in p["stappen"]))
    post_chat(db, "groep", "directie", f"Nieuw doel: {tekst[:200]}\nVerdeeld in {len(ids)} taak/taken voor {namen}.")
    return wf


# ------------------------------------------------------------------ uitvoering
def _taken(db: Session, wf: Workflow) -> list[AgentTask]:
    return db.query(AgentTask).filter_by(workflow_id=wf.id).order_by(AgentTask.id).all()


def _sync(db: Session, wf: Workflow) -> None:
    """Stappen van de workflow gelijk houden met de taken (voor dashboard en takenoverzicht) en afronden als alles klaar is."""
    ts = _taken(db, wf)
    wf.steps = [{"agent": t.agent_key, "titel": t.title, "status": t.status, "resultaat": (t.error or (t.result or {}).get("tekst") or "")[:300],
                 "data": {"task_id": t.id, **({"approval_id": t.approval_ids[0]} if t.approval_ids else {})}} for t in ts]
    lopend = [i for i, t in enumerate(ts) if t.status not in EIND]
    wf.current_step = lopend[0] if lopend else max(len(ts) - 1, 0)
    was_klaar = wf.status in EIND
    if lopend:
        wf.status = "wachtend" if all(ts[i].status == "wachtend" or ts[i].depends_on for i in lopend) and any(
            ts[i].status == "wachtend" for i in lopend) else "bezig"
        if was_klaar:
            wf.summary = None
    elif not was_klaar and ts:
        wf.status = "mislukt" if any(t.status == "mislukt" for t in ts) else "geannuleerd" if all(
            t.status == "geannuleerd" for t in ts) else "gereed"
        n = {s: sum(t.status == s for t in ts) for s in EIND}
        wf.summary = (f"{n['gereed']} van {len(ts)} taken afgerond" + "".join(
            f", {n[s]} {s}" for s in EIND[1:] if n[s]) + ".\n" + "\n".join(
            f"- {agents.BY_KEY[t.agent_key]['name']}: {t.title} → {t.status}. {(t.error or (t.result or {}).get('tekst') or '').splitlines()[0][:220] if (t.error or (t.result or {}).get('tekst')) else ''}" for t in ts))
        post_chat(db, "groep", "directie", f"Doel afgerond: {wf.title}\n{wf.summary}", commit=False)
        notify(db, f"Doel {'niet volledig gelukt' if wf.status == 'mislukt' else 'afgerond'}: {wf.title}", wf.summary[:300],
               "waarschuwing" if wf.status == "mislukt" else "info", f"/commandocentrum?doel={wf.id}", "directie", commit=False)
    db.commit()


def _zet(db: Session, t: AgentTask, status: str, tekst: str | None = None, fout: str | None = None) -> None:
    t.status, t.error = status, fout
    t.progress = 100 if status in EIND else 70 if status == "wachtend" else 30 if status == "bezig" else 0
    if tekst is not None:
        t.result = {**(t.result or {}), "tekst": tekst}
    set_agent_status(db, t.agent_key, {"bezig": "bezig", "wachtend": "wachtend"}.get(status, "beschikbaar"),
                     t.title if status in ("bezig", "wachtend") else None, t.progress if status in ("bezig", "wachtend") else 0, commit=False)
    db.commit()
    if t.workflow_id:
        _sync(db, db.get(Workflow, t.workflow_id))


def _controle(db: Session, t: AgentTask, a, r: dict) -> tuple[dict, list[str]]:
    """Een andere medewerker controleert; de uitvoerder krijgt één kans om te herstellen."""
    rondes = []
    problemen = a.controleren(db, r) if a.controleren and not r.get("klaar") else []
    rondes.append({"akkoord": not problemen, "punten": problemen})
    if problemen and a.herstellen:
        namen = agents.BY_KEY[a.controleur]["name"], agents.BY_KEY[a.agent]["name"]
        post_chat(db, "groep", a.controleur, f"@{namen[1]} teruggestuurd: {t.title}. {'; '.join(problemen)}", commit=False)
        r = a.herstellen(db, r, problemen)
        problemen = a.controleren(db, r) if not r.get("klaar") else []
        rondes.append({"akkoord": not problemen, "punten": problemen})
        if not problemen:
            post_chat(db, "groep", a.controleur, f"@{namen[1]} hersteld en akkoord: {t.title}.", commit=False)
    t.review = {"door": t.reviewer, "akkoord": not problemen, "rondes": rondes}
    return r, problemen


def _voer_uit(db: Session, t: AgentTask) -> None:
    set_agent_status(db, t.agent_key, "bezig", t.title, 30)
    if t.action == "vrij":
        return _vrije_opdracht(db, t)
    a = ACTIES[t.action]
    r = a.voorbereiden(db, t.params or {})
    r, problemen = _controle(db, t, a, r)
    vervolg = r.pop("vervolg", [])
    t.result = r
    db.commit()
    if problemen:
        naam = agents.BY_KEY[t.reviewer]["name"]
        raise VraagDirecteur(f"{naam} keurt het resultaat af: {'; '.join(problemen)}. Beoordeel dit zelf.")
    ids = a.aanbieden(db, r) if a.aanbieden and not r.get("klaar") else []
    for v in vervolg:  # het werk doorgeven aan de volgende medewerker
        if not db.query(AgentTask).filter(AgentTask.workflow_id == t.workflow_id, AgentTask.action == v["action"]).count():
            nt = _taak(t.workflow_id, v["action"], v["params"], door=t.agent_key, prio=t.priority)
            db.add(nt)
            post_chat(db, "groep", t.agent_key, f"@{agents.BY_KEY[nt.agent_key]['name']} wil jij dit oppakken? {nt.title}.", commit=False)
    t.approval_ids = ids
    _zet(db, t, "wachtend" if ids else "gereed")
    log(db, t.agent_key, "teamtaak_ter_goedkeuring" if ids else "teamtaak_gereed", "task", t.id, {"actie": t.action, "controle": t.reviewer})


def _opdrachtgever(db: Session, wf: Workflow | None) -> str:
    """Rechten van een opdracht volgen een gebruiker. Doelen via MCP komen van een sleutel van de directeur."""
    if wf and "@" in (wf.created_by or ""):
        return wf.created_by
    return db.query(User).filter_by(role="directeur").order_by(User.id).first().email


def _vrije_opdracht(db: Session, t: AgentTask) -> None:
    from ..routers.ai import ai_settings, provider_for
    provider = provider_for(db, t.agent_key)
    tekst = "\n".join(x for x in (t.params["tekst"], t.params.get("aanvulling")) if x)
    if provider == "intern":
        antwoord = agents.HANDLERS[t.agent_key](db, tekst.lower())
        if antwoord is None:
            raise VraagDirecteur("Deze opdracht past niet bij een vaste werkwijze. Omschrijf hem anders, zet deze medewerker op Codex of "
                                 "Ollama bij AI-koppelingen, of laat Claude/Codex hem via MCP oppakken.")
        t.review = {"door": t.reviewer, "akkoord": True, "rondes": [{"akkoord": True, "punten": []}]}
        return _zet(db, t, "gereed", antwoord)
    # Eigen abonnement (Codex met ChatGPT) of lokaal model: via de bestaande beveiligde wachtrij naar de pc.
    wf = db.get(Workflow, t.workflow_id) if t.workflow_id else None
    c = AiCommand(idempotency_key=f"team-{t.id}-{t.attempts}", text=tekst, agent_key=t.agent_key, provider=provider,
                  model=ai_settings(db)[f"{provider}_model"] or None, source="ai-team", created_by=_opdrachtgever(db, wf))
    db.add(c)
    db.flush()
    t.params = {**t.params, "command_id": c.id}
    _zet(db, t, "wachtend", f"In de wachtrij voor {'Codex' if provider == 'codex' else 'Ollama'} op uw pc.")


def _fout(db: Session, tid: int, e: Exception) -> None:
    db.rollback()
    t = db.get(AgentTask, tid)
    if isinstance(e, VraagDirecteur):
        t.approval_ids = []
        _zet(db, t, "wachtend", fout=str(e))
        notify(db, f"{agents.BY_KEY[t.agent_key]['name']} heeft u nodig: {t.title}", str(e)[:300], "waarschuwing", "/commandocentrum", t.agent_key)
        return
    log(db, t.agent_key, "teamtaak_fout", "task", t.id, {"poging": t.attempts, "fout": str(e)[:300]}, level="fout")
    if t.attempts < MAX_POGINGEN:
        t.run_after = now() + timedelta(minutes=t.attempts)
        return _zet(db, t, "open", fout=f"Poging {t.attempts} mislukt, wordt opnieuw geprobeerd: {str(e)[:300]}")
    _zet(db, t, "mislukt", fout=str(e)[:500])
    notify(db, f"Taak mislukt na {MAX_POGINGEN} pogingen: {t.title}", str(e)[:300], "kritiek", "/commandocentrum", "it")


def _pak(db: Session) -> AgentTask | None:
    """Volgende uitvoerbare taak claimen. De voorwaardelijke UPDATE voorkomt dubbele uitvoering."""
    rang = {"spoed": 0, "hoog": 1, "normaal": 2, "laag": 3}
    rows = db.query(AgentTask).filter(AgentTask.status == "open", AgentTask.action.isnot(None)).order_by(AgentTask.id).all()
    for t in sorted(rows, key=lambda x: rang.get(x.priority, 2)):
        if t.run_after and t.run_after > now():
            continue
        if not t.workflow_id and not autonoom(db):
            continue
        deps = [db.get(AgentTask, i) for i in t.depends_on or []]
        kapot = next((x for x in deps if x is None or x.status in EIND[1:]), None)
        if kapot or None in deps:
            _zet(db, t, "geannuleerd", fout=f"Niet uitgevoerd: '{kapot.title if kapot else 'vorige taak'}' is {kapot.status if kapot else 'verdwenen'}.")
            continue
        if any(x.status != "gereed" for x in deps):
            continue
        n = db.query(AgentTask).filter(AgentTask.id == t.id, AgentTask.status == "open").update(
            {"status": "bezig", "attempts": AgentTask.attempts + 1, "error": None, "progress": 30, "updated_at": now()},
            synchronize_session=False)
        db.commit()
        if n:
            db.refresh(t)
            return t
    return None


def _wachtenden(db: Session) -> None:
    for t in db.query(AgentTask).filter(AgentTask.status == "wachtend", AgentTask.action.isnot(None)).all():
        if t.approval_ids:
            aps = [db.get(Approval, i) for i in t.approval_ids]
            st = [a.status for a in aps if a]
            if any(s in ("in_afwachting", "goedgekeurd") for s in st):
                continue
            besluit = {"uitgevoerd": st.count("uitgevoerd"), "afgewezen": st.count("afgewezen"), "mislukt": st.count("mislukt")}
            t.result = {**(t.result or {}), "besluit": besluit}
            if besluit["mislukt"]:
                fouten = "; ".join((a.result or {}).get("fout", "") for a in aps if a and a.status == "mislukt")
                _zet(db, t, "mislukt", fout=f"Goedgekeurd, maar uitvoeren mislukte: {fouten[:400]}")
            else:
                _zet(db, t, "gereed" if besluit["uitgevoerd"] else "afgewezen")
        elif t.action == "vrij" and (t.params or {}).get("command_id"):
            c = db.get(AiCommand, t.params["command_id"])
            if c and c.status == "gereed":
                lever_op(db, t, c.result or "", [x["fout"] or x["functie"] for x in c.tool_calls or [] if not x.get("ok")])
            elif c is None or c.status in ("mislukt", "onderbroken", "geannuleerd"):
                _zet(db, t, "mislukt", fout=(c and c.error) or "De opdracht op de pc is niet uitgevoerd.")


def lever_op(db: Session, t: AgentTask, tekst: str, fouten: list[str]) -> None:
    """Resultaat van Codex, Claude of Ollama ontvangen en controleren."""
    punten = [f"Functie mislukt: {f}" for f in fouten] + ([] if len(tekst.strip()) > 10 else ["Leeg of te kort resultaat"])
    t.review = {"door": t.reviewer, "akkoord": not punten, "rondes": [{"akkoord": not punten, "punten": punten}]}
    t.params = {k: v for k, v in t.params.items() if k != "command_id"}
    _zet(db, t, "wachtend" if punten else "gereed", tekst, "Controle niet akkoord: " + "; ".join(punten) if punten else None)


def _herstel_vastgelopen(db: Session) -> None:
    grens = now() - timedelta(minutes=VASTGELOPEN_MIN)
    for t in db.query(AgentTask).filter(AgentTask.status == "bezig", AgentTask.action.isnot(None), AgentTask.updated_at < grens).all():
        _zet(db, t, "mislukt", fout="Onderbroken tijdens het uitvoeren (programma gestopt). Controleer wat al klaarstaat en kies Opnieuw.")


def autonoom(db: Session) -> bool:
    return bool(get_setting(db, "ai_team")["autonoom"])


def _nieuw_werk(db: Session) -> None:
    """Zelfstandig nieuwe klantberichten oppakken. Ieder bericht krijgt één doel."""
    bekend = {(t.params or {}).get("ticket_id") for t in db.query(AgentTask).filter_by(action="klant_antwoord").all()}
    # wat u zelf al heeft beoordeeld of wat ouder is dan een week, wordt niet opnieuw opgepakt
    bekend |= {a.payload.get("ticket_id") for a in db.query(Approval).filter(Approval.action_type.in_(["email_send", "whatsapp_send"])).all()}
    for k in db.query(ServiceTicket).filter(ServiceTicket.status.in_(["nieuw", "concept_klaar"]),
                                            ServiceTicket.created_at >= now() - timedelta(days=7)).order_by(ServiceTicket.id).all():
        if k.id in bekend:
            continue
        wie = k.from_name or k.from_email or k.from_phone or "onbekend"
        wf = Workflow(type="team", title=f"{k.category.capitalize()} van {wie}: {k.subject}"[:300], goal=f"Klantbericht #{k.id} afhandelen",
                      created_by="ai-team", entity="ticket", entity_id=k.id, steps=[])
        db.add(wf)
        db.flush()
        db.add(_taak(wf.id, "klant_antwoord", {"ticket_id": k.id}, prio={"spoed": "spoed", "hoog": "hoog"}.get(k.priority, "normaal")))
        db.commit()
        _sync(db, wf)
        log(db, "directie", "klantbericht_opgepakt", "ticket", k.id)


def tick(db: Session, maximum: int = 40) -> int:
    """Eén werkronde. Draait elke minuut en direct na een nieuw doel of besluit. Geeft het aantal uitgevoerde taken."""
    if not _lock.acquire(blocking=False):
        return 0
    gratis = llm.ALLEEN_GRATIS.set(True)
    n = 0
    try:
        _herstel_vastgelopen(db)
        _wachtenden(db)
        if autonoom(db):
            _nieuw_werk(db)
        while n < maximum and (t := _pak(db)):
            tid = t.id
            n += 1
            try:
                _voer_uit(db, t)
            except Exception as e:  # noqa: BLE001 - één taak mag het team niet stilleggen
                _fout(db, tid, e)
        return n
    finally:
        llm.ALLEEN_GRATIS.reset(gratis)
        _lock.release()


# ------------------------------------------------------------------ ingrijpen door de directeur
def opnieuw(db: Session, t: AgentTask, aanvulling: str | None = None) -> None:
    if t.status not in ("mislukt", "afgewezen", "geannuleerd") and not (t.status == "wachtend" and not t.approval_ids):
        raise ValueError("Deze taak kan nu niet opnieuw worden gestart")
    if (t.params or {}).get("command_id"):
        raise ValueError("Deze opdracht staat nog in de wachtrij van uw pc")
    if aanvulling:
        t.params = {**(t.params or {}), "aanvulling": " ".join(x for x in ((t.params or {}).get("aanvulling"), aanvulling) if x)}
    t.attempts, t.run_after, t.approval_ids, t.review = 0, None, [], None
    _zet(db, t, "open")
    # taken die door deze taak waren vervallen, doen weer mee
    for d in db.query(AgentTask).filter_by(workflow_id=t.workflow_id, status="geannuleerd").all() if t.workflow_id else []:
        if t.id in (d.depends_on or []):
            _zet(db, d, "open")


def annuleer(db: Session, wf: Workflow, door: str) -> None:
    """Stopt een doel. Al aangevraagde goedkeuringen blijven staan: daarover beslist de directeur apart."""
    for t in _taken(db, wf):
        if t.status not in EIND and t.status != "bezig":
            if c := db.get(AiCommand, (t.params or {}).get("command_id") or 0):
                if c.status == "in_wachtrij":
                    c.status, c.finished_at = "geannuleerd", now()
            _zet(db, t, "geannuleerd", fout="Gestopt door de directeur")
    log(db, door, "teamdoel_gestopt", "workflow", wf.id)


def taak_dict(t: AgentTask) -> dict:
    a = agents.BY_KEY[t.agent_key]
    r = agents.BY_KEY.get(t.reviewer or "")
    return {**t.to_dict(), "agent": {"naam": a["name"], "titel": a["title"], "kleur": a["color"]}, "controleur": r and r["name"],
            "wacht_op": None if t.status != "wachtend" else "goedkeuring" if t.approval_ids else
            "pc" if (t.params or {}).get("command_id") else "u"}


def overzicht(db: Session) -> dict:
    wfs = db.query(Workflow).filter_by(type="team").order_by(Workflow.id.desc()).limit(40).all()
    ids = [w.id for w in wfs]
    per: dict[int, list] = {}
    # openstaande taken van oudere doelen en losse dagtaken blijven zichtbaar
    q = db.query(AgentTask).filter(AgentTask.action.isnot(None))
    los = q.filter(AgentTask.workflow_id.is_(None)).order_by(AgentTask.id.desc()).limit(40).all()
    for t in q.filter(AgentTask.workflow_id.in_(ids)).order_by(AgentTask.id).all():
        per.setdefault(t.workflow_id, []).append(taak_dict(t))
    alle = q.filter(AgentTask.status.notin_(EIND[:1] + EIND[3:])).all()
    aps = db.query(Approval).filter_by(status="in_afwachting").order_by(Approval.id.desc()).all()
    begin = now() - timedelta(days=7)
    klaar = q.filter(AgentTask.updated_at >= begin, AgentTask.status == "gereed").all()
    return {
        "autonoom": autonoom(db),
        "namen": {a["key"]: a["name"] for a in agents.AGENTS},
        "tellers": {"bezig": sum(t.status in ("bezig", "open") for t in alle),
                    "wacht_op_u": len([t for t in alle if t.status == "wachtend" and not t.approval_ids and not (t.params or {}).get("command_id")]),
                    "goedkeuringen": len(aps), "fouten": sum(t.status == "mislukt" for t in alle), "gereed_7_dagen": len(klaar),
                    "hersteld_7_dagen": sum(len((t.review or {}).get("rondes") or []) > 1 for t in klaar)},
        "doelen": [{**w.to_dict(exclude=("steps",)), "taken": per.get(w.id, [])} for w in wfs],
        "dagtaken": [taak_dict(t) for t in los],
        "aandacht": [taak_dict(t) for t in sorted(alle, key=lambda x: -x.id) if t.status == "mislukt" or (
            t.status == "wachtend" and not t.approval_ids and not (t.params or {}).get("command_id"))],
        "goedkeuringen": [a.to_dict() for a in aps[:30]],
    }
