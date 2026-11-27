from fastapi import HTTPException

from app.auth import CurrentUser
from app.schemas import CommentCreateRequest, CommentUpdateRequest

from ._common import (
    audit,
    ensure_not_banned,
    fetch_issue,
    is_admin,
    now_iso,
    require_open,
    require_owner_or_admin,
)

_SQL = """
SELECT c.issue_uid, c.comment_no, c.roll, c.body, c.is_solution, c.created_at,
       COALESCE(i.accepted_comment_no = c.comment_no, 0) AS is_accepted,
       (SELECT COUNT(*) FROM votes v
         WHERE v.issue_uid = c.issue_uid AND v.comment_no = c.comment_no) AS votes_count,
       EXISTS (SELECT 1 FROM votes v
         WHERE v.issue_uid = c.issue_uid AND v.comment_no = c.comment_no AND v.roll = ?) AS has_voted
FROM comments c
JOIN issues i ON i.uid = c.issue_uid
WHERE c.issue_uid = ?
"""


def _item(row) -> dict:
    d = dict(row)
    for k in ("is_solution", "is_accepted", "has_voted"):
        d[k] = bool(d[k])
    return d


def _one(conn, user: CurrentUser, uid: int, no: int) -> dict:
    row = conn.execute(_SQL + " AND c.comment_no = ?", (user.roll, uid, no)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Comment not found.")
    return _item(row)


def _fetch_comment(conn, uid: int, no: int):
    row = conn.execute(
        "SELECT * FROM comments WHERE issue_uid = ? AND comment_no = ?", (uid, no)
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Comment not found.")
    return row


def list_comments(conn, user: CurrentUser, uid: int) -> list[dict]:
    fetch_issue(conn, uid)
    rows = conn.execute(_SQL + " ORDER BY c.comment_no", (user.roll, uid)).fetchall()
    return [_item(r) for r in rows]


def create_comment(conn, user: CurrentUser, uid: int, req: CommentCreateRequest) -> dict:
    ensure_not_banned(user)
    require_open(fetch_issue(conn, uid))
    body = req.body.strip()
    if len(body) < 5:
        raise HTTPException(status_code=422, detail="Comment is too short.")
    # Safe because callers run this inside BEGIN IMMEDIATE (get_db(write=True)).
    no = conn.execute(
        "SELECT COALESCE(MAX(comment_no), 0) + 1 FROM comments WHERE issue_uid = ?", (uid,)
    ).fetchone()[0]
    conn.execute(
        """
        INSERT INTO comments (issue_uid, comment_no, roll, body, is_solution, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (uid, no, user.roll, body, int(req.is_solution), now_iso()),
    )
    conn.execute("UPDATE issues SET updated_at = ? WHERE uid = ?", (now_iso(), uid))
    return _one(conn, user, uid, no)


def _clear_solution_state(conn, uid: int, no: int) -> None:
    """A comment stops being a solution: drop its votes and un-accept it."""
    conn.execute("DELETE FROM votes WHERE issue_uid = ? AND comment_no = ?", (uid, no))
    conn.execute(
        "UPDATE issues SET accepted_comment_no = NULL WHERE uid = ? AND accepted_comment_no = ?",
        (uid, no),
    )


def update_comment(conn, user: CurrentUser, uid: int, no: int, req: CommentUpdateRequest) -> dict:
    ensure_not_banned(user)
    issue = fetch_issue(conn, uid)
    comment = _fetch_comment(conn, uid, no)
    if no == 1:
        raise HTTPException(status_code=400, detail="Edit the issue itself to change its description.")
    require_owner_or_admin(user, comment["roll"])
    if not is_admin(user):
        require_open(issue)
    body = req.body.strip()
    if len(body) < 5:
        raise HTTPException(status_code=422, detail="Comment is too short.")
    conn.execute(
        "UPDATE comments SET body = ? WHERE issue_uid = ? AND comment_no = ?", (body, uid, no)
    )
    if req.is_solution is not None:
        conn.execute(
            "UPDATE comments SET is_solution = ? WHERE issue_uid = ? AND comment_no = ?",
            (int(req.is_solution), uid, no),
        )
        if not req.is_solution:
            _clear_solution_state(conn, uid, no)
    return _one(conn, user, uid, no)


def delete_comment(conn, user: CurrentUser, uid: int, no: int) -> None:
    ensure_not_banned(user)
    issue = fetch_issue(conn, uid)
    comment = _fetch_comment(conn, uid, no)
    if no == 1:
        raise HTTPException(status_code=400, detail="Delete the issue itself instead.")
    require_owner_or_admin(user, comment["roll"])
    if not is_admin(user):
        require_open(issue)
    conn.execute(
        "UPDATE issues SET accepted_comment_no = NULL WHERE uid = ? AND accepted_comment_no = ?",
        (uid, no),
    )
    conn.execute("DELETE FROM comments WHERE issue_uid = ? AND comment_no = ?", (uid, no))  # votes cascade
    if is_admin(user):
        audit(conn, user, "comment.delete", "comment", f"{uid}#{no}", f"author={comment['roll']}")


def vote(conn, user: CurrentUser, uid: int, no: int) -> dict:
    ensure_not_banned(user)
    require_open(fetch_issue(conn, uid))
    comment = _fetch_comment(conn, uid, no)
    if not comment["is_solution"]:
        raise HTTPException(status_code=400, detail="Only solution comments can be voted on.")
    conn.execute(
        "INSERT OR IGNORE INTO votes (issue_uid, comment_no, roll, created_at) VALUES (?, ?, ?, ?)",
        (uid, no, user.roll, now_iso()),
    )
    return _one(conn, user, uid, no)


def unvote(conn, user: CurrentUser, uid: int, no: int) -> dict:
    ensure_not_banned(user)
    require_open(fetch_issue(conn, uid))
    _fetch_comment(conn, uid, no)
    conn.execute(
        "DELETE FROM votes WHERE issue_uid = ? AND comment_no = ? AND roll = ?",
        (uid, no, user.roll),
    )
    return _one(conn, user, uid, no)
