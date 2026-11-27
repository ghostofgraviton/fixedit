from typing import Literal
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    roll: str = Field(min_length=1)
    password: str = Field(min_length=1)


class PasswordChangeRequest(BaseModel):
    old_password: str = Field(min_length=1)
    new_password: str = Field(min_length=4)


class UserSummary(BaseModel):
    roll: str
    role: Literal["student", "admin"]
    name: str
    banned: bool
    raised_count: int
    subscribed_count: int


class UserCreateRequest(BaseModel):
    roll: str = Field(min_length=1)
    role: Literal["student", "admin"]
    name: str = Field(default="")
    password: str = Field(min_length=4, default="password123")


class BanUpdateRequest(BaseModel):
    banned: bool


class PasswordResetRequest(BaseModel):
    new_password: str = Field(min_length=4)


class IssueCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=100)
    body: str = Field(min_length=5)
    tags: list[str] = Field(default_factory=list)
    block: str = Field(default="", max_length=32)
    floor: str = Field(default="", max_length=16)
    room: str = Field(default="", max_length=16)
    priority: Literal["low", "normal", "urgent"] = "normal"


class IssueUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=100)
    body: str | None = Field(default=None, min_length=5)
    tags: list[str] | None = None
    block: str | None = Field(default=None, max_length=32)
    floor: str | None = Field(default=None, max_length=16)
    room: str | None = Field(default=None, max_length=16)
    priority: Literal["low", "normal", "urgent"] | None = None


class IssueStatusRequest(BaseModel):
    status: Literal["open", "closed"]


class SimilarIssueQuery(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(default="")
    limit: int = Field(default=4, ge=1, le=10)


class IssueListItem(BaseModel):
    uid: int
    author: str
    title: str
    status: Literal["open", "closed"]
    tags: list[str]
    block: str
    floor: str
    room: str
    priority: Literal["low", "normal", "urgent"]
    subs_count: int
    comments_count: int
    has_solution: bool
    accepted_comment_no: int | None
    is_subscribed: bool
    created_at: str
    updated_at: str


class IssueDetail(IssueListItem):
    body: str


class SimilarIssueMatch(BaseModel):
    uid: int
    title: str
    status: Literal["open", "closed"]
    tags: list[str]
    subs_count: int
    is_subscribed: bool
    score: float


class CommentCreateRequest(BaseModel):
    body: str = Field(min_length=5)
    is_solution: bool = False


class CommentUpdateRequest(BaseModel):
    body: str = Field(min_length=5)
    is_solution: bool | None = None


class CommentItem(BaseModel):
    issue_uid: int
    comment_no: int
    roll: str
    body: str
    is_solution: bool
    is_accepted: bool
    votes_count: int
    has_voted: bool
    created_at: str
