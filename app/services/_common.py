from datetime import datetime, timezone

from fastapi import HTTPException

from app.auth import CurrentUser

MAX_TAGS = 8
MAX_TAG_LEN = 32


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def audit(conn, actor: CurrentUser, action: str, target_type: str, target_id, details: str = "") -> None:
    conn.execute(
        """
        INSERT INTO audit_log (actor_roll, action, target_type, target_id, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (actor.roll, action, target_type, str(target_id), details, now_iso()),
    )


def normalize_tags(tags: list[str]) -> list[str]:
    """Lowercase, strip, drop empties, de-duplicate (order kept), cap count/length."""
    seen: dict[str, None] = {}
    for raw in tags:
        tag = " ".join(raw.strip().lower().split())
        if not tag:
            continue
        seen.setdefault(tag[:MAX_TAG_LEN], None)
    return list(seen)[:MAX_TAGS]


def is_admin(user: CurrentUser) -> bool:
    return user.role == "admin"


def require_admin_user(user: CurrentUser) -> None:
    if not is_admin(user):
        raise HTTPException(status_code=403, detail="Admin permissions required.")


def ensure_not_banned(user: CurrentUser) -> None:
    if user.role == "student" and user.banned:
        raise HTTPException(status_code=403, detail="Your account is banned.")


def require_owner_or_admin(user: CurrentUser, owner_roll: str) -> None:
    if not (is_admin(user) or user.roll == owner_roll):
        raise HTTPException(status_code=403, detail="You can only change your own content.")


def fetch_issue(conn, uid: int):
    row = conn.execute("SELECT * FROM issues WHERE uid = ?", (uid,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Issue not found.")
    return row


def require_open(issue) -> None:
    if issue["status"] != "open":
        raise HTTPException(status_code=409, detail="This issue is closed.")
