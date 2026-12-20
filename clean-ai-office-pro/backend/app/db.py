from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

_kwargs = {"pool_pre_ping": True}
if settings.database_url.startswith("sqlite"):
    _kwargs = {"connect_args": {"check_same_thread": False}}

engine = create_engine(settings.database_url, **_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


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
