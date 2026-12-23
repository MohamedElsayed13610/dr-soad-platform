"""Admin student profile (design Admin-Student, SPEC §13): the screen's data in one request —
the student, their group and rank, attendance history, results per stage (mocks as scaled scores,
SPEC §6.2). Teacher notes (P6) join in their phase."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.courses import Course
from app.models.exams import AttemptStatus, Exam, ExamAttempt, ExamKind
from app.models.identity import User
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.schemas.students import (
    OverviewAttendanceOut,
    OverviewExamOut,
    OverviewGroupOut,
    OverviewPointsOut,
    OverviewSessionOut,
    OverviewStageAttendanceOut,
    OverviewStageScoreOut,
    StudentOverviewOut,
)
from app.services import students as students_svc
from app.services.group_points import _member_points, _ranked
from app.services.live_sessions import _rate
from app.services.analytics import correct_counts
from app.services.exam_scope import scored
from app.services.scaled import load_scale

RECENT_SESSIONS = 34
RECENT_EXAMS = 20
_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)


def _attendance(db: Session, student_id: int) -> OverviewAttendanceOut:
    rows = db.execute(
        select(AttendanceRecord.status, AttendanceRecord.joined_at, LiveSession.id, LiveSession.title, LiveSession.starts_at, Course.stage)
        .join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .outerjoin(Course, Course.id == LiveSession.course_id)
        .where(AttendanceRecord.user_id == student_id)
        .order_by(LiveSession.starts_at.desc(), LiveSession.id.desc())
    ).all()
    counts = {s: 0 for s in AttendanceStatus}
    late_minutes: list[float] = []
    stage_counts: dict[str, list[int]] = {}
    for status, joined_at, _sid, _title, starts_at, stage in rows:
        counts[status] += 1
        if status == AttendanceStatus.late and joined_at is not None:
            late_minutes.append(max(0.0, (joined_at - starts_at).total_seconds() / 60))
        if stage is not None:
            seen = stage_counts.setdefault(stage.value, [0, 0])
            seen[0] += 1
            seen[1] += status in (AttendanceStatus.present, AttendanceStatus.late)
    present, late = counts[AttendanceStatus.present], counts[AttendanceStatus.late]
    total = len(rows)
    return OverviewAttendanceOut(
        total=total, present=present, late=late,
        absent=counts[AttendanceStatus.absent], excused=counts[AttendanceStatus.excused],
        rate=_rate(present, late, total),
        avg_late_minutes=round(sum(late_minutes) / len(late_minutes)) if late_minutes else None,
        by_stage=[
            OverviewStageAttendanceOut(stage=stage, total=n, rate=round(attended / n * 100))  # type: ignore[arg-type]
            for stage, (n, attended) in sorted(stage_counts.items())
        ],
        recent=[
            OverviewSessionOut(session_id=sid, title=title, starts_at=starts_at, status=status.value, stage=stage.value if stage else None)
            for status, _j, sid, title, starts_at, stage in reversed(rows[:RECENT_SESSIONS])
        ],
    )


def student_overview(db: Session, student: User) -> StudentOverviewOut:
    detail = students_svc.student_detail(db, student)

    group_out = points_out = None
    membership = student.group_memberships[0] if student.group_memberships else None
    if membership is not None:
        group = membership.group
        course = db.get(Course, group.course_id) if group.course_id else None
        group_out = OverviewGroupOut(
            id=group.id, name=group.name, schedule_text=group.schedule_text,
            course_id=course.id if course else None, course_title=course.title if course else None,
            stage=course.stage.value if course and course.stage else None, track=course.track.value if course and course.track else None,
            color_key=group.color_key,
        )
        ranked = _ranked(_member_points(db, group.id))
        me = next((r for r in ranked if r[1] == student.id), None)
        if me is not None:
            points_out = OverviewPointsOut(points=me[4], rank=me[0], of=len(ranked))

    stage_rows = db.execute(
        select(Course.stage, func.avg(ExamAttempt.percentage), func.count(ExamAttempt.id))
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .join(Course, Course.id == Exam.course_id)
        .where(ExamAttempt.user_id == student.id, ExamAttempt.status.in_(_FINISHED), Course.stage.isnot(None), scored())
        .group_by(Course.stage)
    ).all()
    stages = [
        OverviewStageScoreOut(stage=stage.value, average=round(float(avg)) if avg is not None else None, count=count)
        for stage, avg, count in sorted(stage_rows, key=lambda r: r[0].value != "basics")
    ]

    # Mocks as scaled scores: every finished mock attempt, right answers against the current key.
    mock_ids = db.scalars(
        select(ExamAttempt.id).join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(ExamAttempt.user_id == student.id, ExamAttempt.status.in_(_FINISHED), Exam.kind == ExamKind.mock)
    ).all()
    scaled: dict[int, int] = {}
    if mock_ids:
        scale = load_scale(db, student.academy_id)
        right = correct_counts(db, list(mock_ids))
        scaled = {aid: scale.score(right.get(aid, 0)) for aid in mock_ids}
    if scaled:
        advanced = next((s for s in stages if s.stage == "advanced"), None)
        if advanced is None:
            advanced = OverviewStageScoreOut(stage="advanced", average=None, count=0)
            stages.append(advanced)
        advanced.average_scaled = round(sum(scaled.values()) / len(scaled))
        advanced.mocks = len(scaled)

    exam_rows = db.execute(
        select(ExamAttempt, Exam.title, Course.title, Course.stage)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .join(Course, Course.id == Exam.course_id)
        .where(ExamAttempt.user_id == student.id, ExamAttempt.status.in_(_FINISHED), scored())
        .order_by(ExamAttempt.submitted_at.desc().nulls_last(), ExamAttempt.id.desc())
        .limit(RECENT_EXAMS)
    ).all()
    exams = [
        OverviewExamOut(
            attempt_id=a.id, exam_title=exam_title, course_title=course_title, stage=stage.value if stage else None,
            score_points=a.score_points, total_points=a.total_points, percentage=a.percentage, passed=a.passed,
            submitted_at=a.submitted_at, scaled=scaled.get(a.id),
        )
        for a, exam_title, course_title, stage in exam_rows
    ]

    from app.services import parents as parents_svc

    return StudentOverviewOut(
        student=detail, group=group_out, points=points_out, attendance=_attendance(db, student.id), stages=stages, exams=exams,
        parent_portal=parents_svc.portal_status(db, student), notes=parents_svc.list_notes(db, student.id, limit=20),
    )
