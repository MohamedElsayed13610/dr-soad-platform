"""Keeps «أخطائي» up to date when an attempt is graded (SPEC §7). Called from grade_attempt, so the
student's submit and the server's auto-submit both go through it, in the same transaction.

Foundation rule 1.3.3: every wrong or skipped question of a handed-in quiz or mock counts, in the
bank or not. A bank question is kept by its bank id (one mistake per student, whichever exam it
came in); a question that isn't in the bank by the exam question itself."""

from __future__ import annotations

from sqlalchemy import func, or_, select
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
    if exam.kind in TRACKED_KINDS:
        add_missed(db, attempt, results)
    elif exam.kind == ExamKind.practice:
        _practice(db, attempt, results)


def add_missed(db: Session, attempt: ExamAttempt, results: list[Graded], *, reopen: bool = True) -> int:
    """Every wrong or skipped question is (re)opened with its streak back at 0. With reopen=False
    (the backfill of old attempts) existing mistakes are left exactly as they are. Returns how many
    rows were written."""
    by_bank: dict[int, tuple[ExamQuestion, str | None]] = {}
    by_question: dict[int, tuple[ExamQuestion, str | None]] = {}
    for q, label, ok in results:
        if ok:
            continue
        if q.bank_question_id:
            by_bank[q.bank_question_id] = (q, label)
        else:
            by_question[q.id] = (q, label)
    written = 0

    def row(q: ExamQuestion, label: str | None, bank_id: int | None) -> dict:
        return {
            "user_id": attempt.user_id, "bank_question_id": bank_id, "exam_question_id": None if bank_id else q.id,
            "lesson_id": q.lesson_id, "first_attempt_id": attempt.id, "source_exam_question_id": q.id,
            "last_answer_label": label, "correct_streak": 0,
        }

    def upsert(stmt, **target):
        if not reopen:
            return stmt.on_conflict_do_nothing(**target)
        return stmt.on_conflict_do_update(
            **target,
            set_={
                "correct_streak": 0, "resolved_at": None, "lesson_id": stmt.excluded.lesson_id,
                "source_exam_question_id": stmt.excluded.source_exam_question_id,
                "last_answer_label": stmt.excluded.last_answer_label, "updated_at": func.now(),
            },
        )

    if by_bank:
        stmt = insert(StudentMistake).values([row(q, label, bank_id) for bank_id, (q, label) in by_bank.items()])
        written += len(db.execute(upsert(stmt, constraint="uq_student_mistakes_user_question").returning(StudentMistake.id)).all())
    if by_question:
        stmt = insert(StudentMistake).values([row(q, label, None) for q, label in by_question.values()])
        written += len(db.execute(upsert(
            stmt, index_elements=["user_id", "exam_question_id"], index_where=StudentMistake.exam_question_id.is_not(None),
        ).returning(StudentMistake.id)).all())
    return written


def _practice(db: Session, attempt: ExamAttempt, results: list[Graded]) -> None:
    """Right → streak + 1 (2 resolves it); wrong or skipped → streak back to 0. A practice question
    is a copy of a bank question (bank_question_id) or of an exam-only one (source_question_id)."""
    by_bank = {q.bank_question_id: (label, ok) for q, label, ok in results if q.bank_question_id}
    by_question = {q.source_question_id: (label, ok) for q, label, ok in results if not q.bank_question_id and q.source_question_id}
    if not by_bank and not by_question:
        return
    rows = db.scalars(
        select(StudentMistake).where(
            StudentMistake.user_id == attempt.user_id, StudentMistake.resolved_at.is_(None),
            or_(StudentMistake.bank_question_id.in_(by_bank), StudentMistake.exam_question_id.in_(by_question)),
        )
    ).all()
    now = utcnow()
    for row in rows:
        # A mistake saved to the bank later keeps its exam question too (mock_builder.save_to_bank).
        label, ok = by_bank.get(row.bank_question_id) or by_question[row.exam_question_id]
        if ok:
            row.correct_streak += 1
            if row.correct_streak >= RESOLVE_STREAK:
                row.resolved_at = now
        else:
            row.correct_streak = 0
            row.last_answer_label = label
