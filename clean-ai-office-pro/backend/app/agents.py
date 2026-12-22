"""De twaalf AI-medewerkers: rollen, rechten en chatafhandeling.

Iedere agent heeft eigen scopes. Een agent kan alleen gegevens lezen/schrijven binnen zijn scopes;
de kennisbank wordt per scope gefilterd. Opdrachten uit chats worden uitgevoerd via echte functies
(database, documenten). Externe acties lopen altijd via het Goedkeuringscentrum.
"""
import re
from datetime import timedelta

from sqlalchemy.orm import Session

from . import llm
from .core import log, post_chat, set_agent_status, today
from .models import (Agent, AgentTask, Approval, ChatMessage, Complaint, Customer, Employee, Invoice, KnowledgeItem,
                     Location, Prospect, Quote, ServiceTicket, Shift)
from .services import admin, briefing, finance, hr, it, marketing, planning, projects, quality, quotes, sales, service
from .services.documents import eur

AGENTS = [
    {"key": "directie", "name": "Eva", "title": "AI Directieassistent", "color": "#13517C", "icon": "briefcase",
     "description": "Beheert uw dagelijkse werkzaamheden, maakt om 08:00 het managementoverzicht, signaleert problemen "
                    "en deadlines en verdeelt opdrachten onder de andere AI-medewerkers.",
     "permissions": ["*:lezen", "taken", "agenda", "algemeen"]},
    {"key": "planner", "name": "Pieter", "title": "AI Personeelsplanner", "color": "#1B6CA8", "icon": "calendar",
     "description": "Maakt dag- en weekplanningen met beschikbaarheid, reistijd en contracturen, controleert dubbele "
                    "afspraken, zoekt vervanging bij ziekte en maakt WhatsApp-berichten.",
     "permissions": ["planning", "personeel:basis", "klanten:lezen", "algemeen"]},
    {"key": "hr", "name": "Hanna", "title": "AI HR-medewerker", "color": "#7C3AED", "icon": "users",
     "description": "Beheert personeelsdossiers (beveiligd), verlof en ziekmeldingen zonder medische details, "
                    "aflopende contracten, gewerkte uren en meertalige werkinstructies.",
     "permissions": ["hr", "personeel:basis", "planning:lezen", "algemeen"]},
    {"key": "offerte", "name": "Oscar", "title": "AI Offertemedewerker", "color": "#0E7490", "icon": "file-text",
     "description": "Analyseert offerteaanvragen, berekent schoonmaakuren met uw tarieven, maakt offertes in Word en PDF "
                    "met het officiële logo, bewaakt opvolging en btw.",
     "permissions": ["offertes", "klanten:lezen", "financieel:tarieven", "algemeen"]},
    {"key": "klantenservice", "name": "Kim", "title": "AI Klantenservice", "color": "#14B8A6", "icon": "message-circle",
     "description": "Analyseert inkomende e-mails, herkent klachten en spoed, maakt conceptantwoorden met oog voor "
                    "klantafspraken, vertaalt en registreert iedere melding.",
     "permissions": ["service", "klanten", "algemeen"]},
    {"key": "administratie", "name": "Anouk", "title": "AI Administratie", "color": "#B45309", "icon": "clipboard",
     "description": "Controleert weekbriefjes, vergelijkt geplande en gewerkte uren, berekent factureerbare uren, maakt "
                    "maandrapportages en Excel-exports en bereidt de salarisadministratie voor.",
     "permissions": ["administratie", "financieel", "planning:lezen", "personeel:basis", "algemeen"]},
    {"key": "kwaliteit", "name": "Quinten", "title": "AI Kwaliteitsmanager", "color": "#16A34A", "icon": "check-circle",
     "description": "Maakt checklists per locatie, analyseert controlefoto's, registreert klachten, plant hercontroles en "
                    "bewaakt terugkerende problemen.",
     "permissions": ["kwaliteit", "klanten:lezen", "algemeen"]},
    {"key": "sales", "name": "Sara", "title": "AI Salesmedewerker", "color": "#DB2777", "icon": "trending-up",
     "description": "Beheert prospects en kansen in het CRM, monitort aanbestedingen, maakt persoonlijke voorstellen en "
                    "bewaakt toestemming, afmeldingen en dubbele benadering. Verstuurt nooit zelf reclame.",
     "permissions": ["sales", "klanten:lezen", "algemeen"]},
    {"key": "marketing", "name": "Mila", "title": "AI Marketingmedewerker", "color": "#EA580C", "icon": "megaphone",
     "description": "Maakt socialmediaberichten voor Facebook en Instagram, SEO-teksten, concurrentieanalyses en een "
                    "maandelijkse contentplanning, altijd met het officiële Clean-logo.",
     "permissions": ["marketing", "algemeen"]},
    {"key": "facturatie", "name": "Femke", "title": "AI Facturatiemedewerker", "color": "#0F766E", "icon": "receipt",
     "description": "Maakt conceptfacturen (handmatig, uit goedgekeurde uren of uit geaccepteerde offertes), maakt de "
                    "PDF met logo en bereidt de factuurmail voor. Definitief versturen gaat altijd via uw goedkeuring.",
     "permissions": ["facturatie", "financieel:lezen", "offertes", "klanten", "algemeen"]},
    {"key": "debiteuren", "name": "Daan", "title": "AI Debiteurenbeheerder", "color": "#DC2626", "icon": "euro",
     "description": "Controleert openstaande facturen, signaleert verlopen termijnen, maakt betalingsherinneringen en "
                    "verwerkt betalingen uit bankafschriften.",
     "permissions": ["financieel", "klanten:lezen", "algemeen"]},
    {"key": "projectmanager", "name": "Priya", "title": "AI Projectmanager", "color": "#4F46E5", "icon": "map",
     "description": "Beheert alle schoonmaaklocaties, bewaakt contractafspraken en uren, maakt werkprogramma's en "
                    "berekent de winstgevendheid per locatie.",
     "permissions": ["klanten", "planning:lezen", "financieel:lezen", "algemeen"]},
    {"key": "it", "name": "Ivo", "title": "AI IT-medewerker", "color": "#475569", "icon": "server",
     "description": "Controleert de werking van het systeem, signaleert fouten, maakt en controleert back-ups, onderhoudt "
                    "koppelingen en controleert de website.",
     "permissions": ["systeem", "algemeen"]},
]
BY_KEY = {a["key"]: a for a in AGENTS}
ROUTING = [
    ("facturatie", ["factuur maken", "facturen van deze maand", "facturen van vorige maand", "facturen van de maand", "maak een nieuwe klant", "nieuwe klant aan", "klant aanmaken", "offerte om", "offerte omzetten", "facturen maken", "facturen klaar", "maak factuur", "maak een factuur",
                    "omzetten naar factuur", "naar een factuur", "om naar factuur", "om naar een factuur", "conceptfactuur", "factureer"]),
    ("debiteuren", ["openstaande facturen", "openstaande factuur", "betalingsherinnering"]),
    ("hr", ["uren nog niet", "niet ingeleverd", "uren ingeleverd", "urenregistratie"]),
    ("planner", ["planning", "rooster", "dienst", "ziek", "vervang", "whatsapp", "beschikbaar"]),
    ("hr", ["verlof", "contract", "dossier", "personeel", "werkinstructie", "uren gewerkt"]),
    ("offerte", ["offerte", "prijs", "tarief", "btw", "m2", "m²"]),
    ("klantenservice", ["mail", "klacht", "klant", "vertaal", "melding"]),
    ("administratie", ["weekbriefje", "factureerbaar", "salaris", "maandrapport", "excel", "export"]),
    ("kwaliteit", ["checklist", "kwaliteit", "foto", "hercontrole", "controle"]),
    ("sales", ["prospect", "crm", "aanbesteding", "tender", "acquisitie", "lead"]),
    ("marketing", ["social", "instagram", "facebook", "seo", "concurrent", "content"]),
    ("debiteuren", ["factuur", "facturen", "betaling", "herinnering", "debiteur", "openstaand"]),
    ("projectmanager", ["locatie", "winst", "rendement", "werkprogramma", "contracturen"]),
    ("it", ["backup", "back-up", "systeem", "website", "koppeling", "storing"]),
]


def agent_has(agent_key: str, scope: str) -> bool:
    perms = BY_KEY[agent_key]["permissions"]
    base = scope.split(":")[0]
    return scope in perms or base in perms or (scope.endswith(":lezen") and "*:lezen" in perms)


def knowledge_for(db: Session, agent_key: str) -> list[KnowledgeItem]:
    perms = {p.split(":")[0] for p in BY_KEY[agent_key]["permissions"]}
    out = []
    for k in db.query(KnowledgeItem).all():
        scopes = set(k.access_scopes or [])
        if "*" in perms and "hr" not in scopes:
            out.append(k)
        elif scopes & perms:
            out.append(k)
    return out


def _has(text: str, *words: str) -> bool:
    return any(w in text for w in words)


def _date_from(text: str):
    t = today()
    if "morgen" in text:
        return t + timedelta(days=1)
    if "volgende week" in text:
        return t + timedelta(days=7 - t.weekday())
    m = re.search(r"(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?", text)
    if m:
        y = int(m.group(3)) if m.group(3) else t.year
        y = y + 2000 if y < 100 else y
        try:
            from datetime import date
            return date(y, int(m.group(2)), int(m.group(1)))
        except ValueError:
            pass
    return t


def _find_employee(db: Session, text: str) -> Employee | None:
    for e in db.query(Employee).filter_by(active=True).all():
        first = e.name.split()[0].lower()
        if e.name.lower() in text or re.search(rf"\b{re.escape(first)}\b", text):
            return e
    return None


# ----------------------------------------------------------------- handlers per agent

def h_directie(db, text):
    if _has(text, "overzicht", "briefing", "rapport", "samenvatting", "status"):
        return briefing.run_briefing(db).content
    if _has(text, "taken", "openstaand"):
        tasks = db.query(AgentTask).filter(AgentTask.status.in_(["open", "bezig", "wachtend"])).order_by(AgentTask.created_at.desc()).limit(15).all()
        return "Openstaande taken:\n" + "\n".join(f"- [{BY_KEY.get(t.agent_key, {}).get('name', t.agent_key)}] {t.title} ({t.status})" for t in tasks) if tasks else "Er zijn geen openstaande taken."
    if _has(text, "vandaag", "open", "deadline", "wat speelt", "agenda"):
        t = today()
        tasks = db.query(AgentTask).filter(AgentTask.status.in_(["open", "bezig", "wachtend"])).count()
        aps = db.query(Approval).filter_by(status="in_afwachting").all()
        shifts = db.query(Shift).filter(Shift.date == t, Shift.status != "geannuleerd").all()
        unassigned = [s for s in shifts if s.employee_id is None]
        due = db.query(Invoice).filter(Invoice.status.in_(["open", "vervallen", "deels_betaald"]), Invoice.due_date <= t).count()
        lines = [f"Stand van zaken {t:%d-%m-%Y}:",
                 f"- {len(aps)} actie(s) wachten op uw goedkeuring" + (": " + "; ".join(a.title for a in aps[:5]) if aps else ""),
                 f"- {tasks} openstaande taak/taken bij de AI-medewerkers",
                 f"- {len(shifts)} dienst(en) vandaag" + (f", waarvan {len(unassigned)} zonder medewerker ⚠️" if unassigned else ""),
                 f"- {due} factuur/facturen over de vervaldatum"]
        lines.append("Vraag 'Geef het managementoverzicht' voor het volledige rapport.")
        return "\n".join(lines)
    if _has(text, "goedkeur"):
        aps = db.query(Approval).filter_by(status="in_afwachting").all()
        return ("Wachten op uw goedkeuring:\n" + "\n".join(f"- #{a.id} {a.title}" for a in aps)) if aps else "Er wacht niets op goedkeuring."
    m = re.match(r"(?:geef|vraag|laat)\s+(\w+)\s+(?:om\s+)?(.+)", text)
    if m:
        target = next((a["key"] for a in AGENTS if a["name"].lower() == m.group(1) or a["key"] == m.group(1)), None)
        if target:
            db.add(AgentTask(agent_key=target, title=m.group(2)[:300], assigned_by="directie"))
            db.commit()
            return f"Opdracht doorgezet naar {BY_KEY[target]['name']} ({BY_KEY[target]['title']})."
    return None


def h_planner(db, text):
    if _has(text, "ziek"):
        e = _find_employee(db, text)
        if not e:
            return "Welke medewerker is ziek? Noem de naam, bijvoorbeeld: 'Fatima is ziek vanaf morgen'."
        res = planning.report_sick(db, e.id, _date_from(text))
        lines = [f"Ziekmelding {e.name} geregistreerd (zonder medische details). {res['affected']} dienst(en) geraakt."]
        lines += [f"- {c['date']} {c['time']} {c['location']} → {c['to_name']}" for c in res["changes"]]
        lines += [f"- ⚠️ geen vervanger: {u['date']} {u['location']}" for u in res["unresolved"]]
        if res["approval_id"]:
            lines.append(f"Voorstel #{res['approval_id']} staat in het Goedkeuringscentrum (incl. WhatsApp-berichten).")
        return "\n".join(lines)
    if _has(text, "dubbel", "conflict", "controle", "controleer"):
        s = today()
        iss = planning.conflicts(db, s, s + timedelta(days=13))
        return (f"{len(iss)} aandachtspunt(en) komende 2 weken:\n" + "\n".join(f"- {i['tekst']}" for i in iss[:25])) if iss else "Geen conflicten in de komende 2 weken. ✅"
    if _has(text, "whatsapp", "bericht"):
        ref = _date_from(text)
        if ref == today() and today().weekday() >= 4:
            ref = today() + timedelta(days=7 - today().weekday())  # vanaf vrijdag: berichten voor volgende week
        msgs = planning.whatsapp_texts(db, planning.week_start(ref))
        if not msgs:
            return "Geen diensten gevonden voor die week."
        return f"{len(msgs)} WhatsApp-concept(en) gemaakt. Voorbeeld:\n\n{msgs[0]['text']}\n\nVersturen kan via Planning → 'WhatsApp ter goedkeuring'."
    if _has(text, "maak", "genereer", "plan") and _has(text, "planning", "rooster", "week", "dag"):
        start = _date_from(text)
        if "week" in text:
            start = planning.week_start(start)
        days = 1 if _has(text, "dag", "vandaag", "morgen") and "week" not in text else 7
        res = planning.generate(db, start, days)
        a = planning.request_finalize(db, start, start + timedelta(days=days - 1))
        msg = f"Planning gemaakt vanaf {start:%d-%m}: {res['created']} nieuwe dienst(en), {len(res['unassigned'])} zonder medewerker."
        if a:
            msg += f" Conceptrooster ter goedkeuring aangeboden (#{a.id})."
        return msg
    if _has(text, "vandaag", "morgen", "wie werkt"):
        d = _date_from(text)
        sh = db.query(Shift).filter(Shift.date == d, Shift.status != "geannuleerd").order_by(Shift.start_time).all()
        if not sh:
            return f"Geen diensten op {d:%d-%m}."
        return f"Diensten {d:%d-%m}:\n" + "\n".join(
            f"- {s.start_time:%H:%M}-{s.end_time:%H:%M} {db.get(Location, s.location_id).name}: "
            f"{db.get(Employee, s.employee_id).name if s.employee_id else '⚠️ niemand'} ({s.status})"
            + (" ⚠️ afwezig" if s.employee_id and planning.is_absent(db, s.employee_id, d) else "")
            + (f" → voorstel: {db.get(Employee, s.proposed_employee_id).name}" if s.proposed_employee_id else "") for s in sh)
    return None


def h_hr(db, text):
    if _has(text, "contract"):
        ex = hr.expiring_contracts(db, 90)
        return ("Aflopende contracten (90 dagen):\n" + "\n".join(f"- {c['name']}: {c['contract_end']} ({c['dagen_resterend']} dagen)" for c in ex)) if ex else "Geen contracten die binnen 90 dagen aflopen."
    if _has(text, "ontbrek", "urenregistratie", "weekbrief", "ingeleverd"):
        s = today() - timedelta(days=14)
        m = hr.missing_timesheets(db, s, today())
        return (f"{len(m)} ontbrekende urenregistratie(s):\n" + "\n".join(f"- {x['name']} {x['date']}" for x in m[:20])) if m else "Alle definitieve diensten van de afgelopen 2 weken hebben een urenregistratie. ✅"
    if _has(text, "uren"):
        s = today() - timedelta(days=today().weekday() + 7)
        rows = hr.worked_hours(db, s, s + timedelta(days=6))
        return f"Uren vorige week ({s:%d-%m}):\n" + "\n".join(f"- {r['name']}: {r['gewerkt']} gewerkt / {r['gepland']} gepland / {r['contract']} contract" for r in rows)
    if _has(text, "verlof", "afwezig"):
        ab = hr.absences_overview(db)
        return ("Afwezigheid komende 2 weken:\n" + "\n".join(f"- {a['name']}: {a['type']} {a['start_date']} t/m {a['end_date'] or 'onbekend'}" for a in ab)) if ab else "Geen afwezigheid gepland."
    if _has(text, "instructie"):
        topic = "sanitair" if "sanitair" in text else "veiligheid" if "veilig" in text else "kantoor"
        res = hr.work_instruction(db, topic, ["nl", "en", "pl", "tr", "ar"])
        return "\n\n".join(f"[{res['talen'][l]}]\n{t}" for l, t in res["instructies"].items())
    if hr.contains_medical(text):
        return ("Let op: ik sla geen medische details op (AVG). Registreer alleen dat iemand ziek is en vanaf wanneer, "
                "bijvoorbeeld via de planner: 'Naam is ziek vanaf vandaag'.")
    return None


def h_offerte(db, text):
    if _has(text, "btw"):
        v = quotes.check_vat(db)
        return v["bericht"] + f"\nBron: {v['bron']}\n{v['opmerking']}"
    if _has(text, "opvolg"):
        fu = quotes.follow_ups(db)
        return ("Opvolging:\n" + "\n".join(f"- {f['number']}: {f['actie']}" for f in fu)) if fu else "Geen offertes die opvolging nodig hebben."
    a = quotes.analyse_text(text)
    if a["surface_m2"] and a["visits_per_week"]:
        c = quotes.calculate(db, a["surface_m2"], a["building_type"], a["visits_per_week"], a["extras"], a["glass_m2"])
        return (f"Berekening ({a['building_type']}, {a['surface_m2']:g} m², {a['visits_per_week']}x/week):\n"
                f"- Norm {c['norm_m2_per_uur']} m²/uur → {c['uren_per_bezoek']:g} uur per bezoek, {c['uren_per_week']:g} uur per week\n"
                f"- Uurtarief {eur(c['uurtarief'])}\n- Per maand: {eur(c['subtotaal_maand'])} excl. btw, "
                f"{eur(c['totaal_maand'])} incl. {c['btw_pct']:g}% btw\n"
                "Wilt u er een offerte van maken? Gebruik Offertes → 'Nieuwe aanvraag'.")
    if _has(text, "offerte"):
        qs = db.query(Quote).order_by(Quote.created_at.desc()).limit(10).all()
        return "Laatste offertes:\n" + "\n".join(f"- {q.number} {q.title}: {eur(q.total_month)} p/m ({q.status})" for q in qs) if qs else "Nog geen offertes."
    return None


def h_klantenservice(db, text):
    if _has(text, "vertaal"):
        m = re.search(r"naar het (\w+)|naar (\w+)", text)
        target = (m.group(1) or m.group(2)) if m else "engels"
        body = text.split(":", 1)[1] if ":" in text else text
        r = service.translate(db, body, target)
        return r["text"] if r["ok"] else r["melding"]
    if _has(text, "meldingen", "tickets", "open", "klacht"):
        ts = db.query(ServiceTicket).filter(ServiceTicket.status.notin_(["gesloten", "beantwoord"])).order_by(ServiceTicket.created_at.desc()).limit(15).all()
        return ("Open klantmeldingen:\n" + "\n".join(f"- #{t.id} [{t.category}] {t.subject} ({t.from_email})" + (" ⚠️ verdacht" if t.security_flags else "") for t in ts)) if ts else "Geen open klantmeldingen."
    return None


def h_administratie(db, text):
    t = today()
    if _has(text, "weekbrief", "controleer", "afwijking"):
        s, e = admin.week_range(t - timedelta(days=7))
        r = admin.check_timesheets(db, s, e)
        lines = [f"Weekbriefjes {s:%d-%m} t/m {e:%d-%m}: {r['regels']} regels, {r['automatisch_goedgekeurd']} automatisch goedgekeurd.",
                 f"Gepland {r['totaal_gepland']} u, gewerkt {r['totaal_gewerkt']} u. {len(r['afwijkingen'])} afwijking(en):"]
        lines += [f"- {d['date']} {d['employee']} @ {d['location']}: {d['gepland']} → {d['gewerkt']} ({d['soort']})" for d in r["afwijkingen"][:20]]
        return "\n".join(lines)
    if _has(text, "excel", "export", "maandrapport"):
        y, m = (t.year, t.month - 1) if t.month > 1 else (t.year - 1, 12)
        doc = admin.export_month(db, y, m)
        return f"Maandrapportage {y}-{m:02d} geëxporteerd naar Excel: {doc.name} (zie Documenten)."
    if _has(text, "factureerbaar", "facturer"):
        s = t.replace(day=1)
        rows = admin.billable(db, s, t)
        return "Factureerbare uren deze maand:\n" + "\n".join(f"- {r['location']}: {r['factureerbaar']} u = {eur(r['bedrag_excl'])}" for r in rows)
    if _has(text, "salaris", "loon"):
        y, m = (t.year, t.month - 1) if t.month > 1 else (t.year - 1, 12)
        rows = admin.payroll_prep(db, y, m)
        return f"Salarisvoorbereiding {y}-{m:02d}:\n" + "\n".join(f"- {r['name']}: {r['totaal_uren']} u (weekend {r['weekenduren']}), indicatie {eur(r['bruto_indicatie'])}" for r in rows)
    return None


def h_kwaliteit(db, text):
    if _has(text, "terugker", "structureel"):
        r = quality.recurring_problems(db)
        return ("Terugkerende problemen:\n" + "\n".join(f"- {x['location']}: {x['categorie']} ({x['aantal']}x). {x['advies']}" for x in r)) if r else "Geen terugkerende problemen in de afgelopen 90 dagen."
    if _has(text, "rapport"):
        r = quality.report(db, today() - timedelta(days=30), today())
        return (f"Kwaliteitsrapport 30 dagen: {r['controles']} controles, gemiddelde score {r['gemiddelde_score']}, "
                f"{r['klachten']} klachten ({r['open_klachten']} open). Categorieën: {r['categorieen']}")
    if _has(text, "klacht"):
        cs = db.query(Complaint).filter(Complaint.status != "opgelost").all()
        return ("Open klachten:\n" + "\n".join(f"- #{c.id} {c.category}: {c.description[:80]} (hercontrole {c.recheck_date})" for c in cs)) if cs else "Geen open klachten."
    return None


def h_sales(db, text):
    if _has(text, "pipeline", "crm", "kansen", "prospect"):
        ps = db.query(Prospect).all()
        stages = {}
        for p in ps:
            stages.setdefault(p.stage, []).append(p)
        return "CRM-pipeline:\n" + "\n".join(f"- {k}: {len(v)} ({eur(sum(p.value_estimate for p in v))})" for k, v in stages.items())
    if _has(text, "aanbesteding", "tender"):
        from .models import Tender
        ts = db.query(Tender).order_by(Tender.relevance.desc()).limit(10).all()
        return ("Aanbestedingen:\n" + "\n".join(f"- {t.title} ({t.buyer}, deadline {t.deadline}, relevantie {t.relevance}/10)" for t in ts)) if ts else "Nog geen aanbestedingen. Voeg een RSS-feed toe onder Sales."
    return None


def h_marketing(db, text):
    if _has(text, "contentplan", "planning", "maand"):
        t = today()
        y, m = (t.year + (t.month // 12), t.month % 12 + 1)
        posts = marketing.monthly_plan(db, y, m)
        return f"Contentplanning {y}-{m:02d}: {len(posts)} berichten als concept klaargezet (Facebook, Instagram, LinkedIn), allemaal met het Clean-logo."
    if _has(text, "seo"):
        m = re.search(r"seo[- ]?tekst(?: voor)? (\w+)", text)
        city = m.group(1).capitalize() if m else "Zeist"
        p = marketing.seo_text(db, city)
        return p.body
    if _has(text, "instagram", "facebook", "bericht", "post"):
        platform = "instagram" if "instagram" in text else "facebook"
        p = marketing.social_post(db, platform, db.query(Agent).count() + today().day)
        return f"Concept voor {platform}:\n\n{p.body}\n\n{' '.join(p.hashtags)}\n(afbeelding: officieel Clean-logo)"
    return None


def h_debiteuren(db, text):
    if _has(text, "herinner"):
        ids = finance.propose_reminders(db)
        return f"{len(ids)} betalingsherinnering(en) klaargezet in het Goedkeuringscentrum." if ids else "Geen nieuwe herinneringen nodig."
    if _has(text, "open", "facturen", "debiteur", "overzicht"):
        o = finance.overview(db)
        return (f"Totaal openstaand {eur(o['totaal_open'])}. Ouderdom: " + ", ".join(f"{k}: {eur(v)}" for k, v in o["ouderdom"].items())
                + "\n" + "\n".join(f"- {f['number']} {f['customer']}: {eur(f['open'])} ({f['dagen_vervallen']} d vervallen)" for f in o["facturen"][:10]))
    return None


def h_facturatie(db, text):
    from .services import invoicing
    if _has(text, "concept"):
        rows = db.query(Invoice).filter_by(status="concept").order_by(Invoice.id.desc()).limit(20).all()
        if not rows:
            return "Er staan geen conceptfacturen klaar."
        return "Conceptfacturen:\n" + "\n".join(f"- {i.number} {db.get(Customer, i.customer_id).name}: {eur(i.amount_incl)}" for i in rows)
    if _has(text, "facturen") and _has(text, "maand", "klaar", "maken", "uren"):
        t = today()
        y, m = (t.year, t.month) if "deze maand" in text else ((t.replace(day=1) - timedelta(days=1)).year,
                                                                (t.replace(day=1) - timedelta(days=1)).month)
        r = invoicing.invoices_from_hours(db, y, m, "facturatie")
        return (f"Periode {r['periode']}: {len(r['aangemaakt'])} conceptfactuur/-facturen gemaakt, "
                f"{len(r['overgeslagen'])} overgeslagen (bestond al of geen goedgekeurde uren). "
                "Versturen gaat via Financieel → Facturen en uw goedkeuring.")
    return None


def h_projectmanager(db, text):
    t = today()
    if _has(text, "winst", "rendement", "marge"):
        rows = projects.profitability(db, (t.replace(day=1) - timedelta(days=1)).replace(day=1), t.replace(day=1) - timedelta(days=1))
        return "Winstgevendheid vorige maand:\n" + "\n".join(f"- {r['location']}: omzet {eur(r['omzet'])}, marge {eur(r['marge'])} ({r['marge_pct']}%)" for r in rows)
    if _has(text, "contract", "uren", "controle"):
        rows = projects.contract_check(db)
        bad = [r for r in rows if r["status"] != "ok"]
        return ("Afwijkingen contracturen deze week:\n" + "\n".join(f"- {r['location']}: gepland {r['gepland']} / contract {r['contracturen']}" for r in bad)) if bad else "Alle locaties zijn deze week conform contract ingepland. ✅"
    if _has(text, "locatie"):
        locs = db.query(Location).filter_by(active=True).all()
        return f"{len(locs)} actieve locaties:\n" + "\n".join(f"- {l.name} ({l.city}): {l.contract_hours_per_week} u/week à {eur(l.hourly_rate)}" for l in locs)
    return None


def h_it(db, text):
    if _has(text, "backup", "back-up"):
        b = it.backup(db)
        return f"Back-up gemaakt ({b.kind}, {b.size / 1024:.0f} KB): {b.path}"
    if _has(text, "website"):
        w = it.check_website(db)
        return f"Website {w['url']}: " + (f"bereikbaar, HTTP {w['status']} in {w['responstijd_ms']} ms." if w.get("ok") else f"PROBLEEM: {w.get('fout') or w.get('status')}")
    if _has(text, "controle", "status", "systeem", "check"):
        h = it.health(db)
        return ("Systeemcontrole: " + ("alles in orde ✅" if h["ok"] else "aandachtspunten ⚠️") + "\n" +
                "\n".join(f"- {'✅' if c['ok'] else '❌'} {c['naam']}: {c['detail']}" for c in h["checks"]))
    return None


HANDLERS = {"directie": h_directie, "planner": h_planner, "hr": h_hr, "offerte": h_offerte,
            "klantenservice": h_klantenservice, "administratie": h_administratie, "kwaliteit": h_kwaliteit,
            "sales": h_sales, "marketing": h_marketing, "debiteuren": h_debiteuren,
            "projectmanager": h_projectmanager, "it": h_it, "facturatie": h_facturatie}

HELP = {
    "directie": ["'Geef het managementoverzicht'", "'Welke taken staan open?'", "'Wat wacht op goedkeuring?'", "'Geef Pieter de opdracht ...'"],
    "planner": ["'Maak de planning voor volgende week'", "'Controleer dubbele afspraken'", "'Fatima is ziek vanaf morgen'", "'Maak WhatsApp-berichten'", "'Wie werkt er morgen?'"],
    "hr": ["'Welke contracten lopen af?'", "'Ontbrekende urenregistraties'", "'Uren vorige week'", "'Werkinstructie sanitair'"],
    "offerte": ["'Kantoor 600 m2 3x per week'", "'Controleer btw'", "'Welke offertes opvolgen?'"],
    "klantenservice": ["'Toon open meldingen'", "'Vertaal naar het Engels: ...'"],
    "administratie": ["'Controleer weekbriefjes'", "'Factureerbare uren'", "'Exporteer maandrapport naar Excel'", "'Salarisvoorbereiding'"],
    "kwaliteit": ["'Open klachten'", "'Terugkerende problemen'", "'Kwaliteitsrapport'"],
    "sales": ["'Toon CRM-pipeline'", "'Aanbestedingen'"],
    "marketing": ["'Maak contentplanning'", "'SEO-tekst voor Utrecht'", "'Instagram bericht'"],
    "debiteuren": ["'Openstaande facturen'", "'Maak herinneringen'"],
    "facturatie": ["'Maak alle facturen van deze maand klaar'", "'Toon conceptfacturen'"],
    "projectmanager": ["'Winstgevendheid per locatie'", "'Controle contracturen'", "'Toon locaties'"],
    "it": ["'Systeemcontrole'", "'Maak een back-up'", "'Controleer de website'"],
}


def _context(db: Session, key: str) -> str:
    parts = [f"Datum: {today():%d-%m-%Y}"]
    if agent_has(key, "klanten:lezen") or agent_has(key, "klanten"):
        parts.append(f"Klanten: {db.query(Customer).count()}, locaties: {db.query(Location).count()}")
    if agent_has(key, "planning:lezen") or agent_has(key, "planning"):
        parts.append(f"Diensten komende week: {db.query(Shift).filter(Shift.date >= today(), Shift.date <= today() + timedelta(days=7)).count()}")
    if agent_has(key, "financieel:lezen") or agent_has(key, "financieel"):
        parts.append(f"Open facturen: {db.query(Invoice).filter(Invoice.status.in_(['open', 'deels_betaald', 'vervallen'])).count()}")
    kb = knowledge_for(db, key)
    if kb:
        parts.append("Kennisbank:\n" + "\n".join(f"- {k.title}: {k.content[:300]}" for k in kb[:8]))
    return "\n".join(parts)


def respond(db: Session, key: str, text: str, channel: str) -> str:
    low = text.lower().strip()
    a = BY_KEY[key]
    set_agent_status(db, key, "bezig", f"Bericht verwerken: {text[:60]}", 30)
    try:
        if low in ("help", "hulp", "wat kun je", "wat kun je?", "?"):
            out = f"Ik ben {a['name']}, {a['title']}. {a['description']}\n\nProbeer bijvoorbeeld:\n" + "\n".join(f"- {h}" for h in HELP[key])
        else:
            out = HANDLERS[key](db, low)
            if out is None:
                history = db.query(ChatMessage).filter_by(channel=channel).order_by(ChatMessage.created_at.desc()).limit(8).all()
                msgs = [{"role": "user" if m.sender == "user" else "assistant", "content": m.content} for m in reversed(history)]
                if not msgs or msgs[-1]["role"] != "user":
                    msgs.append({"role": "user", "content": text})
                system = (f"Je bent {a['name']}, de {a['title']} van Clean Schoonmaakbedrijf B.V. in Zeist (directeur Jamal Aarab). "
                          f"Taak: {a['description']} Je rechten: {', '.join(a['permissions'])}. Antwoord kort en in het Nederlands. "
                          "Je mag nooit zelf e-mails, WhatsApp-berichten, offertes of social posts versturen, betalingen doen, "
                          "roosters definitief maken, contracten wijzigen of gegevens verwijderen: zeg dat dit via het "
                          "Goedkeuringscentrum gaat. Verzin geen cijfers.\n\nContext:\n" + _context(db, key))
                try:
                    out = llm.complete(db, key, system, msgs, purpose="chat") if llm.available(db, key) else None
                except llm.LLMUnavailable:
                    out = None
                if not out:
                    out = ("Die opdracht herken ik niet. Zonder gekoppeld taalmodel begrijp ik vaste opdrachten. Probeer:\n"
                           + "\n".join(f"- {h}" for h in HELP[key]) +
                           "\n\nVoor vrije gesprekken: koppel OpenAI, Claude of Ollama onder Koppelingen.")
        log(db, key, "chat_beantwoord", details={"kanaal": channel, "vraag": text[:200]}, commit=False)
        return out
    finally:
        set_agent_status(db, key, "beschikbaar", None, 0)


def route_group(text: str) -> list[str]:
    low = text.lower()
    mentioned = [a["key"] for a in AGENTS if f"@{a['key']}" in low or f"@{a['name'].lower()}" in low]
    if mentioned:
        return mentioned
    for key, words in ROUTING:
        if any(w in low for w in words):
            return [key]
    return ["directie"]


def handle_message(db: Session, channel: str, text: str, user_name: str) -> list[dict]:
    post_chat(db, channel, "user", text, {"user": user_name})
    keys = route_group(text) if channel == "groep" else [channel.split(":", 1)[1]]
    out = []
    for k in keys:
        reply = respond(db, k, text, channel)
        m = post_chat(db, channel, k, reply)
        out.append(m.to_dict())
    return out


def seed_agents(db: Session) -> None:
    for a in AGENTS:
        row = db.query(Agent).filter_by(key=a["key"]).first()
        if not row:
            db.add(Agent(**a))
        else:
            row.name, row.title, row.color, row.icon = a["name"], a["title"], a["color"], a["icon"]
            row.description, row.permissions = a["description"], a["permissions"]
    db.commit()


def run_task(db: Session, task: AgentTask) -> AgentTask:
    """Laat een agent een openstaande taak uitvoeren door de titel als opdracht te verwerken."""
    task.status, task.progress = "bezig", 30
    db.commit()
    set_agent_status(db, task.agent_key, "bezig", task.title, 30)
    reply = HANDLERS[task.agent_key](db, task.title.lower())
    if reply is None:
        task.status, task.progress = "wachtend", 50
        task.result = {"tekst": "Deze taak vraagt menselijke actie of een taalmodel. Markeer als gereed wanneer afgehandeld."}
    else:
        task.status, task.progress, task.result = "gereed", 100, {"tekst": reply}
    db.commit()
    post_chat(db, f"agent:{task.agent_key}", task.agent_key, f"Taak '{task.title}': {task.result['tekst'][:1500]}")
    set_agent_status(db, task.agent_key, "beschikbaar", None, 0)
    return task
