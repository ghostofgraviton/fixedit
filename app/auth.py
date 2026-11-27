from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets

from fastapi import Cookie, Depends, HTTPException, Response

from app.config import settings
from app.db import get_db

SESSION_COOKIE_NAME = "fixedit_session"
PBKDF2_ITERATIONS = 200_000


@dataclass(frozen=True)
class CurrentUser:
    roll: str
    role: str
    name: str
    banned: bool


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _iso_utc(dt: datetime) -> str:
    return dt.isoformat()


def hash_password(password: str, salt: bytes | None = None) -> tuple[str, str]:
    salt_bytes = salt or secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8") + settings.pepper.encode("utf-8"),
        salt_bytes,
        PBKDF2_ITERATIONS,
    )
    return salt_bytes.hex(), dk.hex()


def verify_password(password: str, salt_hex: str, hash_hex: str) -> bool:
    _, candidate = hash_password(password, bytes.fromhex(salt_hex))
    return hmac.compare_digest(candidate, hash_hex)


def hash_session_token(token: str) -> str:
    return hashlib.sha256(
        (token + settings.pepper).encode("utf-8")
    ).hexdigest()


def create_session(conn, roll: str) -> tuple[str, datetime]:
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_session_token(raw_token)
    now = _now_utc()
    expires_at = now + timedelta(days=settings.session_days)
    conn.execute(
        "DELETE FROM sessions WHERE roll = ? AND expires_at <= ?",
        (roll, _iso_utc(now)),
    )
    conn.execute(
        """
        INSERT INTO sessions (token_hash, roll, expires_at, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (token_hash, roll, _iso_utc(expires_at), _iso_utc(now)),
    )
    return raw_token, expires_at


def set_session_cookie(response: Response, token: str, expires_at: datetime) -> None:
    max_age = max(60, int((expires_at - _now_utc()).total_seconds()))
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=max_age,
        httponly=True,
        samesite="lax",
        secure=settings.is_prod,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        httponly=True,
        samesite="lax",
        secure=settings.is_prod,
        path="/",
    )


def revoke_session(conn, token: str | None) -> None:
    if not token:
        return
    conn.execute(
        "DELETE FROM sessions WHERE token_hash = ?",
        (hash_session_token(token),),
    )


def get_current_user(
    fixedit_session: str | None = Cookie(default=None),
) -> CurrentUser:
    if not fixedit_session:
        raise HTTPException(status_code=401, detail="Not authenticated.")

    token_hash = hash_session_token(fixedit_session)
    now_iso = _iso_utc(_now_utc())

    with get_db() as conn:
        row = conn.execute(
            """
            SELECT u.roll, u.role, u.name, u.banned, s.expires_at
            FROM sessions s
            JOIN users u ON u.roll = s.roll
            WHERE s.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()

        if row is None or row["expires_at"] <= now_iso:
            raise HTTPException(status_code=401, detail="Session expired or invalid.")

        user = CurrentUser(
            roll=row["roll"],
            role=row["role"],
            name=row["name"],
            banned=bool(row["banned"]),
        )

    if user.role == "student" and user.banned:
        raise HTTPException(status_code=403, detail="Your account is banned.")

    return user


def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin permissions required.")
    return user
