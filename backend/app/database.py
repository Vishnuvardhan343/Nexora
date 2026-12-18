import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

_BACKEND_DIR = Path(__file__).resolve().parents[1]
_DEFAULT_DB = f"sqlite:///{(_BACKEND_DIR / 'nexora.db').as_posix()}"
_RAW_DB_URL = os.getenv("DATABASE_URL", _DEFAULT_DB)
if _RAW_DB_URL in ("sqlite:///./nexora.db", "sqlite:///nexora.db"):
    DATABASE_URL = _DEFAULT_DB
else:
    DATABASE_URL = _RAW_DB_URL

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """Yield a SQLAlchemy database session and close it after use."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
