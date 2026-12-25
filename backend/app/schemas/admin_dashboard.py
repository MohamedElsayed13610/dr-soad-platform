"""Phase 9: GET /admin/dashboard -- one aggregated request for the admin overview screen."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.groups import GroupCard


class AdminDashboardStudentsOut(BaseModel):
    total: int
    active: int
    inactive: int
    by_subscription: dict[str, int]
    new_this_month: int


class AdminDashboardCoursesOut(BaseModel):
    total: int
    published: int
    unpublished: int


class AdminDashboardGroupsOut(BaseModel):
    total: int


class AdminDashboardSessionOut(BaseModel):
    id: int
    title: str
    course_title: str
    starts_at: datetime
    ends_at: datetime


class AdminDashboardSessionsOut(BaseModel):
    upcoming_7d: int
    live_now: int
    pending_finalization: int
    next: AdminDashboardSessionOut | None


class AdminDashboardExamsOut(BaseModel):
    published: int
    open_now: int
    upcoming_7d: int


class AdminDashboardAttendanceOut(BaseModel):
    rate_30d: int
    records_30d: int


class AdminActivityRow(BaseModel):
    id: int
    actor_label: str
    action: str
    entity_type: str
    entity_id: str
    summary: dict
    created_at: datetime


class AdminWarning(BaseModel):
    code: str
    message: str
    count: int | None = None
    severity: Literal["info", "warning", "danger"] = "warning"


class AdminTodaySession(BaseModel):
    """One of today's (Cairo) sessions on the admin home."""

    id: int
    title: str
    course_title: str
    group_name: str | None
    group_color: int | None
    starts_at: datetime
    ends_at: datetime
    finalized: bool


class AdminOpenExam(BaseModel):
    """A published exam open right now: how many of the students who can see it handed it in."""

    id: int
    title: str
    kind: Literal["basic", "mock", "challenge"]
    track: Literal["est", "sat"]
    stage: Literal["basics", "advanced"]
    ends_at: datetime | None
    solved: int
    eligible: int


class AdminNeed(BaseModel):
    """One row of «محتاجين منك دلوقتي»: something only the teacher can act on, with where to act."""

    code: str
    title: str
    detail: str = ""
    count: int | None = None
    href: str
    tone: Literal["danger", "warning", "info"] = "warning"


class AdminLatestResult(BaseModel):
    attempt_id: int
    student_id: int
    student_name: str
    group_color: int | None
    exam_title: str
    percentage: int
    submitted_at: datetime


class AdminDashboardOut(BaseModel):
    students: AdminDashboardStudentsOut
    courses: AdminDashboardCoursesOut
    groups: AdminDashboardGroupsOut
    sessions: AdminDashboardSessionsOut
    exams: AdminDashboardExamsOut
    attendance: AdminDashboardAttendanceOut
    recent_activity: list[AdminActivityRow]
    warnings: list[AdminWarning]
    # PHASE-R R6 admin home: today, exams open now, the groups, «محتاجين منك دلوقتي», latest results.
    today: list[AdminTodaySession] = []
    open_exams: list[AdminOpenExam] = []
    # Foundation rule 1.3.13: «N امتحانات مفتوحة» counts open exams that someone can take (eligible > 0),
    # all of them, not just the ones listed.
    open_exams_total: int = 0
    groups_preview: list[GroupCard] = []
    needs: list[AdminNeed] = []
    latest_results: list[AdminLatestResult] = []
