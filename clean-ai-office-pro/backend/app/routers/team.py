"""AI-commandocentrum: doelen geven aan het AI-team, volgen en ingrijpen. Alleen voor de directeur."""
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core import log, put_setting
from ..db import SessionLocal, get_db
from ..models import AgentTask, User, Workflow
from ..security import require_director
from ..services import team

router = APIRouter(prefix="/api/team")


def werkronde() -> None:
    db = SessionLocal()
    try:
        team.tick(db)
    finally:
        db.close()


def _haal(db: Session, model, oid: int):
    o = db.get(model, oid)
    if not o or (model is Workflow and o.type != "team") or (model is AgentTask and not o.action):
        raise HTTPException(404, "Niet gevonden")
    return o


class DoelIn(BaseModel):
    tekst: str = Field(min_length=3, max_length=2000)


@router.get("/overzicht")
def overzicht(_: User = Depends(require_director), db: Session = Depends(get_db)):
    return team.overzicht(db)


@router.post("/plan")
def voorbeeld(body: DoelIn, _: User = Depends(require_director)):
    """Laat zien hoe het doel wordt verdeeld, zonder iets te starten."""
    return team.plan(body.tekst)


@router.post("/doelen")
def nieuw_doel(body: DoelIn, bg: BackgroundTasks, u: User = Depends(require_director), db: Session = Depends(get_db)):
    wf = team.start_goal(db, body.tekst.strip(), u.email)
    bg.add_task(werkronde)
    return wf.to_dict()


@router.post("/doelen/{wid}/stop")
def stop(wid: int, u: User = Depends(require_director), db: Session = Depends(get_db)):
    team.annuleer(db, _haal(db, Workflow, wid), u.email)
    return {"ok": True}


class OpnieuwIn(BaseModel):
    aanvulling: str | None = Field(None, max_length=1000)


@router.post("/taken/{tid}/opnieuw")
def opnieuw(tid: int, body: OpnieuwIn, bg: BackgroundTasks, u: User = Depends(require_director), db: Session = Depends(get_db)):
    t = _haal(db, AgentTask, tid)
    try:
        team.opnieuw(db, t, body.aanvulling)
    except ValueError as e:
        raise HTTPException(409, str(e))
    log(db, u.email, "teamtaak_opnieuw", "task", t.id)
    bg.add_task(werkronde)
    return team.taak_dict(t)


@router.post("/taken/{tid}/afhandelen")
def afhandelen(tid: int, u: User = Depends(require_director), db: Session = Depends(get_db)):
    """De directeur heeft dit zelf opgelost."""
    t = _haal(db, AgentTask, tid)
    if t.status != "mislukt" and not (t.status == "wachtend" and not t.approval_ids):
        raise HTTPException(409, "Deze taak wacht niet op u")
    t.params = {k: v for k, v in (t.params or {}).items() if k != "command_id"}
    team._zet(db, t, "gereed", "Door de directeur zelf afgehandeld.")
    log(db, u.email, "teamtaak_zelf_afgehandeld", "task", t.id)
    return team.taak_dict(t)


class InstellingIn(BaseModel):
    autonoom: bool


@router.put("/instelling")
def instelling(body: InstellingIn, bg: BackgroundTasks, u: User = Depends(require_director), db: Session = Depends(get_db)):
    put_setting(db, "ai_team", {"autonoom": body.autonoom})
    log(db, u.email, "ai_team_instelling", details=body.model_dump())
    if body.autonoom:
        bg.add_task(werkronde)
    return body
