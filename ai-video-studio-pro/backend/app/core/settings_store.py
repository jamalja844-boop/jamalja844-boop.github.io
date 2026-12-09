from typing import Any

from sqlalchemy.orm import Session

from app.models import Setting

DEFAULTS: dict[str, Any] = {
    # Hard spending limits for paid providers (USD). Paid steps never start above these.
    "budget.monthly_limit": 0.0,
    "budget.per_project_default": 0.0,
    "budget.require_approval": True,
    "license.commercial_enabled": False,
    "defaults.language": "nl",
    "defaults.resolution": "1080p",
}


def get_setting(db: Session, key: str) -> Any:
    s = db.get(Setting, key)
    return s.value if s is not None else DEFAULTS.get(key)


def set_setting(db: Session, key: str, value: Any) -> None:
    s = db.get(Setting, key)
    if s is None:
        db.add(Setting(key=key, value=value))
    else:
        s.value = value
    db.flush()


def all_settings(db: Session) -> dict[str, Any]:
    out = dict(DEFAULTS)
    for s in db.query(Setting).all():
        out[s.key] = s.value
    return out
