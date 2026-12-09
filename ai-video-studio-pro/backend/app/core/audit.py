from sqlalchemy.orm import Session

from app.models import AuditLog


def audit(db: Session, user_id: str | None, action: str, **detail) -> None:
    db.add(AuditLog(user_id=user_id, action=action, detail=detail))
