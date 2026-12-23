from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import HttpUrlStr

AttendanceStatusL = Literal["present", "late", "absent", "excused"]
AttendanceStatusOrUnmarkedL = Literal["present", "late", "absent", "excused", "unmarked"]
StatusFilterL = Literal["upcoming", "live", "ended"]


class LiveSessionIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=500)
    course_id: int | None = None
    # SPEC §16 R1.7: forms pick a track + stage (or a group) and the API resolves the course.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    group_id: int | None = None
    provider: str = Field(default="Zoom", max_length=80)
    join_url: HttpUrlStr = Field(min_length=1, max_length=800)
    starts_at: datetime
    ends_at: datetime
    recording_url: HttpUrlStr | None = Field(default=None, max_length=800)
    is_active: bool = True

    @model_validator(mode="after")
    def check_times(self):
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        return self


class LiveSessionPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=500)
    course_id: int | None = None
    # SPEC §16 R1.7: forms pick a track + stage (or a group) and the API resolves the course.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    group_id: int | None = None
    provider: str | None = Field(default=None, max_length=80)
    join_url: HttpUrlStr | None = Field(default=None, min_length=1, max_length=800)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    recording_url: HttpUrlStr | None = Field(default=None, max_length=800)
    is_active: bool | None = None


class AttendanceSummary(BaseModel):
    present: int
    late: int
    absent: int
    excused: int
    unmarked: int


class AdminLiveSessionOut(BaseModel):
    id: int
    title: str
    description: str
    course_id: int
    course_title: str
    # PHASE-R R6: the admin list names the stage («EST · بيزكس»), not the course.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    group_id: int | None
    group_name: str | None
    provider: str
    join_url: str
    starts_at: datetime
    ends_at: datetime
    recording_url: str | None
    is_active: bool
    attendance_finalized_at: datetime | None
    audience_count: int
    attendance: AttendanceSummary


class AttendanceRow(BaseModel):
    student_id: int
    full_name: str
    student_code: str | None
    grade_level: str | None
    status: AttendanceStatusOrUnmarkedL
    source: str | None
    joined_at: datetime | None
    note: str
    # For the WhatsApp buttons (SPEC §11); empty when not on file.
    phone: str = ""
    guardian_phone: str = ""


class FollowUpRow(BaseModel):
    """SPEC §10 "محتاجين متابعة": two absences in a row, or 4+ lates this (Cairo) month."""

    student_id: int
    full_name: str
    reason: Literal["absent_streak", "late_month"]
    count: int
    guardian_phone: str = ""


class AttendanceSheetOut(BaseModel):
    session: AdminLiveSessionOut
    counts: AttendanceSummary
    students: list[AttendanceRow]
    late_threshold_minutes: int = 15
    follow_up: list[FollowUpRow] = []


class AttendanceUpdateIn(BaseModel):
    status: AttendanceStatusOrUnmarkedL
    note: str | None = None


class AttendanceBulkRecord(BaseModel):
    student_id: int
    status: AttendanceStatusOrUnmarkedL
    note: str | None = None


class AttendanceBulkIn(BaseModel):
    records: list[AttendanceBulkRecord] = Field(min_length=1, max_length=1000)


# --------------------------------------------------------------------------------- student ----

class MyAttendance(BaseModel):
    status: AttendanceStatusOrUnmarkedL
    joined_at: datetime | None


class LiveSessionCard(BaseModel):
    id: int
    title: str
    course_id: int
    course_title: str
    provider: str
    starts_at: datetime
    ends_at: datetime
    # An access-checked redirect on this API (never the stored link; SECURITY.md B4).
    recording_open_url: str | None
    can_join: bool
    join_opens_at: datetime
    my_attendance: MyAttendance


class JoinResponse(BaseModel):
    join_url: str
    attendance_status: AttendanceStatusL


# ------------------------------------------------------------ student live page (design Student-Live) ----

class LiveWeekItem(BaseModel):
    kind: Literal["session", "exam"]
    title: str
    starts_at: datetime


class LivePastRow(BaseModel):
    id: int
    title: str
    starts_at: datetime
    # present / late / absent / excused; unmarked = closed before she joined the group (no status shown)
    status: str
    minutes_late: int | None = None
    recording_open_url: str | None = None


class LivePageAttendance(BaseModel):
    present: int = 0
    late: int = 0
    absent: int = 0
    excused: int = 0


class LivePageOut(BaseModel):
    group_name: str | None = None
    schedule_text: str = ""
    late_threshold_minutes: int = 15
    join_open_minutes: int = 10
    next: LiveSessionCard | None = None
    week: list[LiveWeekItem] = []
    attendance: LivePageAttendance = LivePageAttendance()
    past: list[LivePastRow] = []
