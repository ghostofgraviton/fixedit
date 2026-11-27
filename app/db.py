from contextlib import contextmanager
from pathlib import Path
import sqlite3

from app.config import settings

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"


def _connect(db_path: str) -> sqlite3.Connection:
    if db_path != ":memory:":
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, isolation_level=None, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    return conn


def init_db(db_path: str | None = None) -> None:
    target = db_path or settings.db_path
    conn = _connect(target)
    try:
        if target != ":memory:":
            conn.execute("PRAGMA journal_mode = WAL;")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY,
                applied_at TEXT NOT NULL DEFAULT (datetime('now'))
            ) STRICT;
            """
        )

        applied = {
            row["version"]
            for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
        }

        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            version = sql_file.name
            if version in applied:
                continue
            script = sql_file.read_text(encoding="utf-8")
            conn.execute("BEGIN IMMEDIATE;")
            try:
                conn.executescript(script)
                conn.execute(
                    "INSERT INTO schema_migrations (version) VALUES (?)",
                    (version,),
                )
                conn.execute("COMMIT;")
            except Exception:
                conn.execute("ROLLBACK;")
                raise
    finally:
        conn.close()


@contextmanager
def get_db(db_path: str | None = None, *, write: bool = False):
    target = db_path or settings.db_path
    conn = _connect(target)
    try:
        if write:
            conn.execute("BEGIN IMMEDIATE;")
        yield conn
        if write:
            conn.execute("COMMIT;")
    except Exception:
        if write:
            try:
                conn.execute("ROLLBACK;")
            except sqlite3.Error:
                pass
        raise
    finally:
        conn.close()
