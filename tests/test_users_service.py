import pytest
from fastapi import HTTPException

from app.schemas import PasswordChangeRequest, PasswordResetRequest, UserCreateRequest
from app.services import users


def err(exc_info) -> int:
    return exc_info.value.status_code


def test_login_ok_and_session_created(conn, alice):
    token, expires, summary = users.login(conn, "S00000001", "secret123")
    assert token and expires
    assert summary["roll"] == "S00000001" and summary["banned"] is False
    assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 1


def test_login_wrong_password_and_unknown_user_look_the_same(conn, alice):
    with pytest.raises(HTTPException) as a:
        users.login(conn, "S00000001", "nope")
    with pytest.raises(HTTPException) as b:
        users.login(conn, "ghost", "nope")
    assert err(a) == err(b) == 401
    assert a.value.detail == b.value.detail


def test_banned_student_cannot_login(conn, make_user):
    make_user("S00000009", banned=True)
    with pytest.raises(HTTPException) as e:
        users.login(conn, "S00000009", "secret123")
    assert err(e) == 403


def test_create_user_rules(conn, admin, alice):
    with pytest.raises(HTTPException) as e:
        users.create_user(conn, alice, UserCreateRequest(roll="S00000003", role="student"))
    assert err(e) == 403
    with pytest.raises(HTTPException) as e:
        users.create_user(conn, admin, UserCreateRequest(roll="short", role="student"))
    assert err(e) == 422
    with pytest.raises(HTTPException) as e:
        users.create_user(conn, admin, UserCreateRequest(roll="S00000001", role="student"))
    assert err(e) == 409
    ok = users.create_user(conn, admin, UserCreateRequest(roll="warden1", role="admin", name="W"))
    assert ok["role"] == "admin"
    assert conn.execute("SELECT action FROM audit_log").fetchone()[0] == "user.create"
    # new user can log in with the default password
    users.login(conn, "warden1", "password123")


def test_ban_revokes_sessions_and_is_audited(conn, admin, alice):
    users.login(conn, "S00000001", "secret123")
    out = users.set_ban(conn, admin, "S00000001", True)
    assert out["banned"] is True
    assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0
    users.set_ban(conn, admin, "S00000001", False)
    actions = [r[0] for r in conn.execute("SELECT action FROM audit_log ORDER BY id")]
    assert actions == ["user.ban", "user.unban"]


def test_cannot_ban_admin_or_unknown_or_as_student(conn, admin, alice):
    with pytest.raises(HTTPException) as e:
        users.set_ban(conn, admin, "admin", True)
    assert err(e) == 400
    with pytest.raises(HTTPException) as e:
        users.set_ban(conn, admin, "nobody", True)
    assert err(e) == 404
    with pytest.raises(HTTPException) as e:
        users.set_ban(conn, alice, "S00000001", True)
    assert err(e) == 403


def test_change_password_keeps_current_session_only(conn, alice):
    keep, _, _ = users.login(conn, "S00000001", "secret123")
    users.login(conn, "S00000001", "secret123")  # second device
    with pytest.raises(HTTPException) as e:
        users.change_password(conn, alice, PasswordChangeRequest(old_password="bad", new_password="newpass1"))
    assert err(e) == 400
    users.change_password(
        conn, alice, PasswordChangeRequest(old_password="secret123", new_password="newpass1"), keep_token=keep
    )
    assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 1
    users.login(conn, "S00000001", "newpass1")
    with pytest.raises(HTTPException):
        users.login(conn, "S00000001", "secret123")


def test_reset_password_admin_only(conn, admin, alice):
    users.login(conn, "S00000001", "secret123")
    with pytest.raises(HTTPException) as e:
        users.reset_password(conn, alice, "S00000001", PasswordResetRequest(new_password="hacked1"))
    assert err(e) == 403
    users.reset_password(conn, admin, "S00000001", PasswordResetRequest(new_password="fresh123"))
    assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0
    users.login(conn, "S00000001", "fresh123")


def test_summary_counts_and_list_users(conn, admin, alice):
    from app.schemas import IssueCreateRequest
    from app.services import issues

    issues.create_issue(conn, alice, IssueCreateRequest(title="Leaky tap", body="Tap leaks badly"))
    s = users.user_summary(conn, "S00000001")
    assert s["raised_count"] == 1 and s["subscribed_count"] == 1
    assert {u["roll"] for u in users.list_users(conn, admin)} == {"admin", "S00000001"}
    with pytest.raises(HTTPException):
        users.list_users(conn, alice)
