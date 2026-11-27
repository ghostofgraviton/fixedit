import pytest
from fastapi import HTTPException

from app.schemas import (
    CommentCreateRequest,
    CommentUpdateRequest,
    IssueCreateRequest,
    IssueStatusRequest,
)
from app.services import comments, issues


@pytest.fixture
def issue(conn, alice):
    return issues.create_issue(
        conn, alice, IssueCreateRequest(title="Window stuck", body="Cannot open the window")
    )


def post(conn, user, uid, body="Some helpful reply", sol=False):
    return comments.create_comment(conn, user, uid, CommentCreateRequest(body=body, is_solution=sol))


def code(e) -> int:
    return e.value.status_code


def test_comment_numbers_increment_per_issue(conn, alice, bob, issue):
    other = issues.create_issue(conn, bob, IssueCreateRequest(title="Other issue", body="Something else"))
    assert post(conn, bob, issue["uid"])["comment_no"] == 2
    assert post(conn, alice, issue["uid"])["comment_no"] == 3
    assert post(conn, alice, other["uid"])["comment_no"] == 2
    assert issues.get_issue(conn, alice, issue["uid"])["comments_count"] == 2


def test_closed_issue_blocks_comments_and_votes(conn, alice, bob, issue):
    sol = post(conn, bob, issue["uid"], sol=True)
    issues.set_status(conn, alice, issue["uid"], IssueStatusRequest(status="closed"))
    with pytest.raises(HTTPException) as e:
        post(conn, bob, issue["uid"])
    assert code(e) == 409
    with pytest.raises(HTTPException) as e:
        comments.vote(conn, alice, issue["uid"], sol["comment_no"])
    assert code(e) == 409


def test_banned_student_blocked(conn, make_user, issue):
    banned = make_user("S00000007", banned=True)
    with pytest.raises(HTTPException) as e:
        post(conn, banned, issue["uid"])
    assert code(e) == 403


def test_votes_only_on_solutions_one_per_user(conn, alice, bob, issue):
    plain = post(conn, bob, issue["uid"])
    sol = post(conn, bob, issue["uid"], sol=True)
    with pytest.raises(HTTPException) as e:
        comments.vote(conn, alice, issue["uid"], plain["comment_no"])
    assert code(e) == 400
    comments.vote(conn, alice, issue["uid"], sol["comment_no"])
    out = comments.vote(conn, alice, issue["uid"], sol["comment_no"])  # idempotent
    assert out["votes_count"] == 1 and out["has_voted"] is True
    as_bob = [c for c in comments.list_comments(conn, bob, issue["uid"]) if c["comment_no"] == sol["comment_no"]][0]
    assert as_bob["votes_count"] == 1 and as_bob["has_voted"] is False
    assert comments.unvote(conn, alice, issue["uid"], sol["comment_no"])["votes_count"] == 0


def test_unmarking_solution_clears_votes_and_acceptance(conn, alice, bob, issue):
    sol = post(conn, bob, issue["uid"], sol=True)
    comments.vote(conn, alice, issue["uid"], sol["comment_no"])
    issues.accept_solution(conn, alice, issue["uid"], sol["comment_no"])
    out = comments.update_comment(
        conn, bob, issue["uid"], sol["comment_no"], CommentUpdateRequest(body="Actually not it", is_solution=False)
    )
    assert out["is_solution"] is False and out["votes_count"] == 0 and out["is_accepted"] is False
    assert issues.get_issue(conn, alice, issue["uid"])["accepted_comment_no"] is None


def test_edit_and_delete_permissions(conn, alice, bob, admin, issue):
    c = post(conn, bob, issue["uid"])
    with pytest.raises(HTTPException) as e:
        comments.update_comment(conn, alice, issue["uid"], c["comment_no"], CommentUpdateRequest(body="edited!!"))
    assert code(e) == 403
    with pytest.raises(HTTPException) as e:
        comments.delete_comment(conn, alice, issue["uid"], c["comment_no"])
    assert code(e) == 403
    assert comments.update_comment(
        conn, bob, issue["uid"], c["comment_no"], CommentUpdateRequest(body="edited!!")
    )["body"] == "edited!!"
    comments.delete_comment(conn, bob, issue["uid"], c["comment_no"])
    assert all(x["comment_no"] != c["comment_no"] for x in comments.list_comments(conn, bob, issue["uid"]))
    c2 = post(conn, bob, issue["uid"])
    comments.delete_comment(conn, admin, issue["uid"], c2["comment_no"])
    assert conn.execute("SELECT action FROM audit_log").fetchone()[0] == "comment.delete"


def test_comment_one_is_protected(conn, alice, issue):
    with pytest.raises(HTTPException) as e:
        comments.update_comment(conn, alice, issue["uid"], 1, CommentUpdateRequest(body="rewrite it"))
    assert code(e) == 400
    with pytest.raises(HTTPException) as e:
        comments.delete_comment(conn, alice, issue["uid"], 1)
    assert code(e) == 400


def test_deleting_accepted_comment_clears_acceptance(conn, alice, bob, issue):
    sol = post(conn, bob, issue["uid"], sol=True)
    comments.vote(conn, alice, issue["uid"], sol["comment_no"])
    issues.accept_solution(conn, alice, issue["uid"], sol["comment_no"])
    comments.delete_comment(conn, bob, issue["uid"], sol["comment_no"])
    assert issues.get_issue(conn, alice, issue["uid"])["accepted_comment_no"] is None
    assert conn.execute("SELECT COUNT(*) FROM votes").fetchone()[0] == 0


def test_unknown_issue_or_comment_404(conn, alice, issue):
    with pytest.raises(HTTPException) as e:
        comments.list_comments(conn, alice, 999)
    assert code(e) == 404
    with pytest.raises(HTTPException) as e:
        comments.vote(conn, alice, issue["uid"], 42)
    assert code(e) == 404
