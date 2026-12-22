from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class ParentPortalIn(BaseModel):
    name: str = Field(default="", max_length=120)
    phone: str = Field(min_length=8, max_length=40)
    relation: str = Field(default="", max_length=40)


class ParentPortalOut(BaseModel):
    """The student's parent account, as the admin sees it (SPEC §12)."""
    enabled: bool
    parent_id: int | None = None
    name: str = ""
    phone: str = ""
    relation: str = ""
    has_logged_in: bool = False
    # Another child already uses this account (siblings share one login).
    siblings: int = 0


class ParentPortalCreated(BaseModel):
    portal: ParentPortalOut
    # Only when a new code was made: a new account or a reset. Shown once, like a student's password.
    generated_code: str | None = None


class NoteIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    visible_to_parent: bool = False


class NotePatch(BaseModel):
    body: str | None = Field(default=None, min_length=1, max_length=2000)
    visible_to_parent: bool | None = None


class NoteOut(BaseModel):
    id: int
    body: str
    visible_to_parent: bool
    created_at: datetime
    created_by_name: str = ""
