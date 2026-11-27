import sqlite3

from fastapi import HTTPException

from app.auth import (
    CurrentUser,
    create_session,
    hash_password,
    hash_session_token,
    verify_password,
)
from app.schemas import PasswordChangeRequest, PasswordResetRequest, UserCreateRequest

from ._common import audit, now_iso, require_admin_user

STUDENT_ROLL_LEN = 9
# Used to burn the same CPU time when a roll doesn't exist (no user enumeration by timing).
_DUMMY_SALT = "00" * 16
_DUMMY_HASH = "00" * 32

_SUMMARY_SQL = """
SELECT u.roll, u.role, u.name, u.banned,
       (SELECT COUNT(*) FROM issues WHERE author = u.roll)        AS raised_count,
       (SELECT COUNT(*) FROM subscriptions WHERE roll = u.roll)   AS subscribed_count
FROM users u
"""


def _summary(row) -> dict:
    d = dict(row)
    d["banned"] = bool(d["banned"])
    return d


def user_summary(conn, roll: str) -> dict:
    row = conn.execute(_SUMMARY_SQL + " WHERE u.roll = ?", (roll,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="User not found.")
    return _summary(row)


def login(conn, roll: str, password: str):
    """Verify credentials and open a session. Returns (raw_token, expires_at, user_summary)."""
    roll = roll.strip()
    row = conn.execute("SELECT * FROM users WHERE roll = ?", (roll,)).fetchone()
    if row is None:
        verify_password(password, _DUMMY_SALT, _DUMMY_HASH)
        raise HTTPException(status_code=401, detail="Invalid roll or password.")
    if not verify_password(password, row["salt"], row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid roll or password.")
    if row["role"] == "student" and row["banned"]:
        raise HTTPException(status_code=403, detail="Your account is banned.")
    token, expires_at = create_session(conn, row["roll"])
    return token, expires_at, user_summary(conn, row["roll"])


def list_users(conn, actor: CurrentUser) -> list[dict]:
    require_admin_user(actor)
    rows = conn.execute(_SUMMARY_SQL + " ORDER BY u.role, u.roll").fetchall()
    return [_summary(r) for r in rows]


def create_user(conn, actor: CurrentUser, req: UserCreateRequest) -> dict:
    require_admin_user(actor)
    roll = req.roll.strip()
    if not roll:
        raise HTTPException(status_code=422, detail="Roll cannot be empty.")
    if req.role == "student" and len(roll) != STUDENT_ROLL_LEN:
        raise HTTPException(
            status_code=422,
            detail=f"Student roll must be exactly {STUDENT_ROLL_LEN} characters.",
        )
    salt, pw_hash = hash_password(req.password)
    try:
        conn.execute(
            """
            INSERT INTO users (roll, role, name, banned, salt, password_hash, created_at)
            VALUES (?, ?, ?, 0, ?, ?, ?)
            """,
            (roll, req.role, req.name.strip(), salt, pw_hash, now_iso()),
        )
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="A user with this roll already exists.")
    audit(conn, actor, "user.create", "user", roll, f"role={req.role}")
    return user_summary(conn, roll)


def set_ban(conn, actor: CurrentUser, roll: str, banned: bool) -> dict:
    require_admin_user(actor)
    target = conn.execute("SELECT role FROM users WHERE roll = ?", (roll,)).fetchone()
    if target is None:
        raise HTTPException(status_code=404, detail="User not found.")
    if target["role"] == "admin":
        raise HTTPException(status_code=400, detail="Admins cannot be banned.")
    conn.execute("UPDATE users SET banned = ? WHERE roll = ?", (int(banned), roll))
    if banned:
        conn.execute("DELETE FROM sessions WHERE roll = ?", (roll,))
    audit(conn, actor, "user.ban" if banned else "user.unban", "user", roll)
    return user_summary(conn, roll)


def change_password(
    conn, user: CurrentUser, req: PasswordChangeRequest, keep_token: str | None = None
) -> None:
    """Change own password; every other session of this user is revoked.

    ``keep_token`` is the raw token of the current session, which stays valid.
    """
    row = conn.execute(
        "SELECT salt, password_hash FROM users WHERE roll = ?", (user.roll,)
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="User not found.")
    if not verify_password(req.old_password, row["salt"], row["password_hash"]):
        raise HTTPException(status_code=400, detail="Old password is incorrect.")
    salt, pw_hash = hash_password(req.new_password)
    conn.execute(
        "UPDATE users SET salt = ?, password_hash = ? WHERE roll = ?",
        (salt, pw_hash, user.roll),
    )
    if keep_token:
        conn.execute(
            "DELETE FROM sessions WHERE roll = ? AND token_hash != ?",
            (user.roll, hash_session_token(keep_token)),
        )
    else:
        conn.execute("DELETE FROM sessions WHERE roll = ?", (user.roll,))


def reset_password(conn, actor: CurrentUser, roll: str, req: PasswordResetRequest) -> None:
    require_admin_user(actor)
    if conn.execute("SELECT 1 FROM users WHERE roll = ?", (roll,)).fetchone() is None:
        raise HTTPException(status_code=404, detail="User not found.")
    salt, pw_hash = hash_password(req.new_password)
    conn.execute(
        "UPDATE users SET salt = ?, password_hash = ? WHERE roll = ?", (salt, pw_hash, roll)
    )
    conn.execute("DELETE FROM sessions WHERE roll = ?", (roll,))
    audit(conn, actor, "user.password_reset", "user", roll)
