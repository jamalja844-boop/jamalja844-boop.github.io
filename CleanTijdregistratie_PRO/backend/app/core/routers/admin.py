# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Beheer: gebruikers en rollen, logboek, instellingen, API-sleutels, back-ups, bewaartermijnen, privacy, status."""
import secrets
import shutil
from datetime import timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ...config import APP, PERMS, SETTINGS_DEFAULTS
from .. import backup as bk
from ..audit import diff, get_setting, log, put_setting
from ..config import COMPANY, ROLES
from ..crypto import encrypt_str, token_hash
from ..db import get_db, now
from ..hooks import PRIVACY_EXPORTERS, RETENTION_RULES, STATUS_CHECKS, USER_DELETE_GUARDS
from ..mailer import send as send_mail
from ..models import ApiKey, AuditLog, DeviceToken, OutgoingMail, User, UserSession
from ..scheduler import scheduler
from ..security import client_ip, current_user, hash_password, has_perm, new_api_key, password_problems, require

router = APIRouter(prefix="/api/admin", tags=["beheer"])
SECRET_FIELDS = {"password", "smtp_pro_key", "api_key", "secret"}


def is_secret(k: str) -> bool:
    return k in SECRET_FIELDS or k.endswith("_key")


# ------------------------------------------------------------------ gebruikers
class UserIn(BaseModel):
    email: str
    name: str
    role: str
    password: str | None = None
    language: str = "nl"
    person_id: int | None = None
    active: bool = True


@router.get("/roles")
def roles(user: User = Depends(current_user)):
    return [{"key": k, "label": v, "rechten": sorted(PERMS.get(k, [])) if k != "eigenaar" else ["*"]} for k, v in ROLES.items()]


@router.get("/users")
def list_users(user: User = Depends(require("gebruikers")), db: Session = Depends(get_db)):
    return [u.public() for u in db.query(User).order_by(User.name).all()]


@router.post("/users")
def create_user(body: UserIn, request: Request, user: User = Depends(require("gebruikers")), db: Session = Depends(get_db)):
    if body.role not in ROLES:
        raise HTTPException(400, "Onbekende rol")
    if body.role == "eigenaar" and user.role != "eigenaar":
        raise HTTPException(403, "Alleen de eigenaar kan een eigenaar aanmaken")
    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(400, "Ongeldig e-mailadres")
    if db.query(User).filter_by(email=email).first():
        raise HTTPException(409, "E-mailadres bestaat al")
    temp = None
    if body.password:
        probs = password_problems(body.password)
        if probs:
            raise HTTPException(400, "Wachtwoord te zwak: " + ", ".join(probs))
        pw = body.password
    else:
        temp = pw = secrets.token_urlsafe(9) + "7a"
    u = User(email=email, name=body.name.strip(), role=body.role, password_hash=hash_password(pw), language=body.language,
             person_id=body.person_id, active=body.active, must_change_password=True)
    db.add(u)
    db.commit()
    log(db, user.email, "gebruiker_aangemaakt", "user", u.id, after=u.public(), ip=client_ip(request))
    return {**u.public(), "tijdelijk_wachtwoord": temp}


class UserPatch(BaseModel):
    name: str | None = None
    role: str | None = None
    language: str | None = None
    person_id: int | None = None
    active: bool | None = None
    reset_password: bool = False
    reset_2fa: bool = False


@router.patch("/users/{uid}")
def update_user(uid: int, body: UserPatch, request: Request, user: User = Depends(require("gebruikers")),
                db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "Gebruiker niet gevonden")
    if (u.role == "eigenaar" or body.role == "eigenaar") and user.role != "eigenaar":
        raise HTTPException(403, "Alleen de eigenaar kan een eigenaar wijzigen")
    if body.role and body.role not in ROLES:
        raise HTTPException(400, "Onbekende rol")
    before = u.public()
    for f in ("name", "role", "language", "person_id", "active"):
        v = getattr(body, f)
        if v is not None:
            setattr(u, f, v)
    if u.id == user.id and (u.active is False or u.role != before["role"]):
        raise HTTPException(400, "U kunt uw eigen account niet deactiveren of uw eigen rol wijzigen")
    temp = None
    if body.reset_password:
        temp = secrets.token_urlsafe(9) + "7a"
        u.password_hash = hash_password(temp)
        u.must_change_password = True
    if body.reset_2fa:
        u.totp_enabled, u.totp_secret = False, None
    if body.reset_password or body.active is False or body.role:
        for s in db.query(UserSession).filter_by(user_id=u.id):
            s.revoked = True
        for d in db.query(DeviceToken).filter_by(user_id=u.id):
            d.revoked = True
    db.commit()
    b, a = diff(before, u.public())
    log(db, user.email, "gebruiker_gewijzigd", "user", u.id, before=b, after=a, ip=client_ip(request))
    return {**u.public(), "tijdelijk_wachtwoord": temp}


@router.delete("/users/{uid}")
def delete_user(uid: int, bevestig: bool = False, user: User = Depends(require("gebruikers")), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "Gebruiker niet gevonden")
    if not bevestig:
        raise HTTPException(400, "Verwijderen vraagt uitdrukkelijke bevestiging (bevestig=true)")
    if u.id == user.id or u.role == "eigenaar":
        raise HTTPException(400, "Deze gebruiker kan niet worden verwijderd")
    for g in USER_DELETE_GUARDS:
        reason = g(db, u)
        if reason:
            raise HTTPException(409, reason + " Deactiveer het account in plaats van verwijderen.")
    log(db, user.email, "gebruiker_verwijderd", "user", u.id, before=u.public(), commit=False)
    db.delete(u)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ logboek
@router.get("/audit")
def audit(limit: int = 200, entity: str | None = None, entity_id: str | None = None, q: str | None = None,
          user: User = Depends(require("logboek")), db: Session = Depends(get_db)):
    qry = db.query(AuditLog)
    if entity:
        qry = qry.filter(AuditLog.entity == entity)
    if entity_id:
        qry = qry.filter(AuditLog.entity_id == entity_id)
    if q:
        like = f"%{q}%"
        qry = qry.filter((AuditLog.actor.ilike(like)) | (AuditLog.action.ilike(like)))
    return [r.to_dict() for r in qry.order_by(AuditLog.id.desc()).limit(min(limit, 2000))]


# ------------------------------------------------------------------ instellingen
def _mask(v):
    if isinstance(v, dict):
        return {k: ("••••••" if (is_secret(k) and val) else _mask(val)) for k, val in v.items()}
    return v


@router.get("/settings")
def all_settings(user: User = Depends(current_user), db: Session = Depends(get_db)):
    out = {}
    for key, default in SETTINGS_DEFAULTS.items():
        val = get_setting(db, key, default)
        out[key] = _mask(val)
    out["bedrijf"] = COMPANY
    return out


@router.put("/settings/{key}")
def save_setting(key: str, body: dict, request: Request, user: User = Depends(require("instellingen")),
                 db: Session = Depends(get_db)):
    if key not in SETTINGS_DEFAULTS:
        raise HTTPException(404, "Onbekende instelling")
    clean = {}
    for k, v in body.items():
        if k not in SETTINGS_DEFAULTS[key]:
            continue
        if is_secret(k):
            if v in (None, "", "••••••"):
                continue
            v = encrypt_str(str(v))
        clean[k] = v
    before = get_setting(db, key, SETTINGS_DEFAULTS[key])
    val = put_setting(db, key, clean)
    b, a = diff(_mask(before), _mask(val))
    log(db, user.email, "instelling_gewijzigd", "setting", key, before=b, after=a, ip=client_ip(request))
    return _mask(val)


# ------------------------------------------------------------------ API-sleutels
class KeyIn(BaseModel):
    name: str
    scopes: list[str]


@router.get("/api-keys")
def keys(user: User = Depends(require("api_sleutels")), db: Session = Depends(get_db)):
    return {"beschikbare_rechten": APP.get("api_scopes", {}),
            "sleutels": [k.to_dict(exclude=("key_hash",)) for k in db.query(ApiKey).order_by(ApiKey.id.desc())]}


@router.post("/api-keys")
def create_key(body: KeyIn, user: User = Depends(require("api_sleutels")), db: Session = Depends(get_db)):
    allowed = set(APP.get("api_scopes", {}))
    bad = [s for s in body.scopes if s not in allowed]
    if bad or not body.scopes:
        raise HTTPException(400, f"Ongeldige rechten: {bad or 'geen gekozen'}")
    raw = new_api_key()
    k = ApiKey(name=body.name[:120], prefix=raw[:14], key_hash=token_hash(raw), scopes=body.scopes, created_by=user.email)
    db.add(k)
    db.commit()
    log(db, user.email, "api_sleutel_aangemaakt", "api_key", k.id, after={"name": k.name, "scopes": k.scopes})
    return {**k.to_dict(exclude=("key_hash",)), "sleutel": raw, "let_op": "Deze sleutel wordt maar één keer getoond."}


@router.delete("/api-keys/{kid}")
def revoke_key(kid: int, user: User = Depends(require("api_sleutels")), db: Session = Depends(get_db)):
    k = db.get(ApiKey, kid)
    if not k:
        raise HTTPException(404, "Niet gevonden")
    k.revoked = True
    db.commit()
    log(db, user.email, "api_sleutel_ingetrokken", "api_key", k.id)
    return {"ok": True}


# ------------------------------------------------------------------ back-ups
@router.get("/backups")
def backups(user: User = Depends(require("backups"))):
    return {"backups": bk.list_backups(), "map": str(bk.backups_dir().resolve())}


@router.post("/backups")
def make_backup(user: User = Depends(require("backups")), db: Session = Depends(get_db)):
    try:
        p = bk.create_backup("handmatig")
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, f"Back-up mislukt: {e}")
    log(db, user.email, "backup_gemaakt", "backup", p.name)
    return {"naam": p.name}


def _backup_path(name: str) -> Path:
    p = (bk.backups_dir() / name).resolve()
    if p.parent != bk.backups_dir().resolve() or not p.exists():
        raise HTTPException(404, "Back-up niet gevonden")
    return p


@router.get("/backups/{name}")
def download_backup(name: str, user: User = Depends(require("backups"))):
    return FileResponse(_backup_path(name), filename=name, media_type="application/zip")


@router.post("/backups/{name}/restore")
def restore(name: str, bevestig: bool = False, user: User = Depends(require("backups")), db: Session = Depends(get_db)):
    if user.role not in ("eigenaar", "administrator"):
        raise HTTPException(403, "Alleen eigenaar of administrator kan herstellen")
    if not bevestig:
        raise HTTPException(400, "Herstellen overschrijft de huidige gegevens. Bevestig expliciet (bevestig=true).")
    p = _backup_path(name)
    actor = user.email
    db.close()
    try:
        bk.create_backup("voor-herstel")
        bk.restore_backup(p)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, f"Herstel mislukt: {e}")
    from ..db import SessionLocal
    with SessionLocal() as s2:
        log(s2, actor, "backup_hersteld", "backup", name, level="waarschuwing")
    return {"ok": True}


@router.post("/backups/upload")
async def upload_backup(file: UploadFile = File(...), user: User = Depends(require("backups"))):
    name = Path(file.filename or "upload.zip").name
    if not name.endswith(".zip"):
        raise HTTPException(400, "Alleen .zip back-ups")
    target = bk.backups_dir() / f"geupload-{name}"
    with target.open("wb") as fh:
        shutil.copyfileobj(file.file, fh)
    return {"naam": target.name}


# ------------------------------------------------------------------ bewaartermijnen
@router.get("/retention")
def retention(user: User = Depends(require("instellingen")), db: Session = Depends(get_db)):
    cfg = get_setting(db, "bewaartermijnen", {})
    return [{"sleutel": k, "omschrijving": label, "dagen": cfg.get(k, d), "standaard": d} for k, label, d, _ in RETENTION_RULES]


@router.put("/retention")
def set_retention(body: dict, user: User = Depends(require("instellingen")), db: Session = Depends(get_db)):
    valid = {k for k, *_ in RETENTION_RULES}
    clean = {k: int(v) for k, v in body.items() if k in valid and int(v) >= 30}
    put_setting(db, "bewaartermijnen", clean)
    log(db, user.email, "bewaartermijnen_gewijzigd", "setting", "bewaartermijnen", after=clean)
    return retention(user, db)


def run_retention(db: Session) -> dict:
    cfg = get_setting(db, "bewaartermijnen", {})
    out = {}
    for k, label, d, f in RETENTION_RULES:
        cutoff = now() - timedelta(days=int(cfg.get(k, d)))
        out[k] = f(db, cutoff)
    db.commit()
    return out


@router.post("/retention/run")
def retention_now(user: User = Depends(require("instellingen")), db: Session = Depends(get_db)):
    res = run_retention(db)
    log(db, user.email, "bewaartermijnen_uitgevoerd", after=res)
    return res


# ------------------------------------------------------------------ privacy
@router.get("/privacy/me")
def privacy_me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Inzageverzoek (AVG art. 15): alle gegevens die deze applicatie over de ingelogde gebruiker bewaart."""
    out = {"gebruiker": user.public(),
           "sessies": [s.to_dict() for s in db.query(UserSession).filter_by(user_id=user.id)],
           "logboek": [a.to_dict() for a in db.query(AuditLog).filter_by(actor=user.email).order_by(AuditLog.id.desc()).limit(500)]}
    for f in PRIVACY_EXPORTERS:
        out.update(f(db, user))
    log(db, user.email, "privacy_export", "user", user.id)
    return out


# ------------------------------------------------------------------ uitgaande e-mail (alleen na goedkeuring)
@router.get("/mail")
def outbox(user: User = Depends(require("mail")), db: Session = Depends(get_db)):
    return [m.to_dict() for m in db.query(OutgoingMail).order_by(OutgoingMail.id.desc()).limit(300)]


@router.post("/mail/{mid}/send")
def approve_send(mid: int, user: User = Depends(require("mail")), db: Session = Depends(get_db)):
    m = db.get(OutgoingMail, mid)
    if not m:
        raise HTTPException(404, "Niet gevonden")
    if m.status == "verzonden":
        raise HTTPException(409, "Al verzonden")
    send_mail(db, m, user.email)
    log(db, user.email, "mail_verzonden" if m.status == "verzonden" else "mail_mislukt", "mail", m.id,
        after={"to": m.to, "subject": m.subject, "status": m.status, "error": m.error})
    return m.to_dict()


@router.delete("/mail/{mid}")
def discard_mail(mid: int, user: User = Depends(require("mail")), db: Session = Depends(get_db)):
    m = db.get(OutgoingMail, mid)
    if not m or m.status == "verzonden":
        raise HTTPException(400, "Alleen concepten kunnen worden weggegooid")
    db.delete(m)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ systeemstatus
@router.get("/status")
def status(user: User = Depends(current_user), db: Session = Depends(get_db)):
    checks = []
    try:
        bk.find_tool("pg_dump")
        checks.append({"naam": "PostgreSQL-tools (back-up)", "ok": True, "detail": "pg_dump gevonden"})
    except RuntimeError as e:
        checks.append({"naam": "PostgreSQL-tools (back-up)", "ok": False, "detail": str(e)})
    for f in STATUS_CHECKS:
        try:
            checks.append(f(db))
        except Exception as e:  # noqa: BLE001
            checks.append({"naam": f.__name__, "ok": False, "detail": str(e)})
    return {"app": APP, "taken": scheduler.status() if has_perm(user, "instellingen") else [], "controles": checks}
