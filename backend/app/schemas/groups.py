from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class GroupIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = Field(default="", max_length=500)
    # SPEC §4: the group's current course (decides its lane) and its schedule text.
    course_id: int | None = None
    schedule_text: str = Field(default="", max_length=200)


class GroupCourseOut(BaseModel):
    id: int
    title: str
    expires_at: datetime | None


class GroupOut(BaseModel):
    id: int
    name: str
    description: str
    members_count: int
    courses: list[GroupCourseOut]
    course_id: int | None = None
    course_title: str | None = None
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    schedule_text: str = ""


class GroupMembersAdd(BaseModel):
    student_ids: list[int] = Field(min_length=1, max_length=500)


class GroupMembersAddOut(BaseModel):
    added: int


class GradeBulkAdd(BaseModel):
    grade_level: Literal["G10", "G11", "G12"]
    dry_run: bool = False


class GradeBulkAddOut(BaseModel):
    would_add: int | None = None
    added: int | None = None


class GroupCourseAssign(BaseModel):
    expires_at: datetime | None = None


class GroupCard(BaseModel):
    """One card in the groups screen's Basics / Advanced lanes (design Admin-Groups)."""

    id: int
    name: str
    schedule_text: str
    course_id: int | None
    course_title: str | None
    track: Literal["est", "sat"] | None
    stage: Literal["basics", "advanced"] | None
    members_count: int
    # Basics: lessons finished per student on average; Advanced: exams solved per student.
    progress_done: int
    progress_total: int
    progress_percent: int
    attendance_percent: int | None
    average_percent: float | None


class GroupsBoardOut(BaseModel):
    basics: list[GroupCard]
    advanced: list[GroupCard]
    no_course: list[GroupCard]


class StandingRow(BaseModel):
    rank: int
    student_id: int
    full_name: str
    student_code: str | None
    points: int
    # Average % on the group's course exams (None before any exam).
    score_percent: float | None
    # Places gained (+) or lost (-) since the week started; None for students who joined this week.
    trend: int | None


class GroupStandingsOut(BaseModel):
    group: GroupCard
    members: list[StandingRow]


class PointsUpdate(BaseModel):
    points: int = Field(ge=0, le=1_000_000)


class PromoteIn(BaseModel):
    target_course_id: int | None = None


class MoveMemberIn(BaseModel):
    to_group_id: int
