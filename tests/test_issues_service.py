import pytest
from fastapi import HTTPException

from app.schemas import (
    CommentCreateRequest,
    IssueCreateRequest,
    IssueStatusRequest,
    IssueUpdateRequest,
    SimilarIssueQuery,
)
from app.services import comments, issues


def mk(conn, user, title="Water cooler broken", body="No cold water on 2nd floor", **kw):
    return issues.create_issue(conn, user, IssueCreateRequest(title=title, body=body, **kw))


def status_of(exc_info) -> int:
    return exc_info.value.status_code


def test_create_issue_basics(conn, alice):
    i = mk(conn, alice, tags=[" Water ", "water", "COOLER", ""])
    assert i["author"] == "S00000001"
    assert i["tags"] == ["cooler", "water"]
    assert i["is_subscribed"] is True and i["subs_count"] == 1
    assert i["comments_count"] == 0
    # body is stored as comment #1
    first = comments.list_comments(conn, alice, i["uid"])[0]
    assert first["comment_no"] == 1 and first["body"] == i["body"]


def test_banned_student_cannot_post(conn, make_user):
    banned = make_user("S00000007", banned=True)
    with pytest.raises(HTTPException) as e:
        mk(conn, banned)
    assert status_of(e) == 403


def test_list_filters_and_subscription_flag(conn, alice, bob):
    a = mk(conn, alice, title="Fan noisy", tags=["fan"])
    b = mk(conn, bob, title="Light flickers", tags=["light"])
    assert [i["uid"] for i in issues.list_issues(conn, alice)] == [b["uid"], a["uid"]]
    assert [i["uid"] for i in issues.list_issues(conn, alice, mine=True)] == [a["uid"]]
    assert [i["uid"] for i in issues.list_issues(conn, alice, tag="LIGHT")] == [b["uid"]]
    assert [i["uid"] for i in issues.list_issues(conn, alice, subscribed=True)] == [a["uid"]]
    issues.subscribe(conn, alice, b["uid"])
    assert issues.my_subscriptions(conn, alice) == [b["uid"], a["uid"]]
    assert issues.get_issue(conn, alice, b["uid"])["subs_count"] == 2
    issues.unsubscribe(conn, alice, b["uid"])
    assert issues.get_issue(conn, alice, b["uid"])["is_subscribed"] is False


def test_update_issue_permissions_and_comment_one_sync(conn, alice, bob, admin):
    i = mk(conn, alice)
    with pytest.raises(HTTPException) as e:
        issues.update_issue(conn, bob, i["uid"], IssueUpdateRequest(title="hijack"))
    assert status_of(e) == 403
    out = issues.update_issue(
        conn, alice, i["uid"], IssueUpdateRequest(body="Now it is completely dead", tags=["Cooler"])
    )
    assert out["body"] == "Now it is completely dead" and out["tags"] == ["cooler"]
    assert comments.list_comments(conn, alice, i["uid"])[0]["body"] == "Now it is completely dead"
    # admin may edit; student may not edit once closed
    issues.set_status(conn, alice, i["uid"], IssueStatusRequest(status="closed"))
    with pytest.raises(HTTPException) as e:
        issues.update_issue(conn, alice, i["uid"], IssueUpdateRequest(priority="urgent"))
    assert status_of(e) == 409
    assert issues.update_issue(conn, admin, i["uid"], IssueUpdateRequest(priority="urgent"))["priority"] == "urgent"


def test_status_and_audit(conn, alice, bob, admin):
    i = mk(conn, alice)
    with pytest.raises(HTTPException) as e:
        issues.set_status(conn, bob, i["uid"], IssueStatusRequest(status="closed"))
    assert status_of(e) == 403
    issues.set_status(conn, alice, i["uid"], IssueStatusRequest(status="closed"))
    assert conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0] == 0  # own action, not audited
    issues.set_status(conn, admin, i["uid"], IssueStatusRequest(status="open"))
    assert conn.execute("SELECT action FROM audit_log").fetchone()[0] == "issue.reopen"


def test_closed_blocks_student_subscribe_not_admin(conn, alice, bob, admin):
    i = mk(conn, alice)
    issues.set_status(conn, alice, i["uid"], IssueStatusRequest(status="closed"))
    with pytest.raises(HTTPException) as e:
        issues.subscribe(conn, bob, i["uid"])
    assert status_of(e) == 409
    assert issues.subscribe(conn, admin, i["uid"]) == {"subscribed": True}


def test_delete_rules_and_cascade(conn, alice, bob, admin):
    own = mk(conn, alice)
    issues.delete_issue(conn, alice, own["uid"])  # nobody else replied
    assert conn.execute("SELECT COUNT(*) FROM comments").fetchone()[0] == 0

    shared = mk(conn, alice, title="Door stuck", body="Door will not close")
    c = comments.create_comment(conn, bob, shared["uid"], CommentCreateRequest(body="Try oil", is_solution=True))
    comments.vote(conn, alice, shared["uid"], c["comment_no"])
    with pytest.raises(HTTPException) as e:
        issues.delete_issue(conn, alice, shared["uid"])
    assert status_of(e) == 409
    with pytest.raises(HTTPException) as e:
        issues.delete_issue(conn, bob, shared["uid"])
    assert status_of(e) == 403
    issues.delete_issue(conn, admin, shared["uid"])
    for table in ("issues", "comments", "votes", "subscriptions", "issue_tags"):
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0
    assert conn.execute("SELECT action FROM audit_log").fetchone()[0] == "issue.delete"


def test_accept_solution(conn, alice, bob):
    i = mk(conn, alice)
    plain = comments.create_comment(conn, bob, i["uid"], CommentCreateRequest(body="just chatting"))
    sol = comments.create_comment(conn, bob, i["uid"], CommentCreateRequest(body="Replace filter", is_solution=True))
    with pytest.raises(HTTPException) as e:
        issues.accept_solution(conn, alice, i["uid"], plain["comment_no"])
    assert status_of(e) == 400
    with pytest.raises(HTTPException) as e:
        issues.accept_solution(conn, bob, i["uid"], sol["comment_no"])
    assert status_of(e) == 403
    out = issues.accept_solution(conn, alice, i["uid"], sol["comment_no"])
    assert out["accepted_comment_no"] == sol["comment_no"] and out["has_solution"] is True
    assert issues.accept_solution(conn, alice, i["uid"], None)["accepted_comment_no"] is None


def test_fts_similarity_tracks_inserts_updates_tags_deletes(conn, alice, bob):
    a = mk(conn, alice, title="Bathroom tap leaking", body="Water dripping all night", tags=["plumbing"])
    mk(conn, bob, title="WiFi not working", body="Router in block C is down", tags=["internet"])

    hits = issues.find_similar(conn, bob, SimilarIssueQuery(title="tap leaks in bathroom"))
    assert [h["uid"] for h in hits] == [a["uid"]] and hits[0]["score"] > 0

    # tag text is searchable
    assert issues.find_similar(conn, bob, SimilarIssueQuery(title="plumbing"))[0]["uid"] == a["uid"]
    # after an update the old text is gone and the new text is found
    issues.update_issue(conn, alice, a["uid"], IssueUpdateRequest(title="Ceiling fan wobbling", tags=["fan"]))
    assert issues.find_similar(conn, bob, SimilarIssueQuery(title="bathroom tap")) == []
    assert issues.find_similar(conn, bob, SimilarIssueQuery(title="wobbling fan"))[0]["uid"] == a["uid"]
    assert issues.find_similar(conn, bob, SimilarIssueQuery(title="plumbing")) == []
    # deleted issues disappear from the index
    issues.delete_issue(conn, alice, a["uid"])
    assert issues.find_similar(conn, bob, SimilarIssueQuery(title="wobbling fan")) == []
    # FTS integrity check passes
    conn.execute("INSERT INTO issues_fts(issues_fts) VALUES('integrity-check')")


def test_similarity_ignores_noise_queries(conn, bob):
    assert issues.find_similar(conn, bob, SimilarIssueQuery(title="a b")) == []
    # quotes / FTS operators in user text must not break the query
    issues.find_similar(conn, bob, SimilarIssueQuery(title='tap" OR NEAR( AND *', body="--"))
