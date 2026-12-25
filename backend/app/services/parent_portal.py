"""The parent portal screen (design Parent-Portal, SPEC §12): read-only, one request per child,
strictly for a child linked to this parent."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.core.thresholds import MASTERED_MIN_PERCENT
from app.core.time import to_cairo, utcnow
from app.models.courses import Course, CourseStage, CourseTrack
from app.models.exams import AttemptStatus, Exam, ExamAttempt, ExamKind
from app.models.groups import StudentGroup
from app.models.identity import User
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.schemas.parents import (
    ParentAbsence,
    ParentAverage,
    ParentChildOverview,
    ParentExamRow,
    ParentKidOut,
    ParentNoteOut,
    ParentSessionRow,
)
from app.services import group_points
from app.services import parents as parents_svc
from app.services.access import effective_subscription_status, load_student_access
from app.services.analytics import correct_counts, my_analytics
from app.services.exam_scope import scored
from app.services.scaled import load_scale

RECENT_EXAMS = 20
RECENT_SESSIONS = 30
ABSENCE_ALERT_DAYS = 14
LESSONS_SHOWN = 3
_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)
_ATTENDED = (AttendanceStatus.present, AttendanceStatus.late)


def _exams(db: Session, child: User) -> list[ParentExamRow]:
    rows = db.execute(
        select(ExamAttempt, Exam.title, Exam.kind)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(ExamAttempt.user_id == child.id, ExamAttempt.status.in_(_FINISHED), scored())
        .order_by(ExamAttempt.submitted_at.desc().nulls_last(), ExamAttempt.id.desc())
        .limit(RECENT_EXAMS)
    ).all()
    mocks = [a.id for a, _t, kind in rows if kind == ExamKind.mock]
    scaled: dict[int, int] = {}
    if mocks:
        scale = load_scale(db, child.academy_id)
        right = correct_counts(db, mocks)
        scaled = {aid: scale.score(right.get(aid, 0)) for aid in mocks}
    return [
        ParentExamRow(
            title=title, kind=kind.value, submitted_at=a.submitted_at, score_points=a.score_points,
            total_points=a.total_points, percentage=a.percentage, scaled=scaled.get(a.id),
        )
        for a, title, kind in rows
    ]


def _attendance(db: Session, child: User, now) -> tuple[list[ParentSessionRow], int, int, int, ParentAbsence | None]:
    rows = db.execute(
        select(AttendanceRecord.status, LiveSession.title, LiveSession.starts_at, LiveSession.recording_url)
        .join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .where(AttendanceRecord.user_id == child.id, LiveSession.starts_at <= now)
        .order_by(LiveSession.starts_at.desc(), LiveSession.id.desc())
    ).all()
    local = to_cairo(now)
    month_start = local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    month = [r for r in rows if to_cairo(r[2]) >= month_start]
    absence = next(
        (r for r in rows if r[0] == AttendanceStatus.absent and r[2] >= now - timedelta(days=ABSENCE_ALERT_DAYS)), None,
    )
    return (
        [ParentSessionRow(title=t, starts_at=s, status=st.value) for st, t, s, _r in rows[:RECENT_SESSIONS]],
        sum(1 for r in month if r[0] in _ATTENDED),
        len(month),
        sum(1 for r in month if r[0] == AttendanceStatus.absent),
        ParentAbsence(title=absence[1], starts_at=absence[2], has_recording=bool(absence[3])) if absence else None,
    )


def _kid(k: User) -> ParentKidOut:
    return ParentKidOut(id=k.id, full_name=k.full_name, student_code=k.student_code or "")


def child_overview(db: Session, parent: User, child_id: int | None) -> ParentChildOverview:
    children = parents_svc.children_of(db, parent)
    if child_id is None:
        if not children:
            raise NotFoundError(code="CHILD_NOT_FOUND", message="مفيش طلبة مربوطين بالحساب ده")
        child = children[0]
    else:
        child = parents_svc.child_of(db, parent, child_id)  # 404 unless linked to this parent
    now = utcnow()
    kids = [_kid(k) for k in children]
    profile = child.student_profile

    access = load_student_access(db, child)
    group = db.get(StudentGroup, min(access.group_ids)) if access.group_ids else None
    course = db.get(Course, group.course_id) if group and group.course_id else None

    stats = my_analytics(db, child.academy_id, child, None)
    sessions, attended, month_total, month_absent, absence = _attendance(db, child, now)
    out = ParentChildOverview(
        children=kids, child=_kid(child),
        grade_level=profile.grade_level.value if profile and profile.grade_level else None,
        course_title=course.title if course else None, track=stats.track,
        stage=stats.current_stage, group_name=group.name if group else None,
        group_color_key=group.color_key if group else None,
        schedule_text=group.schedule_text if group else "",
        month_attended=attended, month_total=month_total, month_absent=month_absent, last_absence=absence,
        exams=_exams(db, child), sessions=sessions,
        notes=[ParentNoteOut(body=n.body, created_at=n.created_at) for n in parents_svc.list_notes(db, child.id, parent_only=True, limit=5)],
        subscription_status=effective_subscription_status(profile),
        subscription_expires_at=profile.subscription_expires_at if profile else None,
    )
    if stats.points is not None:
        out.rank, out.rank_of = stats.points.rank, stats.points.of
    if stats.advanced is not None:
        a = stats.advanced
        if a.avg_scaled is not None:
            out.average = ParentAverage(kind="scaled", value=a.avg_scaled, count=a.mocks_done, max=a.scaled_max)
        basics = db.scalar(
            select(func.avg(ExamAttempt.percentage)).join(Exam, Exam.id == ExamAttempt.exam_id).join(Course, Course.id == Exam.course_id)
            .where(ExamAttempt.user_id == child.id, ExamAttempt.status.in_(_FINISHED), Course.stage == CourseStage.basics, scored())
        )
        out.basics_average = round(float(basics)) if basics is not None else None
        if stats.track:
            done, total = group_points.basics_lessons(db, child.id, CourseTrack(stats.track))
            out.basics_complete = total > 0 and done >= total
    elif stats.basics is not None:
        b = stats.basics
        if b.avg_percentage is not None:
            out.average = ParentAverage(kind="percent", value=b.avg_percentage, count=b.quizzes_done)
        out.lessons_done, out.lessons_total = b.lessons_done, b.lessons_total
    lessons = stats.lessons  # best first
    out.strong = [lesson.title for lesson in lessons if lesson.percentage >= MASTERED_MIN_PERCENT][:LESSONS_SHOWN]
    out.weak = [lesson.title for lesson in reversed(lessons) if lesson.percentage < MASTERED_MIN_PERCENT][:LESSONS_SHOWN]
    return out
