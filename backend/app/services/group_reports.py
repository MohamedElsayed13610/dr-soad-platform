"""Reports screen (design Admin-Reports, SPEC §13): group performance, attendance grid, exam results,
subscriptions. Each is a month (Cairo) of one group; each also exports as a table (Excel / PDF)."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError, ValidationAppError
from app.core.thresholds import MASTERED_MIN_PERCENT, NEEDS_WORK_MIN_PERCENT
from app.core.time import CAIRO_TZ, to_cairo, utcnow
from app.models.courses import Course
from app.models.exams import AttemptStatus, Exam, ExamAttempt, ExamKind
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import StudentProfile, User, UserRole
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.schemas.group_reports import (
    ExamResultRow,
    ExamResultsOut,
    GridRow,
    GridSession,
    GroupAttendanceOut,
    GroupPerformanceOut,
    LessonWeakness,
    PerformanceRow,
    QuizAverage,
    ReportGroupOut,
    SubscriptionRow,
    SubscriptionsOut,
)
from app.services.access import effective_subscription_status
from app.services.analytics import _lessons, correct_counts
from app.services.exam_scope import scored
from app.services.group_points import _member_points
from app.services.scaled import load_scale

_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)
_ATTENDED = (AttendanceStatus.present, AttendanceStatus.late)
WEAK_LESSONS = 5

MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]


# ------------------------------------------------------------------------------------ helpers ----

def month_range(month: str | None) -> tuple[str, datetime, datetime]:
    """"YYYY-MM" (Cairo) -> (month, start, end) in aware datetimes; default: this month."""
    if not month:
        month = to_cairo(utcnow()).strftime("%Y-%m")
    try:
        year, mon = (int(x) for x in month.split("-"))
        start = datetime(year, mon, 1, tzinfo=CAIRO_TZ)
    except (ValueError, TypeError):
        raise ValidationAppError(code="INVALID_MONTH", message="الشهر لازم يكون بالشكل 2026-11") from None
    end = datetime(year + (mon == 12), mon % 12 + 1, 1, tzinfo=CAIRO_TZ)
    return f"{year:04d}-{mon:02d}", start, end


def month_label(month: str) -> str:
    year, mon = month.split("-")
    return f"{MONTHS_AR[int(mon) - 1]} {year}"


def status_of(average: int | None) -> str:
    if average is None:
        return "none"
    if average >= MASTERED_MIN_PERCENT:
        return "excellent"
    return "follow_up" if average >= NEEDS_WORK_MIN_PERCENT else "weak"


STATUS_AR = {"excellent": "ممتاز", "follow_up": "محتاج متابعة", "weak": "ضعيف", "none": "—"}
CELL_AR = {"present": "حضر", "late": "اتأخر", "absent": "غاب", "excused": "بعذر", None: "—"}


def get_group(db: Session, academy_id: int, group_id: int) -> StudentGroup:
    group = db.scalar(select(StudentGroup).where(StudentGroup.id == group_id, StudentGroup.academy_id == academy_id))
    if not group:
        raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب مش موجود")
    return group


def _group_out(db: Session, group: StudentGroup) -> ReportGroupOut:
    course = db.get(Course, group.course_id) if group.course_id else None
    return ReportGroupOut(
        id=group.id, name=group.name, course_title=course.title if course else None,
        stage=course.stage.value if course and course.stage else None,
    )


def _members(db: Session, group_id: int) -> list[tuple[int, str, str]]:
    return [
        (uid, name, code or "")
        for uid, name, code in db.execute(
            select(User.id, User.full_name, User.student_code).join(GroupMembership, GroupMembership.user_id == User.id)
            .where(GroupMembership.group_id == group_id, User.role == UserRole.student).order_by(User.full_name, User.id)
        ).all()
    ]


def group_sessions_clause(group: StudentGroup):
    """Sessions of this group: its own, plus the course-wide ones (no group)."""
    return and_(
        LiveSession.is_active.is_(True),
        or_(LiveSession.group_id == group.id, and_(LiveSession.group_id.is_(None), LiveSession.course_id == group.course_id)),
    )


def _attendance_rates(db: Session, group: StudentGroup, ids: list[int], start: datetime, end: datetime) -> dict[int, int]:
    if not ids:
        return {}
    rows = db.execute(
        select(AttendanceRecord.user_id, AttendanceRecord.status).join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .where(AttendanceRecord.user_id.in_(ids), group_sessions_clause(group), LiveSession.starts_at >= start, LiveSession.starts_at < end)
    ).all()
    seen: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    for uid, status in rows:
        seen[uid][0] += 1
        seen[uid][1] += status in _ATTENDED
    return {uid: round(ok / n * 100) for uid, (n, ok) in seen.items() if n}


# ------------------------------------------------------------------------- group performance ----

def group_performance(db: Session, academy_id: int, group_id: int, month: str | None) -> GroupPerformanceOut:
    group = get_group(db, academy_id, group_id)
    month, start, end = month_range(month)
    members = _members(db, group.id)
    ids = [m[0] for m in members]
    attempts = db.execute(
        select(ExamAttempt.id, ExamAttempt.user_id, ExamAttempt.percentage, Exam.id, Exam.title, Exam.starts_at)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(
            ExamAttempt.user_id.in_(ids or [0]), ExamAttempt.status.in_(_FINISHED), scored(),
            Exam.course_id == group.course_id, ExamAttempt.submitted_at >= start, ExamAttempt.submitted_at < end,
        )
    ).all() if group.course_id else []
    # Best attempt per (student, exam).
    best: dict[tuple[int, int], tuple[int, int]] = {}
    exams: dict[int, tuple[str, datetime | None]] = {}
    for aid, uid, pct, eid, title, starts in attempts:
        exams[eid] = (title, starts)
        if (uid, eid) not in best or pct > best[(uid, eid)][1]:
            best[(uid, eid)] = (aid, pct)
    per_exam: dict[int, list[int]] = defaultdict(list)
    per_student: dict[int, list[int]] = defaultdict(list)
    for (uid, eid), (_aid, pct) in best.items():
        per_exam[eid].append(pct)
        per_student[uid].append(pct)
    order = sorted(exams, key=lambda e: (exams[e][1] is None, exams[e][1] or start, e))
    quizzes = [
        QuizAverage(exam_id=e, title=exams[e][0], average=round(sum(per_exam[e]) / len(per_exam[e])), students=len(per_exam[e]))
        for e in order
    ]
    lessons = sorted(_lessons(db, [aid for aid, _p in best.values()]), key=lambda lesson: (lesson.percentage, lesson.title))
    rates = _attendance_rates(db, group, ids, start, end)
    points = {uid: pts for uid, _n, _c, pts in _member_points(db, group.id)}
    rows = []
    for uid, name, _code in members:
        scores = per_student.get(uid)
        avg = round(sum(scores) / len(scores)) if scores else None
        rows.append(PerformanceRow(student_id=uid, full_name=name, average=avg, attendance=rates.get(uid), points=points.get(uid, 0), status=status_of(avg)))
    rows.sort(key=lambda r: (r.average is None, -(r.average or 0), -r.points, r.full_name))
    return GroupPerformanceOut(
        group=_group_out(db, group), month=month, quizzes=quizzes,
        weak_lessons=[LessonWeakness(title=lesson.title, percentage=lesson.percentage) for lesson in lessons[:WEAK_LESSONS]],
        students=rows,
    )


# --------------------------------------------------------------------------- attendance grid ----

def group_attendance(db: Session, academy_id: int, group_id: int, month: str | None) -> GroupAttendanceOut:
    group = get_group(db, academy_id, group_id)
    month, start, end = month_range(month)
    sessions = db.scalars(
        select(LiveSession).where(group_sessions_clause(group), LiveSession.starts_at >= start, LiveSession.starts_at < end, LiveSession.starts_at <= utcnow())
        .order_by(LiveSession.starts_at, LiveSession.id)
    ).all()
    members = _members(db, group.id)
    ids = [m[0] for m in members]
    status: dict[tuple[int, int], str] = {}
    if sessions and ids:
        status = {
            (uid, sid): st.value
            for uid, sid, st in db.execute(
                select(AttendanceRecord.user_id, AttendanceRecord.live_session_id, AttendanceRecord.status)
                .where(AttendanceRecord.live_session_id.in_([s.id for s in sessions]), AttendanceRecord.user_id.in_(ids))
            ).all()
        }
    rows = []
    for uid, name, _code in members:
        cells = [status.get((uid, s.id)) for s in sessions]
        known = [c for c in cells if c is not None]
        rate = round(sum(c in ("present", "late") for c in known) / len(known) * 100) if known else None
        rows.append(GridRow(student_id=uid, full_name=name, cells=cells, rate=rate))
    rates = [r.rate for r in rows if r.rate is not None]
    return GroupAttendanceOut(
        group=_group_out(db, group), month=month,
        sessions=[GridSession(id=s.id, title=s.title, starts_at=s.starts_at) for s in sessions], rows=rows,
        average=round(sum(rates) / len(rates)) if rates else None,
    )


# ------------------------------------------------------------------------------ exam results ----

def exam_results(db: Session, academy_id: int, exam_id: int, group_id: int | None) -> ExamResultsOut:
    exam = db.scalar(select(Exam).where(Exam.id == exam_id, Exam.academy_id == academy_id, Exam.owner_user_id.is_(None)))
    if not exam:
        raise NotFoundError(code="EXAM_NOT_FOUND", message="الامتحان مش موجود")
    group = get_group(db, academy_id, group_id) if group_id else None
    attempts = db.execute(
        select(ExamAttempt, User.full_name, User.student_code).join(User, User.id == ExamAttempt.user_id)
        .where(ExamAttempt.exam_id == exam.id, ExamAttempt.status.in_(_FINISHED))
    ).all()
    best: dict[int, tuple[ExamAttempt, str, str]] = {}
    for a, name, code in attempts:
        if a.user_id not in best or a.percentage > best[a.user_id][0].percentage:
            best[a.user_id] = (a, name, code or "")
    if group is not None:
        members = _members(db, group.id)
        allowed = {m[0] for m in members}
        best = {uid: v for uid, v in best.items() if uid in allowed}
        missing = [m for m in members if m[0] not in best]
    else:
        missing = []
    scaled: dict[int, int] = {}
    if exam.kind == ExamKind.mock and best:
        scale = load_scale(db, academy_id)
        right = correct_counts(db, [v[0].id for v in best.values()])
        scaled = {v[0].id: scale.score(right.get(v[0].id, 0)) for v in best.values()}
    taken = sorted(best.values(), key=lambda v: (-v[0].percentage, v[1]))
    rows, rank = [], 0
    for i, (a, name, code) in enumerate(taken):
        if i == 0 or a.percentage != taken[i - 1][0].percentage:
            rank = i + 1
        rows.append(ExamResultRow(
            student_id=a.user_id, full_name=name, student_code=code, rank=rank, score_points=a.score_points,
            total_points=a.total_points, percentage=a.percentage, scaled=scaled.get(a.id), submitted_at=a.submitted_at,
        ))
    rows += [
        ExamResultRow(student_id=uid, full_name=name, student_code=code, rank=None, score_points=None, total_points=None,
                      percentage=None, scaled=None, submitted_at=None)
        for uid, name, code in missing
    ]
    return ExamResultsOut(
        exam_id=exam.id, title=exam.title, kind=exam.kind.value, group=_group_out(db, group) if group else None,
        taken=len(taken), average=round(sum(v[0].percentage for v in taken) / len(taken)) if taken else None, rows=rows,
    )


# ----------------------------------------------------------------------------- subscriptions ----

def subscriptions(db: Session, academy_id: int, month: str | None, group_id: int | None) -> SubscriptionsOut:
    """Students whose subscription ends in this month (already ended or not), soonest first."""
    month, start, end = month_range(month)
    stmt = (
        select(User, StudentProfile).join(StudentProfile, StudentProfile.user_id == User.id)
        .where(User.academy_id == academy_id, User.role == UserRole.student, StudentProfile.subscription_expires_at >= start,
               StudentProfile.subscription_expires_at < end)
        .order_by(StudentProfile.subscription_expires_at, User.full_name)
    )
    if group_id:
        get_group(db, academy_id, group_id)
        stmt = stmt.join(GroupMembership, GroupMembership.user_id == User.id).where(GroupMembership.group_id == group_id)
    rows = db.execute(stmt).all()
    ids = [u.id for u, _p in rows]
    groups = dict(db.execute(
        select(GroupMembership.user_id, func.min(StudentGroup.name)).join(StudentGroup, StudentGroup.id == GroupMembership.group_id)
        .where(GroupMembership.user_id.in_(ids)).group_by(GroupMembership.user_id)
    ).all()) if ids else {}
    return SubscriptionsOut(month=month, rows=[
        SubscriptionRow(
            student_id=u.id, full_name=u.full_name, student_code=u.student_code or "", group_name=groups.get(u.id),
            phone=p.phone or "", guardian_phone=p.guardian_phone or "", expires_at=p.subscription_expires_at,
            status=effective_subscription_status(p),
        )
        for u, p in rows
    ])


# ---------------------------------------------------------------------------------- exports -----

@dataclass
class ReportTable:
    title: str
    subtitle: str
    headers: list[str]
    rows: list[list[object]]
    widths: list[int] | None = None


def _pct(v: int | None) -> str:
    return "—" if v is None else f"{v}%"


def _day(dt: datetime | None) -> str:
    return to_cairo(dt).strftime("%Y-%m-%d") if dt else "—"


def performance_table(r: GroupPerformanceOut) -> ReportTable:
    return ReportTable(
        title=f"أداء الجروب · {r.group.name}", subtitle=month_label(r.month),
        headers=["#", "الطالب", "المتوسط", "الحضور", "النقط", "الحالة"],
        rows=[[i + 1, s.full_name, _pct(s.average), _pct(s.attendance), s.points, STATUS_AR[s.status]] for i, s in enumerate(r.students)],
        widths=[6, 30, 12, 12, 10, 16],
    )


def attendance_table(r: GroupAttendanceOut) -> ReportTable:
    return ReportTable(
        title=f"الحضور والغياب · {r.group.name}", subtitle=month_label(r.month),
        headers=["الطالب", *[to_cairo(s.starts_at).strftime("%d/%m") for s in r.sessions], "النسبة"],
        rows=[[row.full_name, *[CELL_AR[c] for c in row.cells], _pct(row.rate)] for row in r.rows],
        widths=[28, *[9] * len(r.sessions), 10],
    )


def exam_table(r: ExamResultsOut) -> ReportTable:
    mock = r.kind == "mock"
    headers = ["#", "الطالب", "الكود", "الدرجة", "النسبة", *(["Scaled"] if mock else []), "اتحل"]
    rows = []
    for row in r.rows:
        score = f"{row.score_points} / {row.total_points}" if row.score_points is not None else "ما حلّش"
        rows.append([row.rank or "—", row.full_name, row.student_code, score, _pct(row.percentage), *([row.scaled or "—"] if mock else []), _day(row.submitted_at)])
    return ReportTable(title=f"نتايج امتحان · {r.title}", subtitle=r.group.name if r.group else "كل الطلبة", headers=headers, rows=rows)


def subscriptions_table(r: SubscriptionsOut) -> ReportTable:
    status = {"active": "نشط", "expired": "خلص", "suspended": "موقوف"}
    return ReportTable(
        title="الاشتراكات اللي بتخلص الشهر ده", subtitle=month_label(r.month),
        headers=["الطالب", "الكود", "الجروب", "بيخلص", "الحالة", "موبايل ولي الأمر"],
        rows=[[s.full_name, s.student_code, s.group_name or "—", _day(s.expires_at), status.get(s.status, s.status), s.guardian_phone or "—"] for s in r.rows],
        widths=[28, 14, 26, 14, 10, 18],
    )


def parents_table(r) -> ReportTable:
    """`r` is a ParentReportsOut (monthly_report.group_parent_reports)."""
    rows = []
    for row in r.rows:
        m = row.report
        avg = "—" if m.average is None else (str(m.average) if m.average_kind == "scaled" else f"{m.average}%")
        rows.append([
            m.full_name, f"{m.attended} / {m.sessions}" if m.sessions else "—", avg, f"{m.rank} / {m.rank_of}" if m.rank else "—",
            "اتفتح" if row.opened else ("لسه" if row.portal else "مفيش بوابة"), m.summary,
        ])
    return ReportTable(
        title=f"تقرير ولي الأمر · {r.group.name}", subtitle=month_label(r.month),
        headers=["الطالب", "الحضور", "المتوسط", "الترتيب", "البوابة", "الملخص"], rows=rows, widths=[26, 10, 10, 10, 12, 60],
    )


def table_xlsx(table: ReportTable, *, academy_name: str) -> bytes:
    import io

    from openpyxl import Workbook

    from app.services.excel_safe import save_workbook
    from app.services.excel_style import write_report_sheet

    wb = Workbook()
    ws = wb.active
    ws.title = "Report"
    write_report_sheet(
        ws, report_title=table.title, headers=table.headers, rows=table.rows, academy_name=academy_name,
        date_range_text=table.subtitle, column_widths=table.widths,
    )
    buf = io.BytesIO()
    save_workbook(wb, buf)
    return buf.getvalue()
