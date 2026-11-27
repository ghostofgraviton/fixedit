from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import auth as auth_mod
from app import db as db_mod
from app.config import Settings
from app.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    db_file = str(tmp_path / "test_api.db")
    test_settings = Settings(
        env="test",
        pepper="test-pepper-secret",
        db_path=db_file,
        session_days=7,
    )
    monkeypatch.setattr(db_mod, "settings", test_settings)
    monkeypatch.setattr(auth_mod, "settings", test_settings)

    db_mod.init_db(db_file)
    salt, pw_hash = auth_mod.hash_password("adminpass")
    now = datetime.now(timezone.utc).isoformat()
    with db_mod.get_db(db_file, write=True) as conn:
        conn.execute(
            """
            INSERT INTO users (roll, role, name, banned, salt, password_hash, created_at)
            VALUES (?, 'admin', ?, 0, ?, ?, ?)
            """,
            ("warden", "Hostel Warden", salt, pw_hash, now),
        )

    with TestClient(app) as c:
        yield c


def _login(client: TestClient, roll: str, password: str):
    return client.post("/api/v1/auth/login", json={"roll": roll, "password": password})


def test_health_and_unauthenticated_guard(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/issues").status_code == 401


def test_login_logout_and_password_change(client):
    bad = _login(client, "warden", "wrongpass")
    assert bad.status_code == 401

    ok = _login(client, "warden", "adminpass")
    assert ok.status_code == 200
    assert ok.json()["roll"] == "warden"
    assert ok.json()["role"] == "admin"
    assert "fixedit_session" in client.cookies

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["name"] == "Hostel Warden"

    chg = client.patch(
        "/api/v1/auth/password",
        json={"old_password": "adminpass", "new_password": "newpassword123"},
    )
    assert chg.status_code == 204
    # Current session stays valid after password change
    assert client.get("/api/v1/auth/me").status_code == 200

    out = client.post("/api/v1/auth/logout")
    assert out.status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401

    assert _login(client, "warden", "newpassword123").status_code == 200


def test_admin_users_permissions_and_ban_enforcement(client):
    assert _login(client, "warden", "adminpass").status_code == 200

    # Create a student
    res = client.post(
        "/api/v1/users",
        json={
            "roll": "IC2026006",
            "role": "student",
            "name": "Geeth",
            "password": "studpass",
        },
    )
    assert res.status_code == 201
    assert res.json()["roll"] == "IC2026006"

    users = client.get("/api/v1/users")
    assert users.status_code == 200
    rolls = {u["roll"] for u in users.json()}
    assert {"warden", "IC2026006"} <= rolls

    # Log in as student in a separate client
    with TestClient(app) as student_client:
        assert _login(student_client, "IC2026006", "studpass").status_code == 200
        # Student cannot access admin routes
        assert student_client.get("/api/v1/users").status_code == 403

        # Admin bans the student
        ban = client.patch("/api/v1/users/IC2026006/ban", json={"banned": True})
        assert ban.status_code == 200
        assert ban.json()["banned"] is True

        # Student's active session is immediately blocked
        assert student_client.get("/api/v1/auth/me").status_code in (401, 403)
        assert _login(student_client, "IC2026006", "studpass").status_code == 403

        # Admin unbans and resets password
        assert client.patch("/api/v1/users/IC2026006/ban", json={"banned": False}).status_code == 200
        assert client.post(
            "/api/v1/users/IC2026006/reset-password",
            json={"new_password": "resetpass"},
        ).status_code == 204
        assert _login(student_client, "IC2026006", "resetpass").status_code == 200


def test_full_issue_comment_vote_and_accept_flow(client):
    assert _login(client, "warden", "adminpass").status_code == 200
    for roll in ("IC2026006", "IC2026007"):
        assert (
            client.post(
                "/api/v1/users",
                json={"roll": roll, "role": "student", "password": "password123"},
            ).status_code
            == 201
        )

    with TestClient(app) as s1, TestClient(app) as s2:
        assert _login(s1, "IC2026006", "password123").status_code == 200
        assert _login(s2, "IC2026007", "password123").status_code == 200

        # Student 1 creates an issue
        created = s1.post(
            "/api/v1/issues",
            json={
                "title": "Hot water tap leaking in B-block",
                "body": "Second floor washroom tap has been dripping since morning.",
                "tags": ["Water", "Maintenance"],
                "block": "B",
                "floor": "2",
                "room": "Washroom",
                "priority": "urgent",
            },
        )
        assert created.status_code == 201
        uid = created.json()["uid"]
        assert created.json()["is_subscribed"] is True
        assert set(created.json()["tags"]) == {"water", "maintenance"}

        # Subscriptions endpoint includes the newly created issue
        subs = s1.get("/api/v1/me/subscriptions")
        assert subs.status_code == 200
        assert uid in subs.json()

        # Similar issues search finds it
        sim = s2.post(
            "/api/v1/issues/similar",
            json={"title": "Hot water tap leaking B-block", "body": "washroom dripping"},
        )
        assert sim.status_code == 200
        assert any(m["uid"] == uid for m in sim.json())

        # Student 2 subscribes and posts a proposed solution
        sub2 = s2.post(f"/api/v1/issues/{uid}/subscribe")
        assert sub2.status_code == 200
        assert sub2.json()["subs_count"] == 2

        sol = s2.post(
            f"/api/v1/issues/{uid}/comments",
            json={"body": "Tightened the washer valve under the sink.", "is_solution": True},
        )
        assert sol.status_code == 201
        cno = sol.json()["comment_no"]

        # Student 1 votes and unvotes on the solution
        v1 = s1.post(f"/api/v1/issues/{uid}/comments/{cno}/vote")
        assert v1.status_code == 200
        assert v1.json()["votes_count"] == 1
        assert v1.json()["has_voted"] is True

        uv1 = s1.delete(f"/api/v1/issues/{uid}/comments/{cno}/vote")
        assert uv1.status_code == 200
        assert uv1.json()["votes_count"] == 0
        assert uv1.json()["has_voted"] is False

        # Admin accepts the solution and closes the issue
        acc = client.patch(f"/api/v1/issues/{uid}/accept/{cno}")
        assert acc.status_code == 200
        assert acc.json()["accepted_comment_no"] == cno

        closed = client.patch(f"/api/v1/issues/{uid}/status", json={"status": "closed"})
        assert closed.status_code == 200
        assert closed.json()["status"] == "closed"

        # Commenting on a closed issue is rejected
        blocked = s1.post(
            f"/api/v1/issues/{uid}/comments",
            json={"body": "Trying to comment after close", "is_solution": False},
        )
        assert blocked.status_code == 409

        # Admin deletes the issue
        deleted = client.delete(f"/api/v1/issues/{uid}")
        assert deleted.status_code == 204
        assert client.get(f"/api/v1/issues/{uid}").status_code == 404
