"""Admin student profile (design Admin-Student, SPEC §13): the screen's data in one request —
the student, their group and rank, attendance history, results per stage (mocks as scaled scores,
SPEC §6.2). Teacher notes (P6) join in their phase."""

from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

from sqlalchemy import and_, case, distinct, func, select
from sqlalchemy.orm import Session

from app.core.stickers import STICKER_NAMES, thresholds_or_default
from app.core.time import to_cairo, utcnow
from app.models.academy import AcademySettings
from app.models.courses import Course, Lesson, Section
from app.models.exams import AttemptStatus, Exam, ExamAnswer, ExamAttempt, ExamChoice, ExamKind, ExamQuestion
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import User
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.models.mistakes import StudentMistake
from app.schemas.analytics import AnalyticsPoint
from app.schemas.dashboard import NextStickerOut, StickerOut
from app.schemas.students import (
    OverviewAttendanceOut,
    OverviewDayOut,
    OverviewExamOut,
    OverviewFileOut,
    OverviewGroupOut,
    OverviewLessonLevel,
    OverviewPointsOut,
    OverviewSessionOut,
    OverviewStageAttendanceOut,
    OverviewStageScoreOut,
    StudentOverviewOut,
)
from app.services import students as students_svc
from app.services.group_points import _member_points, _ranked
from app.services.live_sessions import _rate
from app.services import group_points, group_stats
from app.services.analytics import correct_counts
from app.services.exam_scope import scored
from app.services.scaled import load_scale

RECENT_SESSIONS = 34
RECENT_EXAMS = 20
TREND_CAP = 12
ACTIVITY_WEEKS = 8
_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)


def _current_scored(user_ids):
    """Graded, scored attempts that still count: a re-opened exam counts its newest try only.
    Needs Exam joined (scored() looks at the exam's kind)."""
    return and_(
        ExamAttempt.user_id.in_(user_ids), ExamAttempt.status.in_(_FINISHED), ExamAttempt.superseded_by_id.is_(None), scored(),
    )


def _answer_counts(db: Session, attempt_ids: list[int]) -> dict[int, tuple[int, int, int]]:
    """Per attempt: (questions, answered, right) against the current key, like the report."""
    if not attempt_ids:
        return {}
    answered = case((ExamAnswer.choice_id.is_not(None), 1), else_=0)
    right = case((ExamChoice.id.is_not(None), 1), else_=0)
    rows = db.execute(
        select(ExamAttempt.id, func.count(ExamQuestion.id), func.sum(answered), func.sum(right))
        .select_from(ExamAttempt)
        .join(ExamQuestion, ExamQuestion.exam_id == ExamAttempt.exam_id)
        .outerjoin(ExamAnswer, and_(ExamAnswer.attempt_id == ExamAttempt.id, ExamAnswer.question_id == ExamQuestion.id))
        .outerjoin(ExamChoice, and_(ExamChoice.id == ExamAnswer.choice_id, ExamChoice.is_correct.is_(True)))
        .where(ExamAttempt.id.in_(attempt_ids))
        .group_by(ExamAttempt.id)
    ).all()
    return {aid: (int(n or 0), int(done or 0), int(ok or 0)) for aid, n, done, ok in rows}


def _group_exam_averages(db: Session, group_id: int | None, exam_ids: set[int]) -> dict[int, int]:
    """The group's average on each exam: every member's try that counts. Only for exams at least two
    members handed in (foundation rule 1.3.11: no comparison with a group of one)."""
    if group_id is None or not exam_ids:
        return {}
    members = select(GroupMembership.user_id).where(GroupMembership.group_id == group_id)
    rows = db.execute(
        select(ExamAttempt.exam_id, func.avg(ExamAttempt.percentage))
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(_current_scored(members), ExamAttempt.exam_id.in_(exam_ids))
        .group_by(ExamAttempt.exam_id).having(func.count(distinct(ExamAttempt.user_id)) >= 2)
    ).all()
    return {exam_id: round(float(avg)) for exam_id, avg in rows}


def _lesson_levels(db: Session, attempt_ids: list[int]) -> list[OverviewLessonLevel]:
    """Right / all per lesson and difficulty, over the attempts' questions (skipped counts as not right)."""
    if not attempt_ids:
        return []
    right = case((ExamChoice.id.is_not(None), 1), else_=0)
    rows = db.execute(
        select(Lesson.id, Lesson.title, ExamQuestion.difficulty, func.count(ExamQuestion.id), func.sum(right))
        .select_from(ExamAttempt)
        .join(ExamQuestion, ExamQuestion.exam_id == ExamAttempt.exam_id)
        .join(Lesson, Lesson.id == ExamQuestion.lesson_id)
        .join(Section, Section.id == Lesson.section_id)
        .outerjoin(ExamAnswer, and_(ExamAnswer.attempt_id == ExamAttempt.id, ExamAnswer.question_id == ExamQuestion.id))
        .outerjoin(ExamChoice, and_(ExamChoice.id == ExamAnswer.choice_id, ExamChoice.is_correct.is_(True)))
        .where(ExamAttempt.id.in_(attempt_ids))
        .group_by(Lesson.id, Lesson.title, ExamQuestion.difficulty, Section.position, Lesson.position)
        .order_by(Section.position, Lesson.position, Lesson.id)
    ).all()
    levels: dict[int, OverviewLessonLevel] = {}
    sums: dict[int, list[int]] = {}
    for lesson_id, title, difficulty, n, ok in rows:
        level = levels.setdefault(lesson_id, OverviewLessonLevel(lesson_id=lesson_id, title=title, percentage=0))
        setattr(level, difficulty.value, round(int(ok or 0) / n * 100) if n else None)
        total = sums.setdefault(lesson_id, [0, 0])
        total[0] += n
        total[1] += int(ok or 0)
    for lesson_id, (n, ok) in sums.items():
        levels[lesson_id].percentage = round(ok / n * 100) if n else 0
    return list(levels.values())


def _stickers(db: Session, academy_id: int, points: int) -> tuple[list[StickerOut], NextStickerOut | None]:
    row = db.get(AcademySettings, academy_id)
    thresholds = thresholds_or_default(row.sticker_thresholds if row else None)
    stickers = [StickerOut(name=n, threshold=t, unlocked=points >= t) for n, t in zip(STICKER_NAMES, thresholds)]
    for i, sticker in enumerate(stickers):
        if not sticker.unlocked:
            floor = thresholds[i - 1] if i else 0
            span = sticker.threshold - floor
            return stickers, NextStickerOut(
                name=sticker.name, points_needed=sticker.threshold - points,
                progress_percent=max(0, min(100, round((points - floor) / span * 100))) if span else 0,
            )
    return stickers, None


def _file(db: Session, student: User, group_id: int | None, points: int | None) -> OverviewFileOut:
    """The design's analytics blocks in a fixed number of queries, whatever the history's length."""
    attempts = db.execute(
        select(ExamAttempt, Exam.title)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(_current_scored([student.id]), ExamAttempt.submitted_at.is_not(None))
        .order_by(ExamAttempt.submitted_at, ExamAttempt.id)
    ).all()
    ids = [a.id for a, _ in attempts]
    out = OverviewFileOut(exams_count=len(ids))
    if points is not None:
        out.stickers, out.next_sticker = _stickers(db, student.academy_id, points)
    mistakes = db.execute(
        select(func.count(StudentMistake.id), func.count(StudentMistake.resolved_at)).where(StudentMistake.user_id == student.id)
    ).one()
    out.mistakes_total, out.mistakes_closed = int(mistakes[0]), int(mistakes[1])
    out.days = _days(db, student.id)
    group = db.get(StudentGroup, group_id) if group_id is not None else None
    if group is not None:
        per_member = group_stats.member_averages(db, [group])[group.id]
        if len(per_member) >= 2:  # with one student who handed in, there's nobody to compare with
            out.group_average = group_stats.group_average(per_member)
        if student.id in per_member:
            out.stage_average = round(per_member[student.id])
    if not ids:
        return out

    values = [a.percentage for a, _ in attempts]
    out.average = round(sum(values) / len(values))
    best, best_title = max(attempts, key=lambda row: (row[0].percentage, row[0].submitted_at))
    out.best_percentage, out.best_title = best.percentage, best_title
    out.last_percentage = values[-1]
    out.last_change = values[-1] - values[-2] if len(values) > 1 else None

    shown = attempts[-TREND_CAP:]
    exam_avg = _group_exam_averages(db, group_id, {a.exam_id for a, _ in shown})
    out.trend = [
        AnalyticsPoint(exam_id=a.exam_id, attempt_id=a.id, title=title, value=a.percentage, submitted_at=a.submitted_at, group_avg=exam_avg.get(a.exam_id))
        for a, title in shown
    ]

    counts = _answer_counts(db, ids)
    total = sum(c[0] for c in counts.values())
    done = sum(c[1] for c in counts.values())
    ok = sum(c[2] for c in counts.values())
    out.correct, out.wrong, out.skipped = ok, done - ok, total - done
    seconds = sum(max(0.0, (a.submitted_at - a.started_at).total_seconds()) for a, _ in attempts if a.started_at)
    out.seconds_per_question = round(seconds / done) if done else None
    out.lessons = _lesson_levels(db, ids)
    return out


def _days(db: Session, student_id: int) -> list[OverviewDayOut]:
    """Answered questions per Cairo day, 8 Saturday-weeks ending this one (practice and reviews included)."""
    first = group_points.week_start() - timedelta(weeks=ACTIVITY_WEEKS - 1)
    rows = db.execute(
        select(ExamAttempt.submitted_at, func.count(ExamAnswer.id))
        .join(ExamAnswer, and_(ExamAnswer.attempt_id == ExamAttempt.id, ExamAnswer.choice_id.is_not(None)))
        .where(
            ExamAttempt.user_id == student_id, ExamAttempt.status.in_(_FINISHED),
            ExamAttempt.submitted_at >= utcnow() - timedelta(weeks=ACTIVITY_WEEKS, days=1),
        )
        .group_by(ExamAttempt.id, ExamAttempt.submitted_at)
    ).all()
    per_day: dict = defaultdict(int)
    for submitted_at, n in rows:
        per_day[to_cairo(submitted_at).date()] += n
    return [OverviewDayOut(day=first + timedelta(days=i), answered=per_day.get(first + timedelta(days=i), 0)) for i in range(ACTIVITY_WEEKS * 7)]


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
        select(ExamAttempt, Exam.title, Course.title, Course.stage, Exam.duration_minutes)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .join(Course, Course.id == Exam.course_id)
        .where(ExamAttempt.user_id == student.id, ExamAttempt.status.in_(_FINISHED), scored())
        .order_by(ExamAttempt.submitted_at.desc().nulls_last(), ExamAttempt.id.desc())
        .limit(RECENT_EXAMS)
    ).all()
    row_counts = _answer_counts(db, [a.id for a, *_ in exam_rows])
    row_avg = _group_exam_averages(db, group_out.id if group_out else None, {a.exam_id for a, *_ in exam_rows})
    exams = []
    for a, exam_title, course_title, stage, duration in exam_rows:
        n, done, ok = row_counts.get(a.id, (0, 0, 0))
        exams.append(OverviewExamOut(
            attempt_id=a.id, exam_title=exam_title, course_title=course_title, stage=stage.value if stage else None,
            score_points=a.score_points, total_points=a.total_points, percentage=a.percentage, passed=a.passed,
            submitted_at=a.submitted_at, scaled=scaled.get(a.id),
            correct=ok, wrong=done - ok, skipped=n - done, duration_minutes=duration, group_avg=row_avg.get(a.exam_id),
            minutes=max(0, round((a.submitted_at - a.started_at).total_seconds() / 60)) if a.submitted_at and a.started_at else None,
        ))

    from app.services import parents as parents_svc

    return StudentOverviewOut(
        student=detail, group=group_out, points=points_out, attendance=_attendance(db, student.id), stages=stages, exams=exams,
        parent_portal=parents_svc.portal_status(db, student), notes=parents_svc.list_notes(db, student.id, limit=20),
        file=_file(db, student, group_out.id if group_out else None, points_out.points if points_out else None),
    )
