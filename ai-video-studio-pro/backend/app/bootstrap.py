"""Startup tasks: DB migrations, plugin loading, first admin, built-in local providers."""

from __future__ import annotations

import logging
from pathlib import Path

from sqlalchemy import func, select

from app.config import get_settings
from app.core.security import hash_password
from app.db import session_factory
from app.models import AIModel, Provider, Role, User
from app.providers.registry import load_plugins

log = logging.getLogger(__name__)
BACKEND_DIR = Path(__file__).resolve().parents[1]
_initialized = False

BUILTIN = [
    # (provider name, kind, base_url, [(model name, capability, model_ref, params)])
    ("FFmpeg (lokaal)", "ffmpeg_local", "", [
        ("Titelkaart (geen AI)", "text_to_image", "card", {}),
        ("Ken Burns-animatie (geen AI)", "image_to_video", "kenburns", {}),
        ("Lanczos-upscale (geen AI)", "upscale", "lanczos", {}),
    ]),
    ("eSpeak NG (lokaal)", "espeak", "", [("eSpeak stem (geen AI)", "tts", "", {})]),
    # Natural neural voices. Listed but not downloaded: an admin installs one (about 60 MB) from AI-modellen.
    ("Piper (lokaal)", "piper", "", [
        ("Piper Pim, Nederlands (man)", "tts", "nl_NL-pim-medium", {}),
        ("Piper Ronnie, Nederlands (man)", "tts", "nl_NL-ronnie-medium", {}),
        ("Piper Nathalie, Vlaams (vrouw)", "tts", "nl_BE-nathalie-medium", {}),
        ("Piper Lessac, Engels (vrouw)", "tts", "en_US-lessac-medium", {}),
    ]),
]
NOT_DOWNLOADED = {"piper"}


def migrate() -> None:
    from alembic.config import Config

    from alembic import command

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", get_settings().database_url)
    command.upgrade(cfg, "head")


def ensure_builtin_providers(db) -> None:
    for name, kind, url, models in BUILTIN:
        p = db.scalar(select(Provider).where(Provider.kind == kind))
        if p is None:
            p = Provider(name=name, kind=kind, base_url=url, config={}, is_paid=False)
            db.add(p)
            db.flush()
        for mname, cap, ref, params in models:
            if not db.scalar(select(AIModel).where(AIModel.provider_id == p.id, AIModel.capability == cap,
                                                   AIModel.model_ref == ref)):
                state = "not_installed" if kind in NOT_DOWNLOADED else "installed"
                db.add(AIModel(provider_id=p.id, name=mname, capability=cap, model_ref=ref, params=params,
                               install_state=state, max_clip_seconds=60))
    db.commit()


def ensure_admin(db) -> None:
    s = get_settings()
    if db.scalar(select(func.count()).select_from(User)):
        return
    if s.bootstrap_admin_email and s.bootstrap_admin_password:
        db.add(User(email=s.bootstrap_admin_email.lower(), full_name="Administrator",
                    password_hash=hash_password(s.bootstrap_admin_password), role=Role.admin))
        db.commit()
        log.warning("Created bootstrap admin %s", s.bootstrap_admin_email)


def init_app_state(run_migrations: bool = True) -> None:
    global _initialized
    if _initialized:
        return
    if run_migrations:
        migrate()
    load_plugins(BACKEND_DIR / "plugins")
    with session_factory()() as db:
        ensure_builtin_providers(db)
        ensure_admin(db)
    _initialized = True
