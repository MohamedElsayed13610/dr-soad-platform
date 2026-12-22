"""Keeps «أخطائي» up to date when an attempt is graded (SPEC §7). Called from grade_attempt, so the
student's submit and the server's auto-submit both go through it, in the same transaction."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.exams import Exam, ExamAttempt, ExamKind, ExamQuestion
from app.models.mistakes import RESOLVE_STREAK, StudentMistake

# SPEC §7: "On grading any basic/mock attempt". Challenges (P7) are left out until that phase.
TRACKED_KINDS = (ExamKind.basic, ExamKind.mock)

# (question, picked label or None when skipped, is_correct)
Graded = tuple[ExamQuestion, str | None, bool]


def after_grading(db: Session, attempt: ExamAttempt, exam: Exam, results: list[Graded]) -> None:
    from_bank = [r for r in results if r[0].bank_question_id]
    if not from_bank:
        return
    if exam.kind in TRACKED_KINDS:
        _add_missed(db, attempt, from_bank)
    elif exam.kind == ExamKind.practice:
        _practice(db, attempt, from_bank)


def _add_missed(db: Session, attempt: ExamAttempt, results: list[Graded]) -> None:
    """Every wrong or skipped bank question is (re)opened with its streak back at 0."""
    missed: dict[int, tuple[ExamQuestion, str | None]] = {}
    for q, label, ok in results:
        if not ok:
            missed[q.bank_question_id] = (q, label)
    if not missed:
        return
    stmt = insert(StudentMistake).values([
        {
            "user_id": attempt.user_id, "bank_question_id": bank_id, "lesson_id": q.lesson_id,
            "first_attempt_id": attempt.id, "source_exam_question_id": q.id, "last_answer_label": label,
            "correct_streak": 0,
        }
        for bank_id, (q, label) in missed.items()
    ])
    db.execute(stmt.on_conflict_do_update(
        constraint="uq_student_mistakes_user_question",
        set_={
            "correct_streak": 0, "resolved_at": None, "lesson_id": stmt.excluded.lesson_id,
            "source_exam_question_id": stmt.excluded.source_exam_question_id,
            "last_answer_label": stmt.excluded.last_answer_label, "updated_at": func.now(),
        },
    ))


def _practice(db: Session, attempt: ExamAttempt, results: list[Graded]) -> None:
    """Right → streak + 1 (2 resolves it); wrong or skipped → streak back to 0."""
    by_bank = {q.bank_question_id: (label, ok) for q, label, ok in results}
    rows = db.scalars(
        select(StudentMistake).where(
            StudentMistake.user_id == attempt.user_id, StudentMistake.bank_question_id.in_(by_bank),
            StudentMistake.resolved_at.is_(None),
        )
    ).all()
    now = utcnow()
    for row in rows:
        label, ok = by_bank[row.bank_question_id]
        if ok:
            row.correct_streak += 1
            if row.correct_streak >= RESOLVE_STREAK:
                row.resolved_at = now
        else:
            row.correct_streak = 0
            row.last_answer_label = label
