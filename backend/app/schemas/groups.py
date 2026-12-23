from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


TrackL = Literal["est", "sat"]
StageL = Literal["basics", "advanced"]


class GroupIn(BaseModel):
    """PATCH a group. SPEC §16 D3: the admin picks track + stage, never a course; leaving both out
    keeps the group's stage."""

    name: str = Field(min_length=2, max_length=140)
    description: str = Field(default="", max_length=500)
    track: TrackL | None = None
    stage: StageL | None = None
    schedule_text: str = Field(default="", max_length=200)
    # PHASE-R R5.2: the box / folder colour pair (0–7). Left out: kept on PATCH, round-robin on create.
    color_key: int | None = Field(default=None, ge=0, le=7)

    @model_validator(mode="after")
    def _track_with_stage(self) -> "GroupIn":
        if (self.track is None) != (self.stage is None):
            raise ValueError("track and stage go together")
        return self


class GroupCreate(GroupIn):
    track: TrackL
    stage: StageL


class GroupCourseOut(BaseModel):
    id: int
    title: str
    expires_at: datetime | None
    is_review: bool = False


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
    color_key: int = 0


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
    color_key: int = 0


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


class MoveMemberIn(BaseModel):
    to_group_id: int


class NewGroupIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    track: TrackL
    stage: StageL
    schedule_text: str = Field(default="", max_length=200)
    color_key: int | None = Field(default=None, ge=0, le=7)


class MoveTarget(BaseModel):
    """An existing group or a new one, exactly one of the two."""

    group_id: int | None = None
    new_group: NewGroupIn | None = None

    @model_validator(mode="after")
    def _exactly_one(self) -> "MoveTarget":
        if (self.group_id is None) == (self.new_group is None):
            raise ValueError("send group_id or new_group")
        return self


class MoveStudentsIn(BaseModel):
    """SPEC §16 D4 "انقليهم لجروب جديد"."""

    student_ids: list[int] = Field(min_length=1, max_length=500)
    target: MoveTarget


class MoveStudentsOut(BaseModel):
    group: GroupOut
    moved: int


class StageOut(BaseModel):
    """One of the four stages (admin الدروس tabs). `course_id` is null while the stage is duplicated."""

    track: TrackL
    stage: StageL
    label: str
    course_id: int | None
    lessons_count: int
    duplicated: list[dict] = []


# ------------------------------------------------------------------ PHASE-R R6 the group file ----


class GroupFileMember(BaseModel):
    """One student of the group, ranked by points, with what the leaderboard, «محتاجين منك» and the
    lesson matrix need. Percentages are over the group's stage exams, the tries that count."""

    student_id: int
    full_name: str
    student_code: str | None
    phone: str = ""
    address: str = ""
    points: int
    rank: int
    trend: int | None  # places gained (+) or lost (-) this week; None = joined this week
    sticker: str | None = None  # the highest one unlocked
    average: int | None = None
    exams: int = 0
    last_change: int | None = None  # last exam against the one before it
    attendance: int | None = None  # over the group's last 12 sessions with a mark
    lessons: dict[int, int] = {}  # lesson_id → % right


class GroupFileExam(BaseModel):
    exam_id: int
    title: str
    kind: str
    solved: int
    mean: int
    top_name: str
    top: int
    low_name: str
    low: int
    below_half: int


class GroupFileSession(BaseModel):
    session_id: int
    title: str
    starts_at: datetime
    attended: int  # present or late
    marked: int


class GroupFileLesson(BaseModel):
    lesson_id: int
    title: str
    average: int


class GroupFileOut(BaseModel):
    detail: GroupOut  # the group itself (stage courses, description) for the page's own forms
    group: GroupCard
    members: list[GroupFileMember]  # by rank
    exams: list[GroupFileExam]  # oldest first, the last 12
    sessions: list[GroupFileSession]  # oldest first, the last 12
    lessons: list[GroupFileLesson]  # course order
