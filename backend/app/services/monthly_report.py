"""تقرير ولي الأمر (SPEC §12/§13, designs Admin-Reports and Parent-Portal): a student's month --
attendance, the month's average, rank, strong / weak lessons, exams, the notes shared with the parent
and a short summary. Built for a whole group in a fixed number of queries."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from app.core.thresholds import MASTERED_MIN_PERCENT
from app.core.time import to_cairo
from app.models.audit import AuditLog
from app.models.courses import Course, CourseStage, Lesson
from app.models.exams import AttemptStatus, Exam, ExamAnswer, ExamAttempt, ExamChoice, ExamKind, ExamQuestion
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import StudentProfile, User, UserRole
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.models.parents import StudentNote
from app.schemas.group_reports import MonthlyExamRow, MonthlyNote, MonthlyReportOut, ParentReportRow, ParentReportsOut
from app.services.analytics import correct_counts
from app.services.exam_scope import scored
from app.services.group_points import _member_points, _ranked
from app.services.group_reports import _group_out, get_group, month_range
from app.services.scaled import load_scale

_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)
_ATTENDED = (AttendanceStatus.present, AttendanceStatus.late)
OPEN_ACTION = "parent.report.open"
SHOWN_LESSONS = 3

_DAY_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]


def _day(dt: datetime) -> str:
    local = to_cairo(dt)
    return f"{local.day} {_DAY_MONTHS[local.month - 1]}"


def summary_text(strong: list[str], weak: list[str], absences: list[datetime], sessions: int) -> str:
    """Short and written without he/she (the platform doesn't store it)."""
    parts = []
    # " و " with a space: lesson names are mostly Latin ("Lesson 4 و Lesson 3"), and "وLesson" reads badly in RTL.
    if strong:
        parts.append(f"مستوى كويس جداً في {' و '.join(strong[:2])}.")
    if weak:
        parts.append(f"محتاج مراجعة في {' و '.join(weak[:2])}.")
    if absences:
        days = "، ".join(_day(d) for d in absences[:4])
        parts.append(f"غياب حصة {days}." if len(absences) == 1 else f"غياب {len(absences)} حصص: {days}.")
    elif sessions:
        parts.append("حضور كل الحصص الشهر ده.")
    return " ".join(parts) or "لسه مفيش بيانات كفاية الشهر ده."


def build_reports(db: Session, academy_id: int, students: list[User], group: StudentGroup | None, month: str) -> list[MonthlyReportOut]:
    month, start, end = month_range(month)
    ids = [s.id for s in students]
    if not ids:
        return []
    course = db.get(Course, group.course_id) if group and group.course_id else None
    advanced = bool(course and course.stage == CourseStage.advanced)

    # Attendance: every session of the child's that started this month (all their courses, not only
    # this group's: the report is about the child); deleted sessions don't count.
    att: dict[int, list[tuple[AttendanceStatus, datetime]]] = defaultdict(list)
    for uid, status, starts in db.execute(
        select(AttendanceRecord.user_id, AttendanceRecord.status, LiveSession.starts_at)
        .join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .where(AttendanceRecord.user_id.in_(ids), LiveSession.is_active.is_(True),
               LiveSession.starts_at >= start, LiveSession.starts_at < end)
        .order_by(LiveSession.starts_at)
    ).all():
        att[uid].append((status, starts))

    # Exams finished this month: best attempt per exam.
    best: dict[tuple[int, int], tuple[ExamAttempt, str, ExamKind]] = {}
    for a, title, kind in db.execute(
        select(ExamAttempt, Exam.title, Exam.kind).join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(ExamAttempt.user_id.in_(ids), ExamAttempt.status.in_(_FINISHED), scored(),
               ExamAttempt.submitted_at >= start, ExamAttempt.submitted_at < end)
    ).all():
        key = (a.user_id, a.exam_id)
        if key not in best or a.percentage > best[key][0].percentage:
            best[key] = (a, title, kind)
    mock_ids = [a.id for a, _t, kind in best.values() if kind == ExamKind.mock]
    scaled: dict[int, int] = {}
    if mock_ids:
        scale = load_scale(db, academy_id)
        right = correct_counts(db, mock_ids)
        scaled = {aid: scale.score(right.get(aid, 0)) for aid in mock_ids}

    # Lessons: right / asked per student and lesson over those attempts.
    lessons: dict[int, list[tuple[str, int]]] = defaultdict(list)
    attempt_ids = [a.id for a, _t, _k in best.values()]
    if attempt_ids:
        right = case((ExamChoice.id.is_not(None), 1), else_=0)
        for uid, title, asked, ok in db.execute(
            select(ExamAttempt.user_id, Lesson.title, func.count(ExamQuestion.id), func.sum(right))
            .select_from(ExamAttempt)
            .join(ExamQuestion, ExamQuestion.exam_id == ExamAttempt.exam_id)
            .join(Lesson, Lesson.id == ExamQuestion.lesson_id)
            .outerjoin(ExamAnswer, and_(ExamAnswer.attempt_id == ExamAttempt.id, ExamAnswer.question_id == ExamQuestion.id))
            .outerjoin(ExamChoice, and_(ExamChoice.id == ExamAnswer.choice_id, ExamChoice.is_correct.is_(True)))
            .where(ExamAttempt.id.in_(attempt_ids))
            .group_by(ExamAttempt.user_id, Lesson.title)
        ).all():
            if asked:
                lessons[uid].append((title, round(int(ok or 0) / asked * 100)))

    ranked: dict[int, tuple[int, int]] = {}
    if group:
        standings = _ranked(_member_points(db, group.id))
        ranked = {r[1]: (r[0], len(standings)) for r in standings}
    notes: dict[int, list[MonthlyNote]] = defaultdict(list)
    for n in db.scalars(
        select(StudentNote).where(StudentNote.user_id.in_(ids), StudentNote.visible_to_parent.is_(True),
                                  StudentNote.created_at >= start, StudentNote.created_at < end)
        .order_by(StudentNote.created_at.desc())
    ).all():
        notes[n.user_id].append(MonthlyNote(body=n.body, created_at=n.created_at))

    out = []
    for s in students:
        records = att.get(s.id, [])
        absences = [starts for status, starts in records if status == AttendanceStatus.absent]
        mine = sorted((v for (uid, _e), v in best.items() if uid == s.id), key=lambda v: v[0].submitted_at or start)
        counted = [v for v in mine if (v[2] == ExamKind.mock) == advanced]  # mocks in advanced, quizzes in basics
        if advanced:
            values = [scaled[a.id] for a, _t, _k in counted if a.id in scaled]
        else:
            values = [a.percentage for a, _t, _k in counted]
        per_lesson = sorted(lessons.get(s.id, []), key=lambda x: (-x[1], x[0]))
        strong = [t for t, p in per_lesson if p >= MASTERED_MIN_PERCENT][:SHOWN_LESSONS]
        weak = [t for t, p in reversed(per_lesson) if p < MASTERED_MIN_PERCENT][:SHOWN_LESSONS]
        rank = ranked.get(s.id)
        out.append(MonthlyReportOut(
            student_id=s.id, full_name=s.full_name, student_code=s.student_code or "",
            course_title=course.title if course else None, group_name=group.name if group else None, month=month,
            attended=sum(1 for status, _s in records if status in _ATTENDED), sessions=len(records), absences=absences,
            average_kind="scaled" if advanced else "percent",
            average=round(sum(values) / len(values)) if values else None, exams_count=len(values),
            rank=rank[0] if rank else None, rank_of=rank[1] if rank else None, strong=strong, weak=weak,
            summary=summary_text(strong, weak, absences, len(records)),
            exams=[
                MonthlyExamRow(title=t, kind=k.value, submitted_at=a.submitted_at, score_points=a.score_points,
                               total_points=a.total_points, percentage=a.percentage, scaled=scaled.get(a.id))
                for a, t, k in reversed(mine)
            ],
            notes=notes.get(s.id, []),
        ))
    return out


def student_group(db: Session, student: User) -> StudentGroup | None:
    return db.scalar(
        select(StudentGroup).join(GroupMembership, GroupMembership.group_id == StudentGroup.id)
        .where(GroupMembership.user_id == student.id).order_by(StudentGroup.id).limit(1)
    )


def student_report(db: Session, academy_id: int, student: User, month: str | None) -> MonthlyReportOut:
    month, _s, _e = month_range(month)
    return build_reports(db, academy_id, [student], student_group(db, student), month)[0]


def group_parent_reports(db: Session, academy_id: int, group_id: int, month: str | None) -> ParentReportsOut:
    group = get_group(db, academy_id, group_id)
    month, _s, _e = month_range(month)
    students = list(db.scalars(
        select(User).join(GroupMembership, GroupMembership.user_id == User.id)
        .where(GroupMembership.group_id == group.id, User.role == UserRole.student).order_by(User.full_name, User.id)
    ).all())
    ids = [s.id for s in students]
    from app.services.parent_auth import portal_open

    profiles = list(db.scalars(select(StudentProfile).where(StudentProfile.user_id.in_(ids))).all()) if ids else []
    phones = {p.user_id: p.guardian_phone for p in profiles}
    # Phase R4: the parent can open the report when the portal is open for the child (switch on and
    # a guardian phone to log in with), whether or not they have logged in yet.
    portal = {p.user_id for p in profiles if portal_open(p)}
    opened = set(db.scalars(
        select(AuditLog.entity_id).where(
            AuditLog.academy_id == academy_id, AuditLog.action == OPEN_ACTION, AuditLog.entity_id.in_([str(i) for i in ids]),
            AuditLog.summary["month"].astext == month,
        )
    ).all()) if ids else set()
    reports = build_reports(db, academy_id, students, group, month)
    return ParentReportsOut(group=_group_out(db, group), month=month, rows=[
        ParentReportRow(report=r, guardian_phone=phones.get(r.student_id) or "", portal=r.student_id in portal, opened=str(r.student_id) in opened)
        for r in reports
    ])


def mark_opened(db: Session, parent: User, student: User, month: str) -> None:
    """The parent opened this month's report (shown as "اتفتح" to the admin); once per month."""
    from app.services.audit import record_audit

    seen = db.scalar(select(AuditLog.id).where(
        AuditLog.action == OPEN_ACTION, AuditLog.actor_id == parent.id, AuditLog.entity_id == str(student.id),
        AuditLog.summary["month"].astext == month,
    ).limit(1))
    if not seen:
        record_audit(db, academy_id=parent.academy_id, actor=parent, action=OPEN_ACTION, entity_type="user",
                     entity_id=str(student.id), summary={"month": month}, request=None)
        db.commit()
