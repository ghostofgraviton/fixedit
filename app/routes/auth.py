from fastapi import APIRouter, Cookie, Depends, Response

from app.auth import (
    CurrentUser,
    clear_session_cookie,
    get_current_user,
    revoke_session,
    set_session_cookie,
)
from app.db import get_db
from app.schemas import LoginRequest, PasswordChangeRequest, UserSummary
from app.services import issues as issues_svc
from app.services import users as users_svc

router = APIRouter(tags=["auth"])


@router.post("/auth/login", response_model=UserSummary)
def login(req: LoginRequest, response: Response):
    with get_db(write=True) as conn:
        token, expires_at, summary = users_svc.login(conn, req.roll, req.password)
    set_session_cookie(response, token, expires_at)
    return summary


@router.post("/auth/logout", status_code=204)
def logout(
    response: Response,
    fixedit_session: str | None = Cookie(default=None),
):
    with get_db(write=True) as conn:
        revoke_session(conn, fixedit_session)
    clear_session_cookie(response)


@router.get("/auth/me", response_model=UserSummary)
def me(user: CurrentUser = Depends(get_current_user)):
    with get_db() as conn:
        return users_svc.user_summary(conn, user.roll)


@router.patch("/auth/password", status_code=204)
def change_password(
    req: PasswordChangeRequest,
    user: CurrentUser = Depends(get_current_user),
    fixedit_session: str | None = Cookie(default=None),
):
    with get_db(write=True) as conn:
        users_svc.change_password(conn, user, req, keep_token=fixedit_session)


@router.get("/me/subscriptions", response_model=list[int])
def my_subscriptions(user: CurrentUser = Depends(get_current_user)):
    with get_db() as conn:
        return issues_svc.my_subscriptions(conn, user)
