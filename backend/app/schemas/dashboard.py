"""Phase 8: the student dashboard, one request (ARCHITECTURE.md §5.2)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from app.schemas.courses import CourseCard
from app.schemas.live import LiveSessionCard
from app.schemas.student_exams import Result, StudentExamCard

AccessBlockedReasonL = Literal["subscription_expired", "subscription_pending", "subscription_suspended"]


class AccessBlockedOut(BaseModel):
    reason: AccessBlockedReasonL


class AttendanceSummaryOut(BaseModel):
    total: int
    present: int
    absent: int
    late: int
    excused: int
    rate: int
    # Foundation rule 1.3.10: which sessions the rate is over, said beside it. The student home shows
    # her current stage's sessions ("basics" / "advanced"); None = all her sessions.
    stage: str | None = None


class DashboardStudentOut(BaseModel):
    id: int
    full_name: str
    student_code: str | None
    grade_level: str | None


class StickerOut(BaseModel):
    name: str
    threshold: int
    unlocked: bool


class NextStickerOut(BaseModel):
    name: str
    points_needed: int
    # Progress from the previous sticker's threshold to this one (design: "فاضلك 260 نقطة").
    progress_percent: int


class LeaderboardRow(BaseModel):
    rank: int
    full_name: str
    points: int
    trend: int | None
    is_me: bool


class PointsCardOut(BaseModel):
    """SPEC §4: the student's points in their group, rank "4 من 24", stickers and the group board."""

    group_name: str
    stage: Literal["basics", "advanced"] | None
    track: Literal["est", "sat"] | None
    # The group's current course (SPEC §3: the student's current stage). Basics progress is the
    # matching entry in `courses`; Advanced progress is exams solved out of the published ones.
    course_id: int | None = None
    course_title: str | None = None
    exams_done: int = 0
    exams_total: int = 0
    # Foundation rule 1.3.6: the Basics an Advanced student did (her review Basics), lessons with a
    # video finished out of all its lessons. «خلصت البيزكس» and the tick need basics_done == basics_total.
    basics_done: int = 0
    basics_total: int = 0
    points: int
    rank: int
    of: int
    next_sticker: NextStickerOut | None
    stickers: list[StickerOut]
    board: list[LeaderboardRow]


class NextLessonOut(BaseModel):
    """PHASE-R R6 «كمّل»: the first lesson of her own stage she hasn't finished, the notebook it opens."""

    id: int
    number: int
    title: str
    unit: str
    state: Literal["new", "mid"]
    percent: int


class DashboardOut(BaseModel):
    student: DashboardStudentOut
    access_blocked: AccessBlockedOut | None
    courses: list[CourseCard]
    next_session: LiveSessionCard | None
    next_exam: StudentExamCard | None
    attendance: AttendanceSummaryOut
    unread_notifications: int
    recent_results: list[Result]
    # None while the student has no group.
    points: PointsCardOut | None = None
    # PHASE-R R6: «كمّل» opens this lesson; seen / total are her own stage's lessons.
    next_lesson: NextLessonOut | None = None
    lessons_seen: int = 0
    lessons_total: int = 0
