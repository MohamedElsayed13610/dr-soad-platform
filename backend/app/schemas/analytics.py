"""«تحليلاتي» (SPEC §13, design Analytics): one student's results for one stage."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

StageL = Literal["basics", "advanced"]


class AnalyticsLesson(BaseModel):
    lesson_id: int
    title: str
    correct: int
    total: int
    percentage: int


class AnalyticsWeek(BaseModel):
    week_start: date
    answered: int


class AnalyticsPoint(BaseModel):
    """One exam on the trend line: its best attempt (basics: %, advanced: scaled score)."""

    exam_id: int
    attempt_id: int
    title: str
    value: int
    submitted_at: datetime
    # The group's average on this exam, best attempt per member, same unit as `value` (PHASE-R R5.5:
    # the chart's dashed reference line, design v2 Main). None without a group.
    group_avg: int | None = None


class AnalyticsSection(BaseModel):
    id: int
    title: str
    done: int
    total: int


class AnalyticsMock(BaseModel):
    exam_id: int
    title: str
    attempt_id: int | None
    scaled: int | None
    starts_at: datetime | None


class AnalyticsAttendance(BaseModel):
    rate: int | None
    total: int
    absent: int
    late: int


class AnalyticsPoints(BaseModel):
    group_name: str
    points: int
    rank: int
    of: int


class BasicsStats(BaseModel):
    quizzes_total: int
    quizzes_done: int
    avg_points: float | None
    avg_total: float | None
    avg_percentage: int | None
    lessons_total: int
    lessons_done: int
    sections: list[AnalyticsSection]


class AdvancedStats(BaseModel):
    mocks_total: int
    mocks_done: int
    avg_scaled: int | None
    best_scaled: int | None
    best_title: str | None
    next_mock_at: datetime | None
    scaled_max: int
    mocks: list[AnalyticsMock]


class AnalyticsOut(BaseModel):
    stage: StageL
    current_stage: StageL | None
    track: Literal["est", "sat"] | None
    stages: list[StageL]
    attendance: AnalyticsAttendance
    points: AnalyticsPoints | None
    trend: list[AnalyticsPoint]
    lessons: list[AnalyticsLesson]
    weeks: list[AnalyticsWeek]
    basics: BasicsStats | None = None
    advanced: AdvancedStats | None = None
