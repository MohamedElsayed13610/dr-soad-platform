from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class ParentPortalOut(BaseModel):
    """«بوابة ولي الأمر» on the student file (Phase R4)."""
    enabled: bool  # the switch (on by default)
    phone_ok: bool = False  # the guardian phone is a number a parent can log in with
    open: bool = False  # enabled and phone_ok: the parent can log in with the code + that phone
    has_logged_in: bool = False
    last_login_at: datetime | None = None


class ParentPortalSet(BaseModel):
    enabled: bool


class ParentLoginIn(BaseModel):
    student_code: str = Field(min_length=1, max_length=32)
    phone: str = Field(min_length=1, max_length=40)


class ParentAddChildIn(BaseModel):
    student_code: str = Field(min_length=1, max_length=32)


class ParentMeOut(BaseModel):
    full_name: str
    relation: str = ""


class ChildOut(BaseModel):
    id: int
    full_name: str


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


# ---------------------------------------------------------------------- parent portal (part 2) --

class ParentKidOut(BaseModel):
    id: int
    full_name: str
    student_code: str = ""


class ParentExamRow(BaseModel):
    title: str
    kind: str  # basic | mock (practice quizzes don't count)
    submitted_at: datetime | None
    score_points: float
    total_points: float
    percentage: int
    scaled: int | None = None  # mocks only (SPEC §6.2)


class ParentSessionRow(BaseModel):
    title: str
    starts_at: datetime
    status: str  # present | late | absent | excused


class ParentAbsence(BaseModel):
    title: str
    starts_at: datetime
    has_recording: bool


class ParentAverage(BaseModel):
    kind: str  # scaled (advanced: mocks) | percent (basics: quizzes)
    value: int
    count: int
    max: int | None = None


class ParentNoteOut(BaseModel):
    body: str
    created_at: datetime


class ParentChildOverview(BaseModel):
    """Design Parent-Portal in one request: the screen and its tabs (الحضور، الدرجات)."""
    children: list[ParentKidOut]
    child: ParentKidOut
    grade_level: str | None
    course_title: str | None
    track: str | None
    stage: str | None
    group_name: str | None
    group_color_key: int | None = None  # the folder card's colour pair (PHASE-R R5.2); None without a group
    schedule_text: str = ""
    basics_average: int | None = None  # the stage note once in advanced
    lessons_done: int | None = None  # basics
    # Foundation rule 1.3.6: every Basics lesson watched (the «البيزكس» bar fills only then).
    basics_complete: bool = False
    lessons_total: int | None = None
    month_attended: int = 0
    month_total: int = 0
    # «غاب 3 حصص الشهر ده» on the parent home (design v2 Parent).
    month_absent: int = 0
    last_absence: ParentAbsence | None = None  # an absence in the last 14 days
    average: ParentAverage | None = None
    rank: int | None = None
    rank_of: int | None = None
    strong: list[str] = []
    weak: list[str] = []
    exams: list[ParentExamRow] = []  # newest first, at most 20
    sessions: list[ParentSessionRow] = []  # newest first, at most 30
    notes: list[ParentNoteOut] = []  # visible_to_parent only, newest first
    subscription_status: str
    subscription_expires_at: datetime | None
