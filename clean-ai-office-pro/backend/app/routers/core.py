"""Kern-API: authenticatie, dashboard, agenten, chat, taken, goedkeuringen, meldingen, logboek,
instellingen, koppelingen, documenten, agenda, kennisbank, kosten en systeem."""
import base64
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel
from reportlab.graphics import renderSVG
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import agents, approvals, integrations, scheduler
from ..config import COMPANY, LOGO_PATH, settings
from ..core import TZ, get_setting, log, put_setting, today
from ..db import get_db
from ..models import (ActivityLog, Agent, AgentTask, Approval, Briefing, CalendarEvent, ChatMessage, CostEntry, Customer,
                      Document, Employee, Integration, Invoice, KnowledgeItem, Location, Notification, Quote,
                      ServiceTicket, Shift, User, Workflow)
from ..security import (ROLE_SCOPES, check_otp, create_token, current_user, delete_secret, encrypt, get_secret,
                        has_scope, hash_password, mask, mfa_required, new_recovery_codes, require, require_director,
                        set_secret, verify_password)
from ..services import briefing, finance, it, planning
from ..services.bookkeeping import PORTAL_PARTS

router = APIRouter(prefix="/api")


# ------------------------------------------------------------------ auth
@router.post("/auth/login")
def login(form: OAuth2PasswordRequestForm = Depends(), otp: str = Form(""), db: Session = Depends(get_db)):
    name = form.username.lower().strip()[:100]
    fails = db.query(ActivityLog).filter(ActivityLog.actor == name, ActivityLog.action == "inloggen_mislukt",
                                         ActivityLog.ts > datetime.now(timezone.utc) - timedelta(minutes=15)).count()
    if fails >= 10:
        raise HTTPException(429, "Te veel mislukte pogingen. Probeer het over 15 minuten opnieuw.")
    u = db.query(User).filter(func.lower(User.email) == name).first()
    if not u or not verify_password(form.password, u.password_hash) or not u.active:
        log(db, name, "inloggen_mislukt", level="waarschuwing")
        raise HTTPException(401, "Onjuiste gebruikersnaam of wachtwoord")
    if u.totp_enabled:
        if not otp:
            return {"code_nodig": True}
        if not check_otp(db, u, otp):
            log(db, name, "inloggen_mislukt", details={"stap": "beveiligingscode"}, level="waarschuwing")
            raise HTTPException(401, "De beveiligingscode klopt niet of is al gebruikt")
    log(db, u.email, "ingelogd")
    return {"access_token": create_token(u, mfa=bool(u.totp_enabled)), "token_type": "bearer", "user": u.public()}


@router.get("/auth/me")
def me(u: User = Depends(current_user), db: Session = Depends(get_db)):
    return {**u.public(), "scopes": sorted(ROLE_SCOPES.get(u.role, [])),
            "tweestaps_instellen": not u.totp_enabled and mfa_required(db, u),
            "herstelcodes_over": len(u.recovery_codes or [])}


class PasswordIn(BaseModel):
    current: str
    new: str


@router.post("/auth/password")
def change_password(body: PasswordIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current, u.password_hash):
        raise HTTPException(400, "Huidig wachtwoord klopt niet")
    if len(body.new) < 10:
        raise HTTPException(400, "Kies een wachtwoord van minimaal 10 tekens")
    if body.new == body.current:
        raise HTTPException(400, "Kies een ander wachtwoord dan het huidige")
    u.password_hash, u.must_change_password = hash_password(body.new), False
    db.commit()
    if u.role == "directeur":
        (settings.data_dir / "EERSTE_WACHTWOORD.txt").unlink(missing_ok=True)
    log(db, u.email, "wachtwoord_gewijzigd")
    return {"ok": True}


class ConfirmIn(BaseModel):
    password: str
    code: str = ""


def _confirm(db: Session, u: User, body: ConfirmIn) -> None:
    if not verify_password(body.password, u.password_hash):
        raise HTTPException(400, "Wachtwoord klopt niet")
    if u.totp_enabled and not check_otp(db, u, body.code):
        raise HTTPException(400, "De beveiligingscode klopt niet of is al gebruikt")


@router.post("/auth/2fa/start")
def twofa_start(body: ConfirmIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if u.totp_enabled:
        raise HTTPException(400, "Tweestapsverificatie staat al aan")
    _confirm(db, u, body)
    secret = base64.b32encode(secrets.token_bytes(20)).decode()
    u.totp_secret, u.totp_last_step = encrypt(secret), None
    db.commit()
    uri = f"otpauth://totp/{quote(f'CLEAN AI OFFICE PRO:{u.email}')}?secret={secret}&issuer={quote('CLEAN AI OFFICE PRO')}"
    qr = QrCodeWidget(uri, barLevel="M")
    x0, y0, x1, y1 = qr.getBounds()
    d = Drawing(220, 220, transform=[220 / (x1 - x0), 0, 0, 220 / (y1 - y0), 0, 0])
    d.add(qr)
    return {"sleutel": secret, "qr_svg": renderSVG.drawToString(d)}


@router.post("/auth/2fa/enable")
def twofa_enable(body: dict, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if u.totp_enabled:
        raise HTTPException(400, "Tweestapsverificatie staat al aan")
    if not check_otp(db, u, str(body.get("code", ""))):
        raise HTTPException(400, "De code klopt niet. Controleer of de tijd op uw telefoon goed staat.")
    codes = new_recovery_codes(u)
    u.totp_enabled = True
    db.commit()
    log(db, u.email, "tweestaps_ingeschakeld")
    return {"herstelcodes": codes, "access_token": create_token(u, mfa=True)}


@router.post("/auth/2fa/recovery")
def twofa_recovery(body: ConfirmIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if not u.totp_enabled:
        raise HTTPException(400, "Tweestapsverificatie staat uit")
    _confirm(db, u, body)
    codes = new_recovery_codes(u)
    db.commit()
    log(db, u.email, "herstelcodes_vernieuwd")
    return {"herstelcodes": codes}


@router.post("/auth/2fa/disable")
def twofa_disable(body: ConfirmIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if mfa_required(db, u):
        raise HTTPException(400, "Voor uw rol is tweestapsverificatie verplicht")
    _confirm(db, u, body)
    _reset_2fa(u)
    db.commit()
    log(db, u.email, "tweestaps_uitgeschakeld", level="waarschuwing")
    return {"ok": True}


def _reset_2fa(u: User) -> None:
    u.totp_enabled, u.totp_secret, u.totp_last_step, u.recovery_codes = False, None, None, None


class UserIn(BaseModel):
    email: str
    name: str
    role: str
    password: str
    permissions: list[str] = []


class UserPatch(BaseModel):
    name: str | None = None
    role: str | None = None
    active: bool | None = None
    permissions: list[str] | None = None
    password: str | None = None
    reset_2fa: bool = False


def _check_user(role: str | None, permissions: list[str] | None, password: str | None) -> None:
    if role is not None and role not in ROLE_SCOPES:
        raise HTTPException(400, "Onbekende rol")
    if set(permissions or []) - set(PORTAL_PARTS):
        raise HTTPException(400, "Onbekend onderdeel")
    if password is not None and len(password) < 10:
        raise HTTPException(400, "Kies een wachtwoord van minimaal 10 tekens")


@router.get("/users")
def users(_: User = Depends(require_director), db: Session = Depends(get_db)):
    return [u.public() for u in db.query(User).order_by(User.id).all()]


@router.post("/users")
def add_user(body: UserIn, u: User = Depends(require_director), db: Session = Depends(get_db)):
    _check_user(body.role, body.permissions, body.password)
    if body.role == "medewerker":
        raise HTTPException(400, "Maak accounts voor medewerkers bij Inklokken & uren")
    email = body.email.lower().strip()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise HTTPException(409, "Er bestaat al een gebruiker met dit e-mailadres")
    nu = User(email=email, name=body.name, role=body.role, password_hash=hash_password(body.password),
              permissions=body.permissions)
    db.add(nu)
    db.commit()
    log(db, u.email, "gebruiker_toegevoegd", "user", nu.id, {"rol": body.role})
    return nu.public()


@router.patch("/users/{uid}")
def patch_user(uid: int, body: UserPatch, u: User = Depends(require_director), db: Session = Depends(get_db)):
    x = db.get(User, uid)
    if not x:
        raise HTTPException(404, "Gebruiker niet gevonden")
    _check_user(body.role, body.permissions, body.password)
    if body.role == "medewerker" and not x.employee_id:
        raise HTTPException(400, "Maak accounts voor medewerkers bij Inklokken & uren")
    if x.id == u.id and (body.active is False or body.role not in (None, "directeur") or body.reset_2fa or body.password):
        raise HTTPException(400, "Uw eigen toegang wijzigt u bij Wachtwoord of Beveiliging")
    for k in ("name", "role", "active", "permissions"):
        if getattr(body, k) is not None:
            setattr(x, k, getattr(body, k))
    if body.password:
        x.password_hash = hash_password(body.password)
    if body.reset_2fa:
        _reset_2fa(x)
    db.commit()
    log(db, u.email, "gebruiker_gewijzigd", "user", x.id,
        {"velden": sorted(body.model_fields_set)})  # waarden (zoals wachtwoord) nooit loggen
    return x.public()


# ------------------------------------------------------------------ dashboard
@router.get("/company")
def company():
    return {**COMPANY, "app": settings.app_name, "dry_run": settings.dry_run}


@router.get("/logo")
def logo(variant: str = "kleur"):
    p = LOGO_PATH if variant != "wit" else LOGO_PATH.with_name("clean-schoonmaakbedrijf-logo-wit.png")
    return FileResponse(p, media_type="image/png")


@router.get("/dashboard")
def dashboard(u: User = Depends(current_user), db: Session = Depends(get_db)):
    t = today()
    fin = finance.overview(db) if has_scope(u, "financieel") else None
    ws = planning.week_start(t)
    planned_week = db.query(Shift).filter(Shift.date >= ws, Shift.date < ws + timedelta(days=7), Shift.status != "geannuleerd").all()
    return {
        "datum": t.isoformat(),
        "agents": [a.to_dict() for a in db.query(Agent).order_by(Agent.id).all()],
        "kpi": {
            "open_taken": db.query(AgentTask).filter(AgentTask.status.in_(["open", "bezig", "wachtend"])).count(),
            "goedkeuringen": db.query(Approval).filter_by(status="in_afwachting").count(),
            "diensten_vandaag": db.query(Shift).filter(Shift.date == t, Shift.status != "geannuleerd").count(),
            "diensten_zonder_medewerker": sum(1 for s in planned_week if s.employee_id is None),
            "uren_deze_week": round(sum(planning.shift_hours(s) for s in planned_week), 1),
            "klanten": db.query(Customer).filter_by(status="actief").count(),
            "locaties": db.query(Location).filter_by(active=True).count(),
            "medewerkers": db.query(Employee).filter_by(active=True).count(),
            "open_meldingen": db.query(ServiceTicket).filter(ServiceTicket.status.notin_(["gesloten", "beantwoord"])).count(),
            "openstaand_bedrag": fin["totaal_open"] if fin else None,
            "offertes_wachtend": db.query(Quote).filter_by(status="wacht_op_goedkeuring").count(),
            "ongelezen_meldingen": db.query(Notification).filter_by(read=False).count(),
        },
        "workflows": [w.to_dict() for w in db.query(Workflow).order_by(Workflow.created_at.desc()).limit(5).all()],
        "laatste_briefing": (lambda b: b.to_dict() if b else None)(db.query(Briefing).order_by(Briefing.created_at.desc()).first()),
        "activiteit": [l.to_dict() for l in db.query(ActivityLog).order_by(ActivityLog.ts.desc()).limit(12).all()],
        "dry_run": settings.dry_run,
        "omgeving": settings.app_env,
    }


@router.post("/briefing/run")
def run_briefing(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return briefing.run_briefing(db).to_dict()


@router.get("/briefings")
def briefings(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return [b.to_dict() for b in db.query(Briefing).order_by(Briefing.created_at.desc()).limit(30).all()]


# ------------------------------------------------------------------ agenten & chat
@router.get("/agents")
def list_agents(_: User = Depends(current_user), db: Session = Depends(get_db)):
    month_start = today().replace(day=1)
    costs = dict(db.query(CostEntry.agent_key, func.sum(CostEntry.cost_eur))
                 .filter(CostEntry.ts >= datetime.combine(month_start, datetime.min.time(), TZ)).group_by(CostEntry.agent_key).all())
    out = []
    for a in db.query(Agent).order_by(Agent.id).all():
        d = a.to_dict()
        d["kosten_maand"] = round(float(costs.get(a.key) or 0), 4)
        d["open_taken"] = db.query(AgentTask).filter(AgentTask.agent_key == a.key, AgentTask.status.in_(["open", "bezig", "wachtend"])).count()
        d["voorbeelden"] = agents.HELP.get(a.key, [])
        out.append(d)
    return out


class AgentConfig(BaseModel):
    llm_provider: str | None = None
    llm_model: str | None = None
    monthly_budget_eur: float | None = None


@router.patch("/agents/{key}")
def update_agent(key: str, body: AgentConfig, u: User = Depends(require_director), db: Session = Depends(get_db)):
    a = db.query(Agent).filter_by(key=key).first()
    if not a:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(a, k, v)
    db.commit()
    log(db, u.email, "agent_instellingen", "agent", a.id, body.model_dump(exclude_none=True))
    return a.to_dict()


@router.get("/chat/{channel}")
def chat_history(channel: str, limit: int = 80, _: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.query(ChatMessage).filter_by(channel=channel).order_by(ChatMessage.created_at.desc()).limit(limit).all()
    return [m.to_dict() for m in reversed(rows)]


class ChatIn(BaseModel):
    text: str


@router.post("/chat/{channel}")
def chat_send(channel: str, body: ChatIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if channel != "groep" and (not channel.startswith("agent:") or channel.split(":", 1)[1] not in agents.BY_KEY):
        raise HTTPException(404, "Onbekend kanaal")
    if not body.text.strip():
        raise HTTPException(400, "Leeg bericht")
    return agents.handle_message(db, channel, body.text.strip()[:4000], u.name)


# ------------------------------------------------------------------ taken & workflows
class TaskIn(BaseModel):
    agent_key: str
    title: str
    description: str = ""
    priority: str = "normaal"
    due_date: date | None = None


@router.get("/tasks")
def tasks(status: str | None = None, agent: str | None = None, _: User = Depends(current_user), db: Session = Depends(get_db)):
    q = db.query(AgentTask)
    if status:
        q = q.filter(AgentTask.status.in_(status.split(",")))
    if agent:
        q = q.filter_by(agent_key=agent)
    return [t.to_dict() for t in q.order_by(AgentTask.created_at.desc()).limit(300).all()]


@router.post("/tasks")
def add_task(body: TaskIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.agent_key not in agents.BY_KEY:
        raise HTTPException(400, "Onbekende agent")
    t = AgentTask(**body.model_dump(), assigned_by=u.name)
    db.add(t)
    db.commit()
    log(db, u.email, "taak_aangemaakt", "task", t.id, {"agent": t.agent_key})
    return t.to_dict()


class TaskPatch(BaseModel):
    status: str | None = None
    priority: str | None = None
    progress: int | None = None


@router.patch("/tasks/{tid}")
def patch_task(tid: int, body: TaskPatch, u: User = Depends(current_user), db: Session = Depends(get_db)):
    t = db.get(AgentTask, tid)
    if not t:
        raise HTTPException(404)
    if t.action and body.status:
        raise HTTPException(409, "Deze taak hoort bij het AI-team; handel hem af in het AI-commandocentrum")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(t, k, v)
    if body.status == "gereed":
        t.progress = 100
    db.commit()
    return t.to_dict()


@router.post("/tasks/{tid}/run")
def run_task(tid: int, _: User = Depends(current_user), db: Session = Depends(get_db)):
    t = db.get(AgentTask, tid)
    if not t:
        raise HTTPException(404)
    if t.action:
        raise HTTPException(409, "Deze taak hoort bij het AI-team; start hem in het AI-commandocentrum")
    return agents.run_task(db, t).to_dict()


@router.get("/workflows")
def workflows(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return [w.to_dict() for w in db.query(Workflow).order_by(Workflow.created_at.desc()).limit(50).all()]


# ------------------------------------------------------------------ goedkeuringen
@router.get("/approvals")
def list_approvals(status: str | None = None, _: User = Depends(current_user), db: Session = Depends(get_db)):
    q = db.query(Approval)
    if status:
        q = q.filter(Approval.status.in_(status.split(",")))
    return [a.to_dict() for a in q.order_by(Approval.created_at.desc()).limit(200).all()]


class DecisionIn(BaseModel):
    approve: bool
    note: str | None = None


@router.post("/approvals/{aid}/decide")
def decide(aid: int, body: DecisionIn, bg: BackgroundTasks, u: User = Depends(require_director), db: Session = Depends(get_db)):
    from .team import werkronde
    try:
        a = approvals.decide(db, aid, u.name, body.approve, body.note).to_dict()
        bg.add_task(werkronde)  # het AI-team gaat direct verder met wat hierop wachtte
        return a
    except ValueError as e:
        raise HTTPException(400, str(e))


class DeleteRequest(BaseModel):
    entity: str
    entity_id: int
    reason: str = ""


@router.post("/approvals/request-delete")
def request_delete(body: DeleteRequest, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.entity not in approvals.DELETABLE:
        raise HTTPException(400, "Dit type kan niet verwijderd worden")
    obj = db.get(approvals.DELETABLE[body.entity], body.entity_id)
    if not obj:
        raise HTTPException(404)
    label = getattr(obj, "name", None) or getattr(obj, "company", None) or getattr(obj, "title", None) or getattr(obj, "subject", None)
    a = Approval(action_type="data_delete", requested_by=u.email, title=f"Verwijderen {body.entity}: {label}",
                 summary=body.reason or "Verzoek tot verwijderen", payload=body.model_dump())
    db.add(a)
    db.commit()
    return a.to_dict()


# ------------------------------------------------------------------ meldingen & logboek
@router.get("/notifications")
def notifications(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return [n.to_dict() for n in db.query(Notification).order_by(Notification.ts.desc()).limit(100).all()]


@router.post("/notifications/read")
def notifications_read(_: User = Depends(current_user), db: Session = Depends(get_db)):
    db.query(Notification).filter_by(read=False).update({"read": True})
    db.commit()
    return {"ok": True}


@router.get("/logs")
def logs(limit: int = 200, actor: str | None = None, _: User = Depends(require_director), db: Session = Depends(get_db)):
    q = db.query(ActivityLog)
    if actor:
        q = q.filter(ActivityLog.actor == actor)
    return [l.to_dict() for l in q.order_by(ActivityLog.ts.desc()).limit(min(limit, 2000)).all()]


# ------------------------------------------------------------------ instellingen & koppelingen
@router.get("/settings/{key}")
def get_settings(key: str, _: User = Depends(current_user), db: Session = Depends(get_db)):
    return get_setting(db, key)


@router.put("/settings/{key}")
def put_settings(key: str, value: dict, u: User = Depends(require_director), db: Session = Depends(get_db)):
    if key in ("winapps", "boekhoudkoppeling", "tijdregistratie"):
        raise HTTPException(400, "Wijzig deze instelling op de eigen pagina")
    res = put_setting(db, key, value)
    log(db, u.email, "instelling_gewijzigd", details={"sleutel": key})
    return res


SECRET_NAMES = ["openai_api_key", "anthropic_api_key", "google_client_id", "google_client_secret", "ms_client_id",
                "ms_client_secret", "whatsapp_token", "whatsapp_app_secret", "whatsapp_verify_token", "wordpress_app_password", "metricool_token"]


@router.get("/integrations")
def list_integrations(_: User = Depends(require_director), db: Session = Depends(get_db)):
    integrations.ensure_rows(db)
    out = []
    for i in db.query(Integration).all():
        meta = integrations.CATALOG.get(i.key, {})
        out.append({**i.to_dict(), "auth": meta.get("auth"), "secrets": meta.get("secrets", []),
                    "config_fields": meta.get("config", []), "note": meta.get("note"),
                    "secrets_set": {s: bool(get_secret(db, s)) for s in meta.get("secrets", [])},
                    "oauth_connected": bool(get_secret(db, f"{i.key}_refresh_token"))})
    return {"dry_run": settings.dry_run, "integrations": out,
            "secrets": {n: mask(get_secret(db, n)) for n in SECRET_NAMES}}


class SecretIn(BaseModel):
    name: str
    value: str


@router.post("/secrets")
def save_secret(body: SecretIn, u: User = Depends(require_director), db: Session = Depends(get_db)):
    if body.name not in SECRET_NAMES:
        raise HTTPException(400, "Onbekende sleutelnaam")
    if body.value:
        set_secret(db, body.name, body.value.strip())
    else:
        delete_secret(db, body.name)
    log(db, u.email, "api_sleutel_gewijzigd", details={"naam": body.name})  # waarde wordt nooit gelogd
    return {"ok": True, "masked": mask(body.value)}


class IntegrationPatch(BaseModel):
    enabled: bool | None = None
    config: dict | None = None


@router.patch("/integrations/{key}")
def patch_integration(key: str, body: IntegrationPatch, u: User = Depends(require_director), db: Session = Depends(get_db)):
    i = db.get(Integration, key)
    if not i:
        raise HTTPException(404)
    if body.enabled is not None:
        i.enabled = body.enabled
    if body.config is not None:
        i.config = {**(i.config or {}), **body.config}
    db.commit()
    log(db, u.email, "koppeling_gewijzigd", details={"koppeling": key})
    return i.to_dict()


@router.post("/integrations/{key}/test")
def test_integration(key: str, _: User = Depends(require_director), db: Session = Depends(get_db)):
    return integrations.test(db, key)


@router.get("/integrations/{key}/oauth/start")
def oauth_start(key: str, request: Request, _: User = Depends(require_director), db: Session = Depends(get_db)):
    redirect = settings.public_url.rstrip("/") + "/api/oauth/callback"
    try:
        return {"url": integrations.oauth_start(db, key, redirect)}
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/oauth/callback")
def oauth_callback(state: str, code: str, db: Session = Depends(get_db)):
    try:
        key = integrations.oauth_callback(db, state, code)
    except Exception as e:
        raise HTTPException(400, f"Koppelen mislukt: {e}")
    return RedirectResponse(f"{settings.public_url.rstrip('/')}/koppelingen?gekoppeld={key}")


@router.post("/integrations/inbox/fetch")
def fetch_inbox(_: User = Depends(require_director), db: Session = Depends(get_db)):
    return integrations.fetch_inbox(db)


# ------------------------------------------------------------------ documenten
@router.get("/documents")
def documents(u: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.query(Document).order_by(Document.created_at.desc()).limit(500).all()
    return [d.to_dict() for d in rows if u.role == "directeur" or u.role in (d.access_roles or [])]


@router.get("/documents/{did}/download")
def download(did: int, u: User = Depends(current_user), db: Session = Depends(get_db)):
    d = db.get(Document, did)
    if not d or (u.role != "directeur" and u.role not in (d.access_roles or [])):
        raise HTTPException(404)
    p = Path(d.path).resolve()
    if not str(p).startswith(str(settings.data_dir.resolve())) or not p.exists():
        raise HTTPException(404, "Bestand niet gevonden")
    log(db, u.email, "document_gedownload", "document", d.id)
    return FileResponse(p, filename=d.name, media_type=d.mime)


@router.post("/documents/upload")
async def upload(file: UploadFile = File(...), category: str = Form("algemeen"), roles: str = Form("directeur"),
                 u: User = Depends(current_user), db: Session = Depends(get_db)):
    from ..services.documents import register
    safe = "".join(c for c in (file.filename or "bestand") if c.isalnum() or c in "._- ")[:120]
    dest = settings.uploads_dir / f"{datetime.now():%Y%m%d%H%M%S}-{safe}"
    data = await file.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(413, "Bestand te groot (max 25 MB)")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    d = register(db, dest, safe, category, u.email, roles=list({"directeur", *roles.split(",")}),
                 mime=file.content_type or None)
    return d.to_dict()


@router.post("/documents/{did}/upload-cloud")
def upload_cloud(did: int, _: User = Depends(require_director), db: Session = Depends(get_db)):
    d = db.get(Document, did)
    if not d:
        raise HTTPException(404)
    return integrations.upload_file(db, d.path)


# ------------------------------------------------------------------ agenda
class EventIn(BaseModel):
    title: str
    start: datetime
    end: datetime
    location: str = ""
    type: str = "afspraak"
    sync: bool = False


@router.get("/calendar")
def calendar(start: date | None = None, end: date | None = None, _: User = Depends(current_user), db: Session = Depends(get_db)):
    s = start or today() - timedelta(days=7)
    e = end or today() + timedelta(days=42)
    events = [ev.to_dict() for ev in db.query(CalendarEvent).filter(
        CalendarEvent.start >= datetime.combine(s, datetime.min.time(), TZ),
        CalendarEvent.start <= datetime.combine(e, datetime.max.time(), TZ)).all()]
    for q in db.query(Quote).filter(Quote.follow_up_date.isnot(None), Quote.status == "verzonden").all():
        events.append({"id": f"q{q.id}", "title": f"Opvolgen offerte {q.number}", "start": q.follow_up_date.isoformat() + "T09:00:00",
                       "end": q.follow_up_date.isoformat() + "T09:30:00", "type": "opvolging", "location": ""})
    for inv in db.query(Invoice).filter(Invoice.status.in_(["open", "deels_betaald"]), Invoice.due_date >= s, Invoice.due_date <= e).all():
        events.append({"id": f"i{inv.id}", "title": f"Vervaldatum factuur {inv.number}", "start": inv.due_date.isoformat() + "T08:00:00",
                       "end": inv.due_date.isoformat() + "T08:15:00", "type": "deadline", "location": ""})
    return sorted(events, key=lambda x: x["start"])


@router.post("/calendar")
def add_event(body: EventIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    ev = CalendarEvent(**body.model_dump(exclude={"sync"}), created_by=u.email)
    db.add(ev)
    db.commit()
    res = {}
    if body.sync:
        res = integrations.create_calendar_event(db, ev.title, ev.start.isoformat(), ev.end.isoformat(), ev.location)
        if res.get("id"):
            ev.external_id = res["id"]
            db.commit()
    return {**ev.to_dict(), "sync": res}


# ------------------------------------------------------------------ kennisbank
class KnowledgeIn(BaseModel):
    title: str
    content: str
    category: str = "algemeen"
    access_scopes: list[str] = ["algemeen"]


@router.get("/knowledge")
def knowledge(agent: str | None = None, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if agent:
        return [k.to_dict() for k in agents.knowledge_for(db, agent)]
    rows = db.query(KnowledgeItem).all()
    return [k.to_dict() for k in rows if u.role == "directeur" or "algemeen" in k.access_scopes
            or any(has_scope(u, s) for s in k.access_scopes)]


@router.post("/knowledge")
def add_knowledge(body: KnowledgeIn, u: User = Depends(require_director), db: Session = Depends(get_db)):
    k = KnowledgeItem(**body.model_dump())
    db.add(k)
    db.commit()
    return k.to_dict()


# ------------------------------------------------------------------ kosten & systeem
@router.get("/costs")
def costs(_: User = Depends(require_director), db: Session = Depends(get_db)):
    month_start = datetime.combine(today().replace(day=1), datetime.min.time(), TZ)
    rows = db.query(CostEntry.agent_key, CostEntry.provider, func.count(), func.sum(CostEntry.tokens_in),
                    func.sum(CostEntry.tokens_out), func.sum(CostEntry.cost_eur)).filter(CostEntry.ts >= month_start)\
        .group_by(CostEntry.agent_key, CostEntry.provider).all()
    per_agent = {a.key: {"agent": a.key, "naam": a.name, "titel": a.title, "budget": a.monthly_budget_eur, "aanroepen": 0,
                         "tokens_in": 0, "tokens_out": 0, "kosten": 0.0, "providers": []}
                 for a in db.query(Agent).order_by(Agent.id).all()}
    for key, prov, n, tin, tout, cost in rows:
        if key in per_agent:
            p = per_agent[key]
            p["aanroepen"] += n
            p["tokens_in"] += int(tin or 0)
            p["tokens_out"] += int(tout or 0)
            p["kosten"] = round(p["kosten"] + float(cost or 0), 4)
            p["providers"].append(prov)
    return {"maand": today().strftime("%Y-%m"), "agents": list(per_agent.values()),
            "totaal": round(sum(p["kosten"] for p in per_agent.values()), 4),
            "opmerking": "Kosten zijn schattingen op basis van tokengebruik en de prijzen in Instellingen → AI."}


@router.get("/system/health")
def system_health(website: bool = True, _: User = Depends(current_user), db: Session = Depends(get_db)):
    return {**it.health(db, include_website=website), "jobs": scheduler.jobs()}


@router.post("/system/backup")
def system_backup(_: User = Depends(require_director), db: Session = Depends(get_db)):
    return it.backup(db).to_dict()


@router.get("/system/backups")
def system_backups(_: User = Depends(require_director), db: Session = Depends(get_db)):
    from ..models import Backup
    return [b.to_dict() for b in db.query(Backup).order_by(Backup.ts.desc()).limit(50).all()]


@router.get("/system/website")
def system_website(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return it.check_website(db)


@router.post("/system/jobs/{job_id}/run")
def run_job(job_id: str, _: User = Depends(require_director)):
    try:
        scheduler.run_now(job_id)
    except KeyError:
        raise HTTPException(404, "Onbekende taak")
    return {"ok": True}
