"""Engine / session factory. Works with PostgreSQL (production) and SQLite (local dev & tests)."""
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


def _make_engine(url: str):
    kwargs: dict = {"pool_pre_ping": True}
    is_sqlite = url.startswith("sqlite")
    is_memory = ":memory:" in url
    if is_sqlite:
        kwargs["connect_args"] = {"check_same_thread": False, "timeout": 30}
    engine = create_engine(url, **kwargs)
    if is_sqlite:
        @event.listens_for(engine, "connect")
        def _sqlite_pragmas(dbapi_conn, _):  # enforce ON DELETE CASCADE & concurrency safety
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.execute("PRAGMA busy_timeout=5000")
            if not is_memory:
                cur.execute("PRAGMA journal_mode=WAL")
            cur.close()
    return engine


engine = _make_engine(get_settings().database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def configure_engine(url: str) -> None:
    """Re-bind the session factory (used by tests)."""
    global engine
    engine.dispose()
    engine = _make_engine(url)
    SessionLocal.configure(bind=engine)


def init_db() -> None:
    from sqlalchemy import inspect, text
    from app.database import models  # noqa: F401  (register models)
    Base.metadata.create_all(bind=engine)
    # Safe additive migrations for existing local SQLite & PostgreSQL databases
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    if "users" in tables:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        if "gemini_key_encrypted" not in user_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE users ADD COLUMN gemini_key_encrypted TEXT"))
        if "email_verified" not in user_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE users ADD COLUMN email_verified BOOLEAN DEFAULT FALSE"))
    if "analysis" in tables:
        analysis_cols = {c["name"] for c in inspector.get_columns("analysis")}
        if "total_lines" not in analysis_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE analysis ADD COLUMN total_lines INTEGER DEFAULT 0"))


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
