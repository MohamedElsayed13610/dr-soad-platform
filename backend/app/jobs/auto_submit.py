"""Auto-submits expired exam attempts (ARCHITECTURE.md §8): for every `in_progress` or `locked`
attempt past `expires_at + grace`, grades from whatever answers were saved, marks it `expired`
(`submit_source=auto`) -- the student never has to come back for this to resolve.

A locked attempt (too many violations) used to be left alone for the admin to unlock (Q5); the
owner's foundation rule 1.3.8 (2026-12-25) says that once its time ends it is submitted with the
saved answers, keeping its lock_reason. It earns no exam points (DECISIONS F-3). Before its time
ends the admin can still unlock it.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.time import utcnow
from app.models.academy import AcademySettings
from app.models.exams import AttemptEventType, AttemptStatus, ExamAttempt, ExamAttemptEvent, SubmitSource
from app.services import points as points_svc
from app.services.student_exams import grade_attempt

BATCH_SIZE = 100


def run() -> str:
    from app.db.session import SessionLocal

    with SessionLocal() as db:
        return _run(db)


def _run(db: Session) -> str:
    now = utcnow()
    # One settings row per academy, cached for the batch (grace seconds rarely differs across a
    # single run, and this is a single-academy deployment for now -- ARCHITECTURE.md §2).
    grace_by_academy: dict[int, int] = {}

    candidates = db.scalars(
        select(ExamAttempt)
        .where(ExamAttempt.status.in_((AttemptStatus.in_progress, AttemptStatus.locked)))
        .options(selectinload(ExamAttempt.exam))
        .order_by(ExamAttempt.expires_at)
        .limit(BATCH_SIZE)
        .with_for_update(skip_locked=True)
    ).all()

    processed = 0
    for attempt in candidates:
        exam = attempt.exam
        if exam.academy_id not in grace_by_academy:
            settings_row = db.get(AcademySettings, exam.academy_id)
            grace_by_academy[exam.academy_id] = settings_row.exam_submit_grace_seconds if settings_row else 30
        grace_seconds = grace_by_academy[exam.academy_id]
        if now <= attempt.expires_at + timedelta(seconds=grace_seconds):
            continue

        was_locked = attempt.status == AttemptStatus.locked
        grade_attempt(db, attempt)
        attempt.status = AttemptStatus.expired
        attempt.submitted_at = now
        attempt.submit_source = SubmitSource.auto
        db.flush()
        if not was_locked:
            points_svc.exam_finished(db, attempt, exam)  # R3: a timed-out first attempt counts too
        db.add(ExamAttemptEvent(attempt_id=attempt.id, event_type=AttemptEventType.expired))
        db.commit()
        processed += 1

    return f"expired={processed} scanned={len(candidates)}"
