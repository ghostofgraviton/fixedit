from fastapi import APIRouter, Depends

from app.auth import CurrentUser, get_current_user
from app.db import get_db
from app.schemas import CommentCreateRequest, CommentItem, CommentUpdateRequest
from app.services import comments as comments_svc

router = APIRouter(prefix="/issues/{uid}/comments", tags=["comments"])


@router.get("", response_model=list[CommentItem])
def list_comments(
    uid: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db() as conn:
        return comments_svc.list_comments(conn, user, uid)


@router.post("", response_model=CommentItem, status_code=201)
def create_comment(
    uid: int,
    req: CommentCreateRequest,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return comments_svc.create_comment(conn, user, uid, req)


@router.patch("/{comment_no}", response_model=CommentItem)
def update_comment(
    uid: int,
    comment_no: int,
    req: CommentUpdateRequest,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return comments_svc.update_comment(conn, user, uid, comment_no, req)


@router.delete("/{comment_no}", status_code=204)
def delete_comment(
    uid: int,
    comment_no: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        comments_svc.delete_comment(conn, user, uid, comment_no)


@router.post("/{comment_no}/vote", response_model=CommentItem)
def vote(
    uid: int,
    comment_no: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return comments_svc.vote(conn, user, uid, comment_no)


@router.delete("/{comment_no}/vote", response_model=CommentItem)
def unvote(
    uid: int,
    comment_no: int,
    user: CurrentUser = Depends(get_current_user),
):
    with get_db(write=True) as conn:
        return comments_svc.unvote(conn, user, uid, comment_no)
