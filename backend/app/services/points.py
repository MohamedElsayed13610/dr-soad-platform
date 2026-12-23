"""Automatic points (SPEC §16 D10, Phase R3).

Points come from three sources, plus the teacher's own changes:

- `live_attend`: a live session's attendance. On time / late / absent are worth the academy's
  values; the event always matches the attendance row as it is now, so the teacher changing a mark
  (present → absent) changes or removes it (`settle`).
- `lesson_first_watch`: the first full watch of a recorded lesson (services/lesson_watch.py).
- `exam_first_attempt`: the first finished attempt of a quiz or mock, `round(score % × max)`.
  A reopened exam's later attempts award nothing, and neither does an exam of a course she has
  as review (an Advanced group's Basics: practice only, QUESTIONS 12).
- `manual_adjust`: the teacher's pencil / ±10, stored as the change and who made it.

`group_points.points` stays the running total that standings, snapshots and stickers read. Every
change to it goes through `_add_to_total`, in the same transaction as its event. Events are unique
per (student, kind, thing): two requests racing to award the same thing award it once. A student
with no group earns nothing. A value of 0 switches that source off.
"""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.stickers import STICKER_NAMES, thresholds_or_default
from app.core.time import utcnow
from app.models.academy import AcademySettings
from app.models.courses import Lesson
from app.models.exams import AttemptStatus, Exam, ExamAttempt, ExamKind
from app.models.groups import GroupMembership, GroupPoints, PointEvent, PointKind
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.schemas.points import PointEventOut
from app.services.access import course_grants

REF_SESSION = "live_session"
REF_LESSON = "lesson"
REF_EXAM = "exam"
REF_MANUAL = "manual"
HISTORY_LIMIT = 20

_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)


@dataclass(frozen=True)
class PointValues:
    on_time: int = 20
    late: int = 10
    absent: int = 0
    lesson: int = 20
    quiz_max: int = 50
    mock_max: int = 100

    def for_attendance(self, status: AttendanceStatus | str | None) -> int:
        value = status.value if isinstance(status, AttendanceStatus) else status
        return {"present": self.on_time, "late": self.late, "absent": self.absent}.get(value or "", 0)

    def for_exam(self, kind: ExamKind, percentage: int) -> int:
        top = self.quiz_max if kind == ExamKind.basic else self.mock_max if kind == ExamKind.mock else 0
        # round(score % × max), halves up (Python's round() would make 36.5 → 36).
        return (max(0, min(100, percentage)) * top + 50) // 100


def values(db: Session, academy_id: int) -> PointValues:
    row = db.get(AcademySettings, academy_id)
    if row is None:
        return PointValues()
    return PointValues(
        on_time=row.points_live_on_time, late=row.points_live_late, absent=row.points_live_absent,
        lesson=row.points_lesson_watch, quiz_max=row.points_quiz_max, mock_max=row.points_mock_max,
    )


def current_group_id(db: Session, user_id: int) -> int | None:
    return db.scalar(select(GroupMembership.group_id).where(GroupMembership.user_id == user_id))


def group_total(db: Session, user_id: int, group_id: int | None = None) -> int | None:
    group_id = group_id if group_id is not None else current_group_id(db, user_id)
    if group_id is None:
        return None
    return int(db.scalar(select(GroupPoints.points).where(GroupPoints.group_id == group_id, GroupPoints.user_id == user_id)) or 0)


def _add_to_total(db: Session, group_id: int, user_id: int, delta: int, actor_id: int | None = None) -> None:
    """The one place `group_points.points` changes (atomically, in the caller's transaction)."""
    from app.services.group_points import ensure_week_snapshot

    if delta == 0:
        return
    ensure_week_snapshot(db, group_id)
    now = utcnow()
    stmt = pg_insert(GroupPoints).values(group_id=group_id, user_id=user_id, points=delta, updated_by=actor_id, updated_at=now)
    db.execute(stmt.on_conflict_do_update(
        constraint="uq_group_points_group_user",
        set_={"points": GroupPoints.points + delta, "updated_by": actor_id, "updated_at": now},
    ))


def _insert_once(db: Session, *, academy_id: int, user_id: int, group_id: int, kind: PointKind, ref_type: str, ref_id: int | None, points: int, actor_id: int | None) -> bool:
    """True if this call created the event; False if it already existed (here or in a racing request)."""
    stmt = pg_insert(PointEvent).values(
        academy_id=academy_id, user_id=user_id, group_id=group_id, kind=kind, ref_type=ref_type, ref_id=ref_id,
        points=points, created_by=actor_id,
    ).on_conflict_do_nothing(constraint="uq_point_event_once").returning(PointEvent.id)
    return db.execute(stmt).scalar() is not None


def award_once(db: Session, *, academy_id: int, user_id: int, kind: PointKind, ref_type: str, ref_id: int, points: int) -> int:
    """Award `points` for this thing unless it was awarded before. Returns what was added."""
    if points <= 0:
        return 0
    group_id = current_group_id(db, user_id)
    if group_id is None:
        return 0
    if not _insert_once(db, academy_id=academy_id, user_id=user_id, group_id=group_id, kind=kind, ref_type=ref_type, ref_id=ref_id, points=points, actor_id=None):
        return 0
    _add_to_total(db, group_id, user_id, points)
    return points


def settle(db: Session, *, academy_id: int, user_id: int, kind: PointKind, ref_type: str, ref_id: int, points: int, actor_id: int | None = None) -> int:
    """Make this thing's event worth `points` now: create it, change it, or remove it (0).
    The total changes by the difference. Returns that difference."""
    where = (PointEvent.user_id == user_id, PointEvent.kind == kind, PointEvent.ref_type == ref_type, PointEvent.ref_id == ref_id)
    existing = db.scalar(select(PointEvent).where(*where).with_for_update())
    group_id = current_group_id(db, user_id)
    if existing is None:
        if points == 0 or group_id is None:
            return 0
        if _insert_once(db, academy_id=academy_id, user_id=user_id, group_id=group_id, kind=kind, ref_type=ref_type, ref_id=ref_id, points=points, actor_id=actor_id):
            _add_to_total(db, group_id, user_id, points, actor_id)
            return points
        existing = db.scalar(select(PointEvent).where(*where).with_for_update())  # a racing request made it
        if existing is None:
            return 0
    delta = points - existing.points
    if delta == 0:
        return 0
    # Points follow the student: the change lands in her group now (or, with none, where it was).
    target = group_id if group_id is not None else existing.group_id
    if points == 0:
        db.delete(existing)
    else:
        existing.points = points
        if target is not None:
            existing.group_id = target
    db.flush()
    if target is not None:
        _add_to_total(db, target, user_id, delta, actor_id)
    return delta


def manual_change(db: Session, *, academy_id: int, group_id: int, user_id: int, delta: int, actor_id: int) -> None:
    """The teacher's pencil / ±10: an event with the change and who made it."""
    if delta == 0:
        return
    db.add(PointEvent(
        academy_id=academy_id, user_id=user_id, group_id=group_id, kind=PointKind.manual_adjust, ref_type=REF_MANUAL,
        ref_id=None, points=delta, created_by=actor_id,
    ))
    db.flush()
    _add_to_total(db, group_id, user_id, delta, actor_id)


# ------------------------------------------------------------------------ the three sources ----

def attendance_changed(db: Session, academy_id: int, session: LiveSession, user_id: int, status: AttendanceStatus | str | None, actor_id: int | None = None) -> int:
    """After an attendance row was written (join, the teacher's mark, finalize) or removed (None)."""
    return settle(
        db, academy_id=academy_id, user_id=user_id, kind=PointKind.live_attend, ref_type=REF_SESSION, ref_id=session.id,
        points=values(db, academy_id).for_attendance(status), actor_id=actor_id,
    )


def lesson_watched(db: Session, academy_id: int, user_id: int, lesson: Lesson) -> int:
    """The first full watch of a lesson (lesson_watch.completion = watched)."""
    return award_once(
        db, academy_id=academy_id, user_id=user_id, kind=PointKind.lesson_first_watch, ref_type=REF_LESSON, ref_id=lesson.id,
        points=values(db, academy_id).lesson,
    )


def exam_finished(db: Session, attempt: ExamAttempt, exam: Exam) -> int:
    """After an attempt is graded (submit or time-out). Only the student's first finished attempt
    of this exam counts, even if it scored nothing; quizzes and mocks only, and not her review
    stage's (QUESTIONS 12)."""
    if exam.kind not in (ExamKind.basic, ExamKind.mock):
        return 0
    if course_grants(db, attempt.user_id).get(exam.course_id, False):
        return 0
    earlier = db.scalar(
        select(ExamAttempt.id).where(
            ExamAttempt.exam_id == exam.id, ExamAttempt.user_id == attempt.user_id, ExamAttempt.id != attempt.id,
            ExamAttempt.status.in_(_FINISHED),
        ).limit(1)
    )
    if earlier is not None:
        return 0
    return award_once(
        db, academy_id=exam.academy_id, user_id=attempt.user_id, kind=PointKind.exam_first_attempt, ref_type=REF_EXAM,
        ref_id=exam.id, points=values(db, exam.academy_id).for_exam(exam.kind, attempt.percentage),
    )


def paid_for_lessons(db: Session, user_id: int, lesson_ids: list[int]) -> dict[int, int]:
    """What each lesson's first full watch paid her (the notebooks' «خدت الـ N ✓»), in one query."""
    if not lesson_ids:
        return {}
    return dict(db.execute(
        select(PointEvent.ref_id, PointEvent.points).where(
            PointEvent.user_id == user_id, PointEvent.kind == PointKind.lesson_first_watch,
            PointEvent.ref_type == REF_LESSON, PointEvent.ref_id.in_(lesson_ids),
        )
    ).all())


def sticker_crossed(db: Session, academy_id: int, before: int | None, after: int | None) -> str | None:
    """The sticker this change unlocked, if it crossed a threshold («فتحت ستيكر …»)."""
    if before is None or after is None or after <= before:
        return None
    row = db.get(AcademySettings, academy_id)
    unlocked = [name for name, t in zip(STICKER_NAMES, thresholds_or_default(row.sticker_thresholds if row else None)) if before < t <= after]
    return unlocked[-1] if unlocked else None


# ------------------------------------------------------------------------------- history ----

def history(db: Session, user_id: int, limit: int = HISTORY_LIMIT) -> list[PointEventOut]:
    """«نقطي جت منين»: the latest events, newest first, with Egyptian labels."""
    events = db.scalars(
        select(PointEvent).where(PointEvent.user_id == user_id).order_by(PointEvent.created_at.desc(), PointEvent.id.desc()).limit(limit)
    ).all()
    ids = {kind: {e.ref_id for e in events if e.ref_type == kind and e.ref_id is not None} for kind in (REF_SESSION, REF_LESSON, REF_EXAM)}
    sessions = dict(db.execute(select(LiveSession.id, LiveSession.title).where(LiveSession.id.in_(ids[REF_SESSION]))).all()) if ids[REF_SESSION] else {}
    marks = dict(db.execute(
        select(AttendanceRecord.live_session_id, AttendanceRecord.status)
        .where(AttendanceRecord.user_id == user_id, AttendanceRecord.live_session_id.in_(ids[REF_SESSION]))
    ).all()) if ids[REF_SESSION] else {}
    lessons = dict(db.execute(select(Lesson.id, Lesson.title).where(Lesson.id.in_(ids[REF_LESSON]))).all()) if ids[REF_LESSON] else {}
    exams = {i: (t, k) for i, t, k in db.execute(select(Exam.id, Exam.title, Exam.kind).where(Exam.id.in_(ids[REF_EXAM]))).all()} if ids[REF_EXAM] else {}

    out = []
    for e in events:
        title = None
        if e.kind == PointKind.live_attend:
            status = marks.get(e.ref_id)
            label = "حضرت متأخر" if status == AttendanceStatus.late else "غياب" if status == AttendanceStatus.absent else "حضرت الحصة"
            title = sessions.get(e.ref_id)
        elif e.kind == PointKind.lesson_first_watch:
            label, title = "شفت الدرس", lessons.get(e.ref_id)
        elif e.kind == PointKind.exam_first_attempt:
            exam_title, exam_kind = exams.get(e.ref_id, (None, None))
            label, title = ("حليت الموك" if exam_kind == ExamKind.mock else "حليت الكويز"), exam_title
        else:
            label = "زيادة من د. سعاد" if e.points > 0 else "خصم من د. سعاد"
        out.append(PointEventOut(id=e.id, kind=e.kind.value, label=label, title=title, points=e.points, created_at=e.created_at))
    return out
