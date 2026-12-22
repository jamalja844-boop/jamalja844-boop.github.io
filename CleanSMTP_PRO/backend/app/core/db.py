# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
from datetime import date, datetime, time, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from ..config import settings

engine = create_engine(settings.database_url, pool_pre_ping=True, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
TZ = ZoneInfo(settings.timezone)


def now() -> datetime:
    return datetime.now(timezone.utc)


def local_now() -> datetime:
    return datetime.now(TZ)


def today() -> date:
    return local_now().date()


class Base(DeclarativeBase):
    def to_dict(self, exclude: tuple[str, ...] = ()) -> dict:
        out = {}
        for col in inspect(self).mapper.column_attrs:
            if col.key in exclude:
                continue
            v = getattr(self, col.key)
            if isinstance(v, (datetime, date, time)):
                v = v.isoformat()
            elif isinstance(v, Decimal):
                v = float(v)
            out[col.key] = v
        return out


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
