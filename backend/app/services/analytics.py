"""«تحليلاتي» (SPEC §13): one stage at a time, built from what the student did on the platform.

- Stage courses: the courses she can open (grants) of her track and the asked stage. Her current stage is
  her group's course stage (SPEC §3); the finished stage stays readable.
- Each exam counts once, with its best graded attempt (the same "best" the exam cards show).
  Basics: the stage's quizzes (scored exams). Advanced: its mocks, as scaled scores (settings).
- Lesson map: questions tagged with a lesson in those attempts, right / all (skipped counts as not right),
  graded against the current key like the report.
- Activity: answered questions per Saturday-week, last 8 weeks, from every graded attempt of the stage
  (review quizzes from «أخطائي» included for basics).
"""

from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

from sqlalchemy import and_, case, distinct, func, select
from sqlalchemy.orm import Session

from app.core.time import to_cairo, utcnow
from app.models.courses import Course, CourseStage, Lesson, LessonWatch, Section
from app.models.exams import AttemptStatus, Exam, ExamAnswer, ExamAttempt, ExamChoice, ExamKind, ExamQuestion
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import User
from app.models.live import AttendanceRecord, LiveSession
from app.schemas.analytics import (
    AdvancedStats, AnalyticsAttendance, AnalyticsLesson, AnalyticsMock, AnalyticsOut, AnalyticsPoint,
    AnalyticsPoints, AnalyticsSection, AnalyticsWeek, BasicsStats,
)
from app.services import group_points
from app.services.access import load_student_access
from app.services.live_sessions import _rate
from app.services.lesson_scope import has_video
from app.services.scaled import load_scale
from app.services.student_exams import eligible_exams

GRADED = (AttemptStatus.submitted, AttemptStatus.expired)
WEEKS = 8
TREND_CAP = 12
MOCKS_CAP = 12
_ORDER = {CourseStage.basics: 0, CourseStage.advanced: 1}


def _attendance(db: Session, user_id: int, course_ids: set[int]) -> AnalyticsAttendance:
    if not course_ids:
        return AnalyticsAttendance(rate=None, total=0, absent=0, late=0)
    rows = db.execute(
        select(AttendanceRecord.status, func.count()).join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .where(AttendanceRecord.user_id == user_id, LiveSession.course_id.in_(course_ids)).group_by(AttendanceRecord.status)
    ).all()
    counts = {status.value: n for status, n in rows}
    total = sum(counts.values())
    present, late, absent = counts.get("present", 0), counts.get("late", 0), counts.get("absent", 0)
    return AnalyticsAttendance(rate=_rate(present, late, total) if total else None, total=total, absent=absent, late=late)


def correct_counts(db: Session, attempt_ids: list[int]) -> dict[int, int]:
    """Right answers per attempt against the current key (same rule as the report)."""
    if not attempt_ids:
        return {}
    rows = db.execute(
        select(ExamAnswer.attempt_id, func.count())
        .join(ExamChoice, and_(ExamChoice.id == ExamAnswer.choice_id, ExamChoice.is_correct.is_(True)))
        .where(ExamAnswer.attempt_id.in_(attempt_ids)).group_by(ExamAnswer.attempt_id)
    ).all()
    return dict(rows)


def _lessons(db: Session, attempt_ids: list[int]) -> list[AnalyticsLesson]:
    if not attempt_ids:
        return []
    right = case((ExamChoice.id.is_not(None), 1), else_=0)
    rows = db.execute(
        select(ExamQuestion.lesson_id, Lesson.title, func.count(ExamQuestion.id), func.sum(right))
        .select_from(ExamAttempt)
        .join(ExamQuestion, ExamQuestion.exam_id == ExamAttempt.exam_id)
        .join(Lesson, Lesson.id == ExamQuestion.lesson_id)
        .outerjoin(ExamAnswer, and_(ExamAnswer.attempt_id == ExamAttempt.id, ExamAnswer.question_id == ExamQuestion.id))
        .outerjoin(ExamChoice, and_(ExamChoice.id == ExamAnswer.choice_id, ExamChoice.is_correct.is_(True)))
        .where(ExamAttempt.id.in_(attempt_ids))
        .group_by(ExamQuestion.lesson_id, Lesson.title)
    ).all()
    out = [
        AnalyticsLesson(lesson_id=lid, title=title, correct=int(ok or 0), total=n, percentage=round(int(ok or 0) / n * 100) if n else 0)
        for lid, title, n, ok in rows
    ]
    return sorted(out, key=lambda lesson: (-lesson.percentage, lesson.title))


def _weeks(db: Session, user_id: int, exam_filter) -> list[AnalyticsWeek]:
    this_week = group_points.week_start()
    first = this_week - timedelta(weeks=WEEKS - 1)
    since = utcnow() - timedelta(weeks=WEEKS, days=1)
    rows = db.execute(
        select(ExamAttempt.submitted_at, func.count(ExamAnswer.id))
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .join(ExamAnswer, and_(ExamAnswer.attempt_id == ExamAttempt.id, ExamAnswer.choice_id.is_not(None)))
        .where(ExamAttempt.user_id == user_id, ExamAttempt.status.in_(GRADED), ExamAttempt.submitted_at >= since, exam_filter)
        .group_by(ExamAttempt.id, ExamAttempt.submitted_at)
    ).all()
    buckets: dict = defaultdict(int)
    for submitted_at, answered in rows:
        start = group_points.week_start(to_cairo(submitted_at).date())
        if start >= first:
            buckets[start] += answered
    return [AnalyticsWeek(week_start=first + timedelta(weeks=i), answered=buckets.get(first + timedelta(weeks=i), 0)) for i in range(WEEKS)]


def _best(attempts: list[ExamAttempt], key) -> dict[int, ExamAttempt]:
    best: dict[int, ExamAttempt] = {}
    for a in attempts:
        current = best.get(a.exam_id)
        if current is None or (key(a), a.submitted_at) > (key(current), current.submitted_at):
            best[a.exam_id] = a
    return best


def _group_averages(db: Session, group_id: int, exam_ids: set[int], scale) -> dict[int, int]:
    """Per exam, the average of each member's best graded attempt (basics: %, advanced: scaled score).
    One query for the attempts (+ one for the right answers on mocks), whatever the group's size."""
    if not exam_ids:
        return {}
    members = select(GroupMembership.user_id).where(GroupMembership.group_id == group_id)
    attempts = db.scalars(
        select(ExamAttempt).where(ExamAttempt.user_id.in_(members), ExamAttempt.exam_id.in_(exam_ids), ExamAttempt.status.in_(GRADED))
    ).all()
    correct = correct_counts(db, [a.id for a in attempts]) if scale else {}

    def value(a: ExamAttempt) -> int:
        return scale.score(correct.get(a.id, 0)) if scale else a.percentage

    best: dict[tuple[int, int], int] = {}
    for a in attempts:
        key = (a.user_id, a.exam_id)
        best[key] = max(best.get(key, value(a)), value(a))
    per_exam: dict[int, list[int]] = defaultdict(list)
    for (_, exam_id), v in best.items():
        per_exam[exam_id].append(v)
    return {exam_id: round(sum(vs) / len(vs)) for exam_id, vs in per_exam.items()}


def _sections(db: Session, user_id: int, course_ids: set[int]) -> list[AnalyticsSection]:
    if not course_ids:
        return []
    done = func.count(distinct(case((and_(LessonWatch.first_completed_at.is_not(None), has_video()), LessonWatch.lesson_id))))
    rows = db.execute(
        select(Section.id, Section.title, func.count(distinct(Lesson.id)), done)
        .join(Lesson, Lesson.section_id == Section.id)
        .join(Course, Course.id == Section.course_id)
        .outerjoin(LessonWatch, and_(LessonWatch.lesson_id == Lesson.id, LessonWatch.user_id == user_id))
        .where(Section.course_id.in_(course_ids))
        .group_by(Section.id, Section.title, Course.id, Section.position)
        .order_by(Course.id, Section.position, Section.id)
    ).all()
    return [AnalyticsSection(id=sid, title=title, total=total, done=d) for sid, title, total, d in rows]


def my_analytics(db: Session, academy_id: int, user: User, stage: str | None) -> AnalyticsOut:
    access = load_student_access(db, user)
    group = db.get(StudentGroup, min(access.group_ids)) if access.group_ids else None
    courses = (
        db.scalars(select(Course).where(Course.academy_id == academy_id, Course.id.in_(access.course_ids))).all()
        if access.course_ids and access.subscription_ok else []
    )
    current = next((c for c in courses if group and c.id == group.course_id), None)
    track = current.track if current else (courses[0].track if courses else None)
    courses = [c for c in courses if c.track == track]
    stages = sorted({c.stage for c in courses}, key=_ORDER.get)
    current_stage = current.stage if current else (stages[-1] if stages else None)
    chosen = CourseStage(stage) if stage else (current_stage or CourseStage.basics)
    course_ids = {c.id for c in courses if c.stage == chosen}
    advanced = chosen == CourseStage.advanced

    exams = [
        e for e in (eligible_exams(db, academy_id, user, access) if course_ids else [])
        if e.course_id in course_ids and ((e.kind == ExamKind.mock) if advanced else (e.kind != ExamKind.mock))
    ]
    by_id = {e.id: e for e in exams}
    attempts = (
        db.scalars(select(ExamAttempt).where(ExamAttempt.user_id == user.id, ExamAttempt.exam_id.in_(by_id), ExamAttempt.status.in_(GRADED))).all()
        if by_id else []
    )
    scale = load_scale(db, academy_id) if advanced else None
    correct = correct_counts(db, [a.id for a in attempts]) if advanced else {}

    def value(a: ExamAttempt) -> int:
        return scale.score(correct.get(a.id, 0)) if scale else a.percentage

    best = _best(attempts, value)
    chosen_attempts = sorted(best.values(), key=lambda a: a.submitted_at)
    chosen_attempts = chosen_attempts[-TREND_CAP:]
    averages = _group_averages(db, group.id, {a.exam_id for a in chosen_attempts}, scale) if group is not None else {}
    trend = [
        AnalyticsPoint(
            exam_id=a.exam_id, attempt_id=a.id, title=by_id[a.exam_id].title, value=value(a), submitted_at=a.submitted_at,
            group_avg=averages.get(a.exam_id),
        )
        for a in chosen_attempts
    ]

    points = None
    if group is not None:
        standings = group_points.group_standings(db, group, with_scores=False)
        me = next((s for s in standings if s.student_id == user.id), None)
        if me is not None:
            points = AnalyticsPoints(group_name=group.name, points=me.points, rank=me.rank, of=len(standings))

    if advanced:
        exam_filter = and_(Exam.course_id.in_(course_ids or {0}), Exam.kind == ExamKind.mock)
    else:
        exam_filter = and_(Exam.course_id.in_(course_ids or {0}), Exam.kind != ExamKind.mock)

    out = AnalyticsOut(
        stage=chosen.value, current_stage=current_stage.value if current_stage else None, track=track.value if track else None,
        stages=[s.value for s in stages], attendance=_attendance(db, user.id, course_ids), points=points, trend=trend,
        lessons=_lessons(db, [a.id for a in chosen_attempts]), weeks=_weeks(db, user.id, exam_filter),
    )
    if advanced:
        now = utcnow()
        scores = [value(a) for a in chosen_attempts]
        top = max(chosen_attempts, key=value, default=None)
        upcoming = [e.starts_at for e in exams if e.id not in best and e.starts_at and e.starts_at > now]
        done = sorted((by_id[a.exam_id] for a in chosen_attempts), key=lambda e: best[e.id].submitted_at)
        waiting = sorted((e for e in exams if e.id not in best), key=lambda e: (e.starts_at is None, e.starts_at or now, e.id))
        out.advanced = AdvancedStats(
            mocks_total=len(exams), mocks_done=len(best),
            avg_scaled=round(sum(scores) / len(scores)) if scores else None,
            best_scaled=value(top) if top else None, best_title=by_id[top.exam_id].title if top else None,
            next_mock_at=min(upcoming) if upcoming else None, scaled_max=scale.max,
            mocks=[
                AnalyticsMock(
                    exam_id=e.id, title=e.title, attempt_id=best[e.id].id if e.id in best else None,
                    scaled=value(best[e.id]) if e.id in best else None, starts_at=e.starts_at,
                )
                for e in done + waiting
            ][:MOCKS_CAP],
        )
    else:
        sections = _sections(db, user.id, course_ids)
        n = len(chosen_attempts)
        out.basics = BasicsStats(
            quizzes_total=len(exams), quizzes_done=n,
            avg_points=round(sum(a.score_points for a in chosen_attempts) / n, 1) if n else None,
            avg_total=round(sum(a.total_points for a in chosen_attempts) / n, 1) if n else None,
            avg_percentage=round(sum(a.percentage for a in chosen_attempts) / n) if n else None,
            lessons_total=sum(s.total for s in sections), lessons_done=sum(s.done for s in sections), sections=sections,
        )
    return out
