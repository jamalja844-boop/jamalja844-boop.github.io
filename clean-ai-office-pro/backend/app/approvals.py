"""Goedkeuringscentrum: geen enkele externe of onomkeerbare actie zonder akkoord van de directeur."""
from datetime import timedelta

from sqlalchemy.orm import Session

from . import integrations
from .core import get_setting, log, notify, post_chat, today
from .models import (Approval, ContentPost, Customer, Employee, Invoice, Location, Prospect, Quote, Shift,
                     ServiceTicket, now)
from .services import finance, planning

DELETABLE = {"customer": Customer, "employee": Employee, "location": Location, "prospect": Prospect,
             "ticket": ServiceTicket, "content": ContentPost}
CONTRACT_FIELDS = {"contract_hours_per_week", "hourly_rate", "contract_start", "contract_end", "visit_days",
                   "preferred_start", "work_program"}


def execute(db: Session, a: Approval) -> dict:
    p = a.payload or {}
    t = a.action_type
    if t == "email_send":
        res = integrations.send_email(db, p["to"], p["subject"], p["body"], p.get("attachments"))
        if p.get("invoice_id"):
            inv = db.get(Invoice, p["invoice_id"])
            inv.reminders_sent = max(inv.reminders_sent, p.get("reminder_level", 1))
            inv.last_reminder = today()
        if p.get("prospect_id"):
            pr = db.get(Prospect, p["prospect_id"])
            pr.last_contact = today()
        if p.get("ticket_id"):
            tk = db.get(ServiceTicket, p["ticket_id"])
            tk.status = "beantwoord"
        return res
    if t == "quote_send":
        q = db.get(Quote, p["quote_id"])
        res = integrations.send_email(db, p["to"], p["subject"], p["body"], p.get("attachments"))
        q.status = "verzonden"
        q.sent_at = now()
        q.follow_up_date = today() + timedelta(days=get_setting(db, "offertes")["opvolging_na_dagen"])
        from .workflow import finish_quote_workflow
        db.commit()
        finish_quote_workflow(db, p.get("workflow_id"), True)
        return res
    if t == "invoice_send":
        inv = db.get(Invoice, p["invoice_id"])
        if not inv or inv.status != "wacht_op_goedkeuring":
            raise ValueError("Factuur niet gevonden of niet meer in afwachting van goedkeuring")
        res = integrations.send_email(db, p["to"], p["subject"], p["body"], p.get("attachments"))
        inv.status = "open"
        inv.sent_at = now()
        inv.email_to = p["to"]
        finance.settle_credit(db, inv)
        return res
    if t == "whatsapp_send":
        results = [integrations.send_whatsapp(db, m["phone"], m["text"]) for m in p.get("messages", [])
                   if m.get("phone") and m.get("consent", True)]
        if p.get("ticket_id"):
            db.get(ServiceTicket, p["ticket_id"]).status = "beantwoord"
        return {"berichten": results, "overgeslagen_zonder_toestemming": sum(1 for m in p.get("messages", []) if not m.get("consent", True))}
    if t == "hours_approve":
        from datetime import date
        from .services.admin import check_timesheets
        r = check_timesheets(db, date.fromisoformat(p["start"]), date.fromisoformat(p["end"]), approve=True)
        return {"goedgekeurde_regels": r["automatisch_goedgekeurd"], "afwijkingen_niet_goedgekeurd": len(r["afwijkingen"])}
    if t == "roster_change":
        res = planning.apply_roster_change(db, p)
        msgs = [m for m in p.get("whatsapp", []) if m.get("phone") and m.get("consent")]
        res["whatsapp"] = [integrations.send_whatsapp(db, m["phone"], m["text"]) for m in msgs]
        return res
    if t == "contract_change":
        loc = db.get(Location, p["location_id"])
        changed = {}
        for k, v in p.get("changes", {}).items():
            if k in CONTRACT_FIELDS:
                if k in ("contract_start", "contract_end") and v:
                    from datetime import date
                    v = date.fromisoformat(v)
                if k == "preferred_start" and v:
                    from datetime import time
                    v = time.fromisoformat(v)
                setattr(loc, k, v)
                changed[k] = str(v)
        return {"gewijzigd": changed}
    if t == "data_delete":
        model = DELETABLE.get(p["entity"])
        obj = db.get(model, p["entity_id"]) if model else None
        if not obj:
            return {"verwijderd": False, "reden": "niet gevonden"}
        if p["entity"] == "employee":
            # AVG: medewerker anonimiseren i.p.v. verwijderen (bewaarplicht loonadministratie)
            obj.name, obj.phone, obj.email, obj.active, obj.lat, obj.lng = f"Oud-medewerker #{obj.id}", None, None, False, None, None
            return {"geanonimiseerd": True}
        if p["entity"] == "customer" and db.query(Invoice).filter_by(customer_id=obj.id).count():
            # Fiscale bewaarplicht (7 jaar): klant met facturen niet verwijderen, alleen inactief zetten
            obj.status = "inactief"
            return {"verwijderd": False, "inactief": True,
                    "reden": "Klant heeft facturen (fiscale bewaarplicht 7 jaar); klant is op inactief gezet."}
        if p["entity"] == "location":
            db.query(Shift).filter_by(location_id=obj.id).delete()
        db.delete(obj)
        return {"verwijderd": True}
    if t == "social_publish":
        post = db.get(ContentPost, p["post_id"])
        res = integrations.publish_social(db, {**post.to_dict()})
        post.status = "gepubliceerd" if res.get("verzonden") else "goedgekeurd_simulatie"
        return res
    if t == "payment":
        return {"uitgevoerd": False, "melding": "Het systeem voert zelf geen betalingen uit. Goedgekeurd voor handmatige "
                                                "uitvoering in uw bankomgeving."}
    raise ValueError(f"Onbekend actietype {t}")


def decide(db: Session, approval_id: int, user_name: str, approve: bool, note: str | None = None) -> Approval:
    a = db.get(Approval, approval_id)
    if not a or a.status != "in_afwachting":
        raise ValueError("Goedkeuring niet gevonden of al behandeld")
    a.decided_by, a.decided_at, a.decision_note = user_name, now(), note
    if not approve:
        a.status = "afgewezen"
        p = a.payload or {}
        if a.action_type == "quote_send":
            q = db.get(Quote, p["quote_id"])
            q.status = "concept"
            from .workflow import finish_quote_workflow
            db.commit()
            finish_quote_workflow(db, p.get("workflow_id"), False)
        if a.action_type == "invoice_send":
            inv = db.get(Invoice, p["invoice_id"])
            if inv and inv.status == "wacht_op_goedkeuring":
                inv.status = "concept"
        if a.action_type == "roster_change":
            for c in p.get("changes", []):
                s = db.get(Shift, c["shift_id"])
                if s:
                    s.proposed_employee_id = None
        if p.get("ticket_id"):
            tk = db.get(ServiceTicket, p["ticket_id"])
            if tk and tk.status == "wacht_op_goedkeuring":
                tk.status = "concept_klaar"
        if a.action_type == "social_publish":
            post = db.get(ContentPost, p["post_id"])
            if post:
                post.status = "concept"
        db.commit()
        log(db, user_name, "goedkeuring_afgewezen", "approval", a.id, {"type": a.action_type, "notitie": note})
        post_chat(db, "groep", "directie", f"Directeur heeft afgewezen: {a.title}" + (f" ({note})" if note else ""))
        return a
    a.status = "goedgekeurd"
    db.commit()
    try:
        res = execute(db, a)
        a.result = res
        a.status = "uitgevoerd"
        db.commit()
        sim = isinstance(res, dict) and (res.get("simulatie") or any(
            isinstance(x, dict) and x.get("simulatie") for x in (res.get("berichten") or res.get("whatsapp") or [])))
        log(db, user_name, "goedkeuring_uitgevoerd", "approval", a.id, {"type": a.action_type, "simulatie": bool(sim)})
        post_chat(db, "groep", "directie", f"Goedgekeurd en uitgevoerd: {a.title}" + (" (simulatie, niets extern verstuurd)" if sim else ""))
    except Exception as e:
        a.status, a.result = "mislukt", {"fout": str(e)[:500]}
        db.commit()
        log(db, user_name, "goedkeuring_mislukt", "approval", a.id, {"fout": str(e)[:300]}, level="fout")
        notify(db, f"Uitvoering mislukt: {a.title}", str(e)[:300], "kritiek", "/goedkeuringen", "it")
    return a
