from __future__ import annotations

import json
from datetime import timedelta

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..agents.ops import collect_analytics
from ..config import get_settings
from ..db import get_db, utcnow
from ..models import LANGUAGES, Channel, User
from ..providers import youtube
from ..providers.base import ProviderError
from ..security import audit, encrypt, get_current_user, require_editor

router = APIRouter(prefix="/api", tags=["channels"])


class ChannelIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    youtube_channel_id: str | None = Field(default=None, max_length=64)
    language: str = "nl"
    niche: str = ""
    description: str = ""
    target_audience: str = ""


class ChannelOut(ChannelIn):
    id: int
    connected: bool
    connected_at: str | None
    project_count: int


def to_out(c: Channel) -> ChannelOut:
    return ChannelOut(id=c.id, name=c.name, youtube_channel_id=c.youtube_channel_id, language=c.language,
                      niche=c.niche, description=c.description, target_audience=c.target_audience,
                      connected=bool(c.oauth_token_enc), connected_at=c.connected_at.isoformat() if c.connected_at
                      else None, project_count=len(c.projects))


def get_channel(db: Session, channel_id: int) -> Channel:
    c = db.get(Channel, channel_id)
    if not c:
        raise HTTPException(404, "Kanaal niet gevonden")
    return c


@router.get("/channels", response_model=list[ChannelOut])
def list_channels(_: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [to_out(c) for c in db.query(Channel).order_by(Channel.name).all()]


@router.post("/channels", response_model=ChannelOut, status_code=201)
def create_channel(body: ChannelIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    if body.language not in LANGUAGES:
        raise HTTPException(400, "Ongeldige taal")
    c = Channel(**body.model_dump(), created_by=user.id)
    db.add(c)
    db.flush()
    audit(db, user, "channel_created", "channel", c.id)
    db.commit()
    return to_out(c)


@router.put("/channels/{channel_id}", response_model=ChannelOut)
def update_channel(channel_id: int, body: ChannelIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    c = get_channel(db, channel_id)
    if body.language not in LANGUAGES:
        raise HTTPException(400, "Ongeldige taal")
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    audit(db, user, "channel_updated", "channel", c.id)
    db.commit()
    return to_out(c)


@router.delete("/channels/{channel_id}", status_code=204)
def delete_channel(channel_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    c = get_channel(db, channel_id)
    audit(db, user, "channel_deleted", "channel", c.id, name=c.name)
    db.delete(c)
    db.commit()


@router.get("/channels/{channel_id}/stats")
def channel_stats(channel_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = get_channel(db, channel_id)
    if not c.youtube_channel_id:
        raise HTTPException(400, "Vul eerst het YouTube-kanaal-ID in")
    try:
        return youtube.channel_stats(c.youtube_channel_id)
    except ProviderError as exc:
        raise HTTPException(502 if exc.retryable else 400, str(exc))


# ---------- OAuth-koppeling ----------

@router.post("/channels/{channel_id}/oauth/start")
def oauth_start(channel_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    get_channel(db, channel_id)
    state = jwt.encode({"cid": channel_id, "uid": user.id, "exp": utcnow() + timedelta(minutes=15)},
                       get_settings().jwt_secret, algorithm="HS256")
    try:
        return {"url": youtube.oauth_url(state)}
    except ProviderError as exc:
        raise HTTPException(400, str(exc))


@router.get("/youtube/oauth/callback")
def oauth_callback(code: str | None = None, state: str | None = None, error: str | None = None,
                   db: Session = Depends(get_db)):
    front = get_settings().frontend_url
    if error or not code or not state:
        return RedirectResponse(f"{front}/channels?oauth=error")
    try:
        data = jwt.decode(state, get_settings().jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        return RedirectResponse(f"{front}/channels?oauth=invalid_state")
    c = db.get(Channel, data["cid"])
    if not c:
        return RedirectResponse(f"{front}/channels?oauth=error")
    try:
        token = youtube.exchange_code(code)
        me = youtube.my_channel(token)
    except ProviderError:
        return RedirectResponse(f"{front}/channels?oauth=error")
    c.oauth_token_enc = encrypt(json.dumps(token))
    c.youtube_channel_id = me["id"]
    c.connected_at = utcnow()
    db.add(c)
    audit(db, db.get(User, data["uid"]), "channel_oauth_connected", "channel", c.id, youtube_channel=me["id"])
    db.commit()
    return RedirectResponse(f"{front}/channels?oauth=connected")


@router.post("/channels/{channel_id}/oauth/disconnect")
def oauth_disconnect(channel_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    c = get_channel(db, channel_id)
    c.oauth_token_enc, c.connected_at = None, None
    audit(db, user, "channel_oauth_disconnected", "channel", c.id)
    db.commit()
    return {"ok": True}


@router.get("/channels/{channel_id}/analytics")
def channel_analytics(channel_id: int, days: int = 28, video_id: str | None = None,
                      _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = get_channel(db, channel_id)
    try:
        return collect_analytics(db, c, video_id, days=max(1, min(days, 365)))
    except ProviderError as exc:
        raise HTTPException(502 if exc.retryable else 400, str(exc))
