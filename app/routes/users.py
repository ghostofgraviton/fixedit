from fastapi import APIRouter, Depends

from app.auth import CurrentUser, require_admin
from app.db import get_db
from app.schemas import (
    BanUpdateRequest,
    PasswordResetRequest,
    UserCreateRequest,
    UserSummary,
)
from app.services import users as users_svc

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=list[UserSummary])
def list_users(admin: CurrentUser = Depends(require_admin)):
    with get_db() as conn:
        return users_svc.list_users(conn, admin)


@router.post("", response_model=UserSummary, status_code=201)
def create_user(
    req: UserCreateRequest,
    admin: CurrentUser = Depends(require_admin),
):
    with get_db(write=True) as conn:
        return users_svc.create_user(conn, admin, req)


@router.patch("/{roll}/ban", response_model=UserSummary)
def set_ban(
    roll: str,
    req: BanUpdateRequest,
    admin: CurrentUser = Depends(require_admin),
):
    with get_db(write=True) as conn:
        return users_svc.set_ban(conn, admin, roll, req.banned)


@router.post("/{roll}/reset-password", status_code=204)
def reset_password(
    roll: str,
    req: PasswordResetRequest,
    admin: CurrentUser = Depends(require_admin),
):
    with get_db(write=True) as conn:
        users_svc.reset_password(conn, admin, roll, req)
