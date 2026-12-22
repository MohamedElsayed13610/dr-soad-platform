from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class ReportGroupOut(BaseModel):
    id: int
    name: str
    course_title: str | None
    stage: str | None


class QuizAverage(BaseModel):
    exam_id: int
    title: str
    average: int  # % of the group's best attempts
    students: int


class LessonWeakness(BaseModel):
    title: str
    percentage: int


class PerformanceRow(BaseModel):
    student_id: int
    full_name: str
    average: int | None  # % over this month's exams (best attempt per exam)
    attendance: int | None  # % of this month's sessions
    points: int
    status: str  # excellent | follow_up | weak | none


class GroupPerformanceOut(BaseModel):
    group: ReportGroupOut
    month: str
    quizzes: list[QuizAverage]
    weak_lessons: list[LessonWeakness]
    students: list[PerformanceRow]


class GridSession(BaseModel):
    id: int
    title: str
    starts_at: datetime


class GridRow(BaseModel):
    student_id: int
    full_name: str
    cells: list[str | None]  # present | late | absent | excused | None (no record), one per session
    rate: int | None


class GroupAttendanceOut(BaseModel):
    group: ReportGroupOut
    month: str
    sessions: list[GridSession]
    rows: list[GridRow]
    average: int | None


class ExamResultRow(BaseModel):
    student_id: int
    full_name: str
    student_code: str
    rank: int | None
    score_points: int | None
    total_points: int | None
    percentage: int | None
    scaled: int | None
    submitted_at: datetime | None


class ExamResultsOut(BaseModel):
    exam_id: int
    title: str
    kind: str
    group: ReportGroupOut | None
    taken: int
    average: int | None
    rows: list[ExamResultRow]


class SubscriptionRow(BaseModel):
    student_id: int
    full_name: str
    student_code: str
    group_name: str | None
    phone: str
    guardian_phone: str
    expires_at: datetime | None
    status: str  # effective: active | expired | suspended


class SubscriptionsOut(BaseModel):
    month: str
    rows: list[SubscriptionRow]
