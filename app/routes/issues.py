from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.auth import CurrentUser, get_current_user, require_admin
from app.db import get_db
from app.schemas import (
    IssueCreateRequest,
    IssueDetail,
    IssueListItem,
    IssueStatusRequest,
    IssueUpdateRequest,
    SimilarIssueMatch,
    SimilarIssueQuery,
)
from app.services import issues as issues_svc

router = APIRouter(prefix="/issues", tags=["issues"])


class SubscriptionState(BaseModel):
    subscribed: bool


@router.get("", response_model=list[IssueListItem])
def list_issues(
    status: Literal["open", "closed"] | None = Query(default=None),
    mine: bool = Query(default=False),
    subscribed: bool = Query(default=False),
    tag: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser = Depends(get_current_user),
):
    with get_db() as conn:
        return issues_svc.list_issues(
            conn,
            user,
            status=status,
            mine=mine,
            subscribed=subscribed,
            tag=tag,
            limit=limit,
            offset=offset,
        )


@router.post("", response_model=IssueDetail, status_code=201)
def create_issue(
    req: IssueCreateRequest,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return issues_svc.create_issue(conn, user, req)


@router.post("/similar", response_model=list[SimilarIssueMatch])
def find_similar(
    q: SimilarIssueQuery,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db() as conn:
        return issues_svc.find_similar(conn, user, q)


@router.get("/{uid}", response_model=IssueDetail)
def get_issue(
    uid: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db() as conn:
        return issues_svc.get_issue(conn, user, uid)


@router.patch("/{uid}", response_model=IssueDetail)
def update_issue(
    uid: int,
    req: IssueUpdateRequest,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return issues_svc.update_issue(conn, user, uid, req)


@router.patch("/{uid}/status", response_model=IssueDetail)
def set_status(
    uid: int,
    req: IssueStatusRequest,
    admin: CurrentUser = Depends(require_admin),
):
    with get_db(write=True) as conn:
        return issues_svc.set_status(conn, admin, uid, req)


@router.delete("/{uid}", status_code=204)
def delete_issue(
    uid: int,
    admin: CurrentUser = Depends(require_admin),
):
    with get_db(write=True) as conn:
        issues_svc.delete_issue(conn, admin, uid)


@router.post("/{uid}/subscribe", response_model=SubscriptionState)
def subscribe(
    uid: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return issues_svc.subscribe(conn, user, uid)


@router.delete("/{uid}/subscribe", response_model=SubscriptionState)
def unsubscribe(
    uid: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return issues_svc.unsubscribe(conn, user, uid)


@router.patch("/{uid}/accept/{comment_no}", response_model=IssueDetail)
def accept_solution(
    uid: int,
    comment_no: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return issues_svc.accept_solution(conn, user, uid, comment_no)


@router.delete("/{uid}/accept", response_model=IssueDetail)
def clear_accepted_solution(
    uid: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return issues_svc.accept_solution(conn, user, uid, None)
