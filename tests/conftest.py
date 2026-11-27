import pytest

import app.auth as auth
from app.auth import CurrentUser, hash_password
from app.db import get_db, init_db
from app.services._common import now_iso


@pytest.fixture(autouse=True)
def fast_hashing(monkeypatch):
    """PBKDF2 at 200k iterations makes tests crawl; production value is untouched."""
    monkeypatch.setattr(auth, "PBKDF2_ITERATIONS", 1_000)


@pytest.fixture
def db_path(tmp_path):
    path = str(tmp_path / "test.db")
    init_db(path)
    return path


@pytest.fixture
def conn(db_path):
    """Autocommit connection to a fresh migrated DB (services are called directly)."""
    with get_db(db_path) as c:
        yield c


@pytest.fixture
def make_user(conn):
    def _make(roll: str, role: str = "student", password: str = "secret123", banned: bool = False):
        salt, pw_hash = hash_password(password)
        conn.execute(
            """
            INSERT INTO users (roll, role, name, banned, salt, password_hash, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (roll, role, f"Name {roll}", int(banned), salt, pw_hash, now_iso()),
        )
        return CurrentUser(roll=roll, role=role, name=f"Name {roll}", banned=banned)

    return _make


@pytest.fixture
def alice(make_user):
    return make_user("S00000001")


@pytest.fixture
def bob(make_user):
    return make_user("S00000002")


@pytest.fixture
def admin(make_user):
    return make_user("admin", role="admin")
