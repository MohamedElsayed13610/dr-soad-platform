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


# ------------------------------------------------------------------ monthly parent report (P6 4/4) --

class MonthlyExamRow(BaseModel):
    title: str
    kind: str
    submitted_at: datetime | None
    score_points: int
    total_points: int
    percentage: int
    scaled: int | None = None


class MonthlyNote(BaseModel):
    body: str
    created_at: datetime


class MonthlyReportOut(BaseModel):
    """تقرير ولي الأمر: one student's month (design Admin-Reports / Parent-Portal "تقرير نوفمبر")."""
    student_id: int
    full_name: str
    student_code: str
    course_title: str | None
    group_name: str | None
    month: str
    attended: int
    sessions: int
    absences: list[datetime]
    average_kind: str  # percent (quizzes) | scaled (mocks)
    average: int | None
    exams_count: int
    rank: int | None
    rank_of: int | None
    strong: list[str]
    weak: list[str]
    summary: str
    exams: list[MonthlyExamRow]
    notes: list[MonthlyNote]


class ParentReportRow(BaseModel):
    report: MonthlyReportOut
    guardian_phone: str
    portal: bool  # the parent can open it in the portal
    opened: bool  # the parent opened this month's report


class ParentReportsOut(BaseModel):
    group: ReportGroupOut
    month: str
    rows: list[ParentReportRow]
