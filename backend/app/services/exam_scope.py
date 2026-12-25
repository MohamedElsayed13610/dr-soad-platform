"""Which exams count. A student's own practice quiz (SPEC §7, «أخطائي») is private review: it never
appears in admin lists and never feeds scores, averages, points, reports or progress."""

from sqlalchemy import and_, or_

from app.models.exams import Exam, ExamKind


def scored():
    """WHERE clause for exams that count (everything except practice quizzes)."""
    return Exam.kind != ExamKind.practice


def for_group(group_id, course_id):
    """WHERE clause for the exams a group's students can take (foundation rule 1.3.2): published,
    counted, on the group's stage course, and set for the whole stage or for this very group
    (exams.group_id). group_id and course_id are values or columns, so the same rule serves one
    group and a join over many."""
    return and_(
        Exam.course_id == course_id, Exam.is_published.is_(True), scored(),
        or_(Exam.group_id.is_(None), Exam.group_id == group_id),
    )


def mocks_for_group(group_id, course_id):
    """The mocks among for_group(): what «حلّيت X موك من Y» and the Advanced group cards count."""
    return and_(for_group(group_id, course_id), Exam.kind == ExamKind.mock)
