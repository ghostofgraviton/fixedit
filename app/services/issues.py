import re

from fastapi import HTTPException

from app.auth import CurrentUser
from app.schemas import (
    IssueCreateRequest,
    IssueStatusRequest,
    IssueUpdateRequest,
    SimilarIssueQuery,
)

from ._common import (
    audit,
    ensure_not_banned,
    fetch_issue,
    is_admin,
    normalize_tags,
    now_iso,
    require_open,
    require_owner_or_admin,
)

# comments_count counts replies only: comment #1 is the issue body itself.
_LIST_SQL = """
SELECT i.*,
  (SELECT COUNT(*) FROM subscriptions s WHERE s.issue_uid = i.uid)                    AS subs_count,
  (SELECT COUNT(*) FROM comments c WHERE c.issue_uid = i.uid AND c.comment_no > 1)    AS comments_count,
  EXISTS (SELECT 1 FROM comments c WHERE c.issue_uid = i.uid AND c.is_solution = 1)   AS has_solution,
  EXISTS (SELECT 1 FROM subscriptions s WHERE s.issue_uid = i.uid AND s.roll = ?)     AS is_subscribed
FROM issues i
"""


def _tags_for(conn, uids: list[int]) -> dict[int, list[str]]:
    out: dict[int, list[str]] = {u: [] for u in uids}
    if not uids:
        return out
    marks = ",".join("?" * len(uids))
    for r in conn.execute(
        f"SELECT issue_uid, tag FROM issue_tags WHERE issue_uid IN ({marks}) ORDER BY tag", uids
    ):
        out[r["issue_uid"]].append(r["tag"])
    return out


def _to_item(row, tags: list[str], *, with_body: bool = False) -> dict:
    d = {
        "uid": row["uid"],
        "author": row["author"],
        "title": row["title"],
        "status": row["status"],
        "tags": tags,
        "block": row["block"],
        "floor": row["floor"],
        "room": row["room"],
        "priority": row["priority"],
        "subs_count": row["subs_count"],
        "comments_count": row["comments_count"],
        "has_solution": bool(row["has_solution"]),
        "accepted_comment_no": row["accepted_comment_no"],
        "is_subscribed": bool(row["is_subscribed"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }
    if with_body:
        d["body"] = row["body"]
    return d


def _set_tags(conn, uid: int, tags: list[str]) -> None:
    conn.execute("DELETE FROM issue_tags WHERE issue_uid = ?", (uid,))
    conn.executemany(
        "INSERT INTO issue_tags (issue_uid, tag) VALUES (?, ?)", [(uid, t) for t in tags]
    )


def get_issue(conn, user: CurrentUser, uid: int) -> dict:
    row = conn.execute(_LIST_SQL + " WHERE i.uid = ?", (user.roll, uid)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Issue not found.")
    return _to_item(row, _tags_for(conn, [uid])[uid], with_body=True)


def list_issues(
    conn,
    user: CurrentUser,
    *,
    status: str | None = None,
    mine: bool = False,
    subscribed: bool = False,
    tag: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict]:
    where, params = [], [user.roll]
    if status:
        where.append("i.status = ?")
        params.append(status)
    if mine:
        where.append("i.author = ?")
        params.append(user.roll)
    if subscribed:
        where.append(
            "EXISTS (SELECT 1 FROM subscriptions s2 WHERE s2.issue_uid = i.uid AND s2.roll = ?)"
        )
        params.append(user.roll)
    if tag:
        where.append("EXISTS (SELECT 1 FROM issue_tags t WHERE t.issue_uid = i.uid AND t.tag = ?)")
        params.append(tag.strip().lower())
    sql = _LIST_SQL
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY i.uid DESC LIMIT ? OFFSET ?"
    params += [max(1, min(limit, 200)), max(0, offset)]
    rows = conn.execute(sql, params).fetchall()
    tags = _tags_for(conn, [r["uid"] for r in rows])
    return [_to_item(r, tags[r["uid"]]) for r in rows]


def create_issue(conn, user: CurrentUser, req: IssueCreateRequest) -> dict:
    ensure_not_banned(user)
    title, body = req.title.strip(), req.body.strip()
    if len(title) < 3 or len(body) < 5:
        raise HTTPException(status_code=422, detail="Title or description is too short.")
    now = now_iso()
    cur = conn.execute(
        """
        INSERT INTO issues (author, title, body, block, floor, room, priority, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (user.roll, title, body, req.block.strip(), req.floor.strip(), req.room.strip(),
         req.priority, now, now),
    )
    uid = cur.lastrowid
    _set_tags(conn, uid, normalize_tags(req.tags))
    # The issue body doubles as comment #1; the author is auto-subscribed.
    conn.execute(
        """
        INSERT INTO comments (issue_uid, comment_no, roll, body, is_solution, created_at)
        VALUES (?, 1, ?, ?, 0, ?)
        """,
        (uid, user.roll, body, now),
    )
    conn.execute(
        "INSERT INTO subscriptions (issue_uid, roll, created_at) VALUES (?, ?, ?)",
        (uid, user.roll, now),
    )
    return get_issue(conn, user, uid)


def update_issue(conn, user: CurrentUser, uid: int, req: IssueUpdateRequest) -> dict:
    ensure_not_banned(user)
    issue = fetch_issue(conn, uid)
    require_owner_or_admin(user, issue["author"])
    if not is_admin(user):
        require_open(issue)

    changes: dict[str, str] = {}
    for field in ("title", "body", "block", "floor", "room"):
        value = getattr(req, field)
        if value is not None:
            changes[field] = value.strip()
    if req.priority is not None:
        changes["priority"] = req.priority
    if len(changes.get("title", "abc")) < 3 or len(changes.get("body", "abcde")) < 5:
        raise HTTPException(status_code=422, detail="Title or description is too short.")

    if changes or req.tags is not None:
        changes["updated_at"] = now_iso()
        sets = ", ".join(f"{k} = ?" for k in changes)
        conn.execute(f"UPDATE issues SET {sets} WHERE uid = ?", [*changes.values(), uid])
    if "body" in changes:
        conn.execute(
            "UPDATE comments SET body = ? WHERE issue_uid = ? AND comment_no = 1",
            (changes["body"], uid),
        )
    if req.tags is not None:
        _set_tags(conn, uid, normalize_tags(req.tags))
    return get_issue(conn, user, uid)


def set_status(conn, user: CurrentUser, uid: int, req: IssueStatusRequest) -> dict:
    ensure_not_banned(user)
    issue = fetch_issue(conn, uid)
    require_owner_or_admin(user, issue["author"])
    if issue["status"] != req.status:
        conn.execute(
            "UPDATE issues SET status = ?, updated_at = ? WHERE uid = ?",
            (req.status, now_iso(), uid),
        )
        if is_admin(user):
            audit(conn, user, "issue.close" if req.status == "closed" else "issue.reopen",
                  "issue", uid)
    return get_issue(conn, user, uid)


def delete_issue(conn, user: CurrentUser, uid: int) -> None:
    """Admins can delete anything. Authors can delete their own issue only while nobody
    else has replied, so a discussion with other people's answers can't be wiped."""
    ensure_not_banned(user)
    issue = fetch_issue(conn, uid)
    require_owner_or_admin(user, issue["author"])
    if not is_admin(user):
        others = conn.execute(
            "SELECT 1 FROM comments WHERE issue_uid = ? AND roll != ? LIMIT 1",
            (uid, user.roll),
        ).fetchone()
        if others:
            raise HTTPException(
                status_code=409,
                detail="Others have replied; ask an admin to delete this issue.",
            )
    conn.execute("DELETE FROM issues WHERE uid = ?", (uid,))  # comments/votes/tags/subs cascade
    if is_admin(user):
        audit(conn, user, "issue.delete", "issue", uid,
              f"author={issue['author']} title={issue['title']}")


def subscribe(conn, user: CurrentUser, uid: int) -> dict:
    ensure_not_banned(user)
    issue = fetch_issue(conn, uid)
    if not is_admin(user):
        require_open(issue)
    conn.execute(
        "INSERT OR IGNORE INTO subscriptions (issue_uid, roll, created_at) VALUES (?, ?, ?)",
        (uid, user.roll, now_iso()),
    )
    return {"subscribed": True}


def unsubscribe(conn, user: CurrentUser, uid: int) -> dict:
    fetch_issue(conn, uid)
    conn.execute("DELETE FROM subscriptions WHERE issue_uid = ? AND roll = ?", (uid, user.roll))
    return {"subscribed": False}


def my_subscriptions(conn, user: CurrentUser) -> list[int]:
    rows = conn.execute(
        "SELECT issue_uid FROM subscriptions WHERE roll = ? ORDER BY issue_uid DESC", (user.roll,)
    ).fetchall()
    return [r["issue_uid"] for r in rows]


def accept_solution(conn, user: CurrentUser, uid: int, comment_no: int | None) -> dict:
    """Mark a solution comment as the accepted answer (None clears it)."""
    ensure_not_banned(user)
    issue = fetch_issue(conn, uid)
    require_owner_or_admin(user, issue["author"])
    require_open(issue)
    if comment_no is not None:
        c = conn.execute(
            "SELECT is_solution FROM comments WHERE issue_uid = ? AND comment_no = ?",
            (uid, comment_no),
        ).fetchone()
        if c is None:
            raise HTTPException(status_code=404, detail="Comment not found.")
        if not c["is_solution"]:
            raise HTTPException(status_code=400, detail="Only solution comments can be accepted.")
    conn.execute(
        "UPDATE issues SET accepted_comment_no = ?, updated_at = ? WHERE uid = ?",
        (comment_no, now_iso(), uid),
    )
    return get_issue(conn, user, uid)


def find_similar(conn, user: CurrentUser, q: SimilarIssueQuery) -> list[dict]:
    """Rank existing issues against a draft title/body using FTS5 bm25 (title weighted highest)."""
    words = re.findall(r"[a-z0-9]{3,}", f"{q.title} {q.body}".lower())
    terms = list(dict.fromkeys(words))[:20]
    if not terms:
        return []
    match = " OR ".join(f'"{t}"' for t in terms)
    rows = conn.execute(
        """
        SELECT i.uid, i.title, i.status,
               bm25(issues_fts, 5.0, 1.0, 2.0) AS rank,
               (SELECT COUNT(*) FROM subscriptions s WHERE s.issue_uid = i.uid) AS subs_count,
               EXISTS (SELECT 1 FROM subscriptions s WHERE s.issue_uid = i.uid AND s.roll = ?) AS is_sub
        FROM issues_fts
        JOIN issues i ON i.uid = issues_fts.rowid
        WHERE issues_fts MATCH ?
        ORDER BY rank
        LIMIT ?
        """,
        (user.roll, match, q.limit),
    ).fetchall()
    tags = _tags_for(conn, [r["uid"] for r in rows])
    return [
        {
            "uid": r["uid"],
            "title": r["title"],
            "status": r["status"],
            "tags": tags[r["uid"]],
            "subs_count": r["subs_count"],
            "is_subscribed": bool(r["is_sub"]),
            "score": -r["rank"],  # bm25 is negative-better; flip so higher = more similar
        }
        for r in rows
    ]
