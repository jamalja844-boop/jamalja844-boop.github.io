from datetime import date, datetime, time, timezone
from decimal import Decimal

from sqlalchemy import DateTime, create_engine, event, inspect
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.types import TypeDecorator

from .config import settings

_kwargs = {"pool_pre_ping": True}
if settings.database_url.startswith("sqlite"):
    _kwargs = {"connect_args": {"check_same_thread": False, "timeout": 30}}

engine = create_engine(settings.database_url, **_kwargs)
if engine.dialect.name == "sqlite":  # proefomgeving: lezen en schrijven tegelijk toestaan
    @event.listens_for(engine, "connect")
    def _wal(conn, _):
        conn.execute("PRAGMA journal_mode=WAL")

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class UtcDateTime(TypeDecorator):
    """SQLite kent geen tijdzones: bewaar daar UTC en lees het als UTC terug. PostgreSQL blijft ongewijzigd."""
    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is not None and value.tzinfo and dialect.name == "sqlite":
            return value.astimezone(timezone.utc)
        return value

    def process_result_value(self, value, dialect):
        return value.replace(tzinfo=timezone.utc) if value is not None and value.tzinfo is None else value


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
