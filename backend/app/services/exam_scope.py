"""Which exams count. A student's own practice quiz (SPEC §7, «أخطائي») is private review: it never
appears in admin lists and never feeds scores, averages, points, reports or progress."""

from app.models.exams import Exam, ExamKind


def scored():
    """WHERE clause for exams that count (everything except practice quizzes)."""
    return Exam.kind != ExamKind.practice
