# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
from sqlalchemy.orm import Session

from .models import AuditLog, Setting


def log(db: Session, actor: str, action: str, entity: str | None = None, entity_id=None, before: dict | None = None,
        after: dict | None = None, ip: str = "", level: str = "info", commit: bool = True) -> None:
    db.add(AuditLog(actor=str(actor)[:200], action=action[:80], entity=entity, entity_id=None if entity_id is None else str(entity_id),
                    before=before, after=after, ip=ip[:64], level=level))
    if commit:
        db.commit()


def diff(before: dict, after: dict) -> tuple[dict, dict]:
    """Alleen gewijzigde velden (wijzigingsgeschiedenis)."""
    keys = {k for k in set(before) | set(after) if before.get(k) != after.get(k)}
    return {k: before.get(k) for k in keys}, {k: after.get(k) for k in keys}


def get_setting(db: Session, key: str, default: dict | None = None) -> dict:
    row = db.get(Setting, key)
    base = dict(default or {})
    if row and isinstance(row.value, dict):
        base.update(row.value)
    return base


def put_setting(db: Session, key: str, value: dict) -> dict:
    row = db.get(Setting, key)
    if row:
        row.value = {**(row.value or {}), **value}
    else:
        row = Setting(key=key, value=value)
        db.add(row)
    db.commit()
    return row.value
