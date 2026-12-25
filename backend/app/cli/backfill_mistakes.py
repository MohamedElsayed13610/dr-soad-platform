"""One-off (foundation rule 1.3.3, migration 0028): add to «أخطائي» the wrong and skipped questions
of quizzes and mocks handed in before every question counted (only bank questions did before).

    python -m app.cli.backfill_mistakes            # report only, changes nothing
    python -m app.cli.backfill_mistakes --apply    # add the missing mistakes

Goes through every handed-in (submitted or timed-out) quiz and mock attempt, oldest first, and adds
each wrong or skipped question she has no mistake for yet. A mistake she already has is left exactly
as it is (its streak, and resolved if she resolved it). Running it twice adds nothing the second time.
Prints student codes and counts only.
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.db.session import SessionLocal
from app.models.exams import AttemptStatus, Exam, ExamAnswer, ExamAttempt, ExamQuestion
from app.models.identity import User
from app.services import mistakes_track

HANDED_IN = (AttemptStatus.submitted, AttemptStatus.expired)


def backfill(db: Session, *, apply: bool) -> Counter:
    """Returns rows written per student code (what would be written, without apply)."""
    attempts = db.execute(
        select(ExamAttempt, User.student_code)
        .join(Exam, Exam.id == ExamAttempt.exam_id).join(User, User.id == ExamAttempt.user_id)
        .where(ExamAttempt.status.in_(HANDED_IN), Exam.kind.in_(mistakes_track.TRACKED_KINDS))
        .order_by(ExamAttempt.submitted_at.asc().nulls_last(), ExamAttempt.id.asc())
    ).all()
    exams: dict[int, Exam] = {}
    written: Counter = Counter()
    savepoint = db.begin_nested()
    for attempt, code in attempts:
        exam = exams.get(attempt.exam_id)
        if exam is None:
            exam = exams[attempt.exam_id] = db.scalar(
                select(Exam).where(Exam.id == attempt.exam_id).options(selectinload(Exam.questions).selectinload(ExamQuestion.choices))
            )
        picked = dict(db.execute(select(ExamAnswer.question_id, ExamAnswer.choice_id).where(ExamAnswer.attempt_id == attempt.id)).all())
        graded: list[mistakes_track.Graded] = []
        for q in exam.questions:
            correct = next((c for c in q.choices if c.is_correct), None)
            choice = next((c for c in q.choices if c.id == picked.get(q.id)), None)
            graded.append((q, choice.label.value if choice else None, bool(correct and choice and choice.id == correct.id)))
        n = mistakes_track.add_missed(db, attempt, graded, reopen=False)
        if n:
            written[code or f"user {attempt.user_id}"] += n
    if apply:
        savepoint.commit()
        db.commit()
    else:
        savepoint.rollback()
        db.rollback()
    return written


def main(argv: list[str] | None = None, out=sys.stdout) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="write the missing mistakes (default: report only)")
    args = parser.parse_args(argv)
    with SessionLocal() as db:
        written = backfill(db, apply=args.apply)
    for code, n in sorted(written.items()):
        print(f"{code}: {n}", file=out)
    total = sum(written.values())
    print(f"{total} mistakes {'added' if args.apply else 'to add (report only; --apply adds them)'} for {len(written)} students.", file=out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
