"""Phase 9: the admin overview dashboard (one aggregated request) -- every number here is a real
set-based SQL aggregate over the current academy's data, never a placeholder.
"""

from __future__ import annotations

from datetime import timedelta, timezone

from sqlalchemy import String, and_, case, cast, distinct, func, or_, select
from sqlalchemy.orm import Session

from app.core.time import to_cairo, utcnow
from app.models.audit import AuditLog, JobRun
from app.models.courses import Course
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.groups import GroupCourseEnrollment, GroupMembership, StudentGroup
from app.models.identity import StudentProfile, SubscriptionStatus, User, UserRole
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.schemas.admin_dashboard import (
    AdminActivityRow,
    AdminDashboardAttendanceOut,
    AdminDashboardCoursesOut,
    AdminDashboardExamsOut,
    AdminDashboardGroupsOut,
    AdminDashboardOut,
    AdminDashboardSessionOut,
    AdminDashboardSessionsOut,
    AdminDashboardStudentsOut,
    AdminLatestResult,
    AdminNeed,
    AdminOpenExam,
    AdminTodaySession,
    AdminWarning,
)
from app.services import files as files_svc
from app.services import group_stats
from app.services.exam_scope import scored

_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)
# «محتاجين منك دلوقتي» (design v2 Main, group page): a student needs her when the average is under
# 50 %, attendance under 80 %, or the last exam came in lower than the one before.
WEAK_AVERAGE = 50
WEAK_ATTENDANCE = 80
NEEDS_STUDENTS = 4

_EFFECTIVE_STATUS = case(
    (
        StudentProfile.subscription_expires_at.isnot(None)
        & (StudentProfile.subscription_expires_at <= func.now()),
        cast(SubscriptionStatus.expired.value, String),
    ),
    else_=cast(StudentProfile.subscription_status, String),
)


def _students(db: Session, academy_id: int, now) -> AdminDashboardStudentsOut:
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    # One pass over the students for all three counts (COUNT ... FILTER), not three queries (P-SEC).
    total, active, new_this_month = db.execute(
        select(
            func.count(),
            func.count().filter(User.is_active.is_(True)),
            func.count().filter(User.created_at >= month_start),
        ).select_from(User).join(StudentProfile, StudentProfile.user_id == User.id)
        .where(User.academy_id == academy_id, User.role == UserRole.student)
    ).one()
    by_sub_rows = db.execute(
        select(_EFFECTIVE_STATUS, func.count()).select_from(StudentProfile)
        .join(User, User.id == StudentProfile.user_id)
        .where(User.academy_id == academy_id, User.role == UserRole.student)
        .group_by(_EFFECTIVE_STATUS)
    ).all()
    by_subscription = {status: count for status, count in by_sub_rows}
    return AdminDashboardStudentsOut(
        total=total, active=active, inactive=total - active,
        by_subscription={s.value: by_subscription.get(s.value, 0) for s in SubscriptionStatus},
        new_this_month=new_this_month,
    )


def _courses(db: Session, academy_id: int) -> AdminDashboardCoursesOut:
    total, published = db.execute(
        select(func.count(), func.count().filter(Course.is_published.is_(True))).where(Course.academy_id == academy_id)
    ).one()
    return AdminDashboardCoursesOut(total=total, published=published, unpublished=total - published)


def _groups(db: Session, academy_id: int) -> AdminDashboardGroupsOut:
    total = db.scalar(select(func.count()).where(StudentGroup.academy_id == academy_id)) or 0
    return AdminDashboardGroupsOut(total=total)


def _sessions(db: Session, academy_id: int, now) -> AdminDashboardSessionsOut:
    week = now + timedelta(days=7)
    upcoming_7d, live_now, pending_finalization = db.execute(
        select(
            func.count().filter(LiveSession.starts_at >= now, LiveSession.starts_at <= week),
            func.count().filter(LiveSession.starts_at <= now, LiveSession.ends_at >= now),
            func.count().filter(LiveSession.ends_at < now - timedelta(hours=1), LiveSession.attendance_finalized_at.is_(None)),
        ).where(LiveSession.academy_id == academy_id, LiveSession.is_active.is_(True))
    ).one()
    next_row = db.scalar(
        select(LiveSession).where(LiveSession.academy_id == academy_id, LiveSession.is_active.is_(True), LiveSession.ends_at >= now)
        .order_by(LiveSession.starts_at.asc()).limit(1)
    )
    next_out = None
    if next_row:
        title = db.scalar(select(Course.title).where(Course.id == next_row.course_id)) or ""
        next_out = AdminDashboardSessionOut(id=next_row.id, title=next_row.title, course_title=title, starts_at=next_row.starts_at, ends_at=next_row.ends_at)
    return AdminDashboardSessionsOut(upcoming_7d=upcoming_7d, live_now=live_now, pending_finalization=pending_finalization, next=next_out)


def _exams(db: Session, academy_id: int, now) -> AdminDashboardExamsOut:
    week = now + timedelta(days=7)
    published, open_now, upcoming_7d = db.execute(
        select(
            func.count(),
            func.count().filter(or_(Exam.starts_at.is_(None), Exam.starts_at <= now), or_(Exam.ends_at.is_(None), Exam.ends_at >= now)),
            func.count().filter(Exam.starts_at.isnot(None), Exam.starts_at >= now, Exam.starts_at <= week),
        ).where(Exam.academy_id == academy_id, Exam.is_published.is_(True), scored())
    ).one()
    return AdminDashboardExamsOut(published=published, open_now=open_now, upcoming_7d=upcoming_7d)


def _attendance(db: Session, academy_id: int, now) -> AdminDashboardAttendanceOut:
    since = now - timedelta(days=30)
    rows = db.execute(
        select(AttendanceRecord.status, func.count()).select_from(AttendanceRecord)
        .join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .where(LiveSession.academy_id == academy_id, LiveSession.starts_at >= since)
        .group_by(AttendanceRecord.status)
    ).all()
    counts = {status.value: count for status, count in rows}
    present, late = counts.get("present", 0), counts.get("late", 0)
    total = sum(counts.values())
    rate = round((present + late) / total * 100) if total else 0
    return AdminDashboardAttendanceOut(rate_30d=rate, records_30d=total)


def _recent_activity(db: Session, academy_id: int, limit: int = 12) -> list[AdminActivityRow]:
    rows = db.scalars(select(AuditLog).where(AuditLog.academy_id == academy_id).order_by(AuditLog.created_at.desc()).limit(limit)).all()
    return [
        AdminActivityRow(id=r.id, actor_label=r.actor_label, action=r.action, entity_type=r.entity_type, entity_id=r.entity_id, summary=r.summary or {}, created_at=r.created_at)
        for r in rows
    ]


def _warnings(db: Session, students: AdminDashboardStudentsOut, sessions: AdminDashboardSessionsOut) -> list[AdminWarning]:
    warnings: list[AdminWarning] = []
    expired = students.by_subscription.get("expired", 0)
    if expired:
        warnings.append(AdminWarning(code="subscriptions_expired", message="طلاب اشتراكهم منتهي", count=expired, severity="danger"))
    pending = students.by_subscription.get("pending", 0)
    if pending:
        warnings.append(AdminWarning(code="subscriptions_pending", message="طلاب في انتظار مراجعة الاشتراك", count=pending, severity="warning"))
    if sessions.pending_finalization:
        warnings.append(AdminWarning(code="sessions_pending_finalization", message="حصص انتهت ولسه محتاجة اعتماد الحضور والغياب", count=sessions.pending_finalization, severity="warning"))
    if not files_svc.storage_ready():
        warnings.append(AdminWarning(code="storage_not_configured", message="تخزين الملفات مش متظبط على السيرفر: الصور والملفات مش هتظهر ورفع الملفات متوقف", severity="danger"))
    last_backup = db.scalar(select(JobRun).where(JobRun.job_name == "backup").order_by(JobRun.started_at.desc()).limit(1))
    if last_backup is None:
        warnings.append(AdminWarning(code="backup_never_run", message="لسه مفيش نسخة احتياطية اتعملت", severity="warning"))
    elif last_backup.status != "ok":
        warnings.append(AdminWarning(code="backup_failed", message="آخر نسخة احتياطية فشلت", severity="danger"))
    return warnings


# ------------------------------------------------------------------ PHASE-R R6: the admin home ----


def _today(db: Session, academy_id: int, now) -> list[AdminTodaySession]:
    """Today's sessions, Cairo's day."""
    local = to_cairo(now).replace(hour=0, minute=0, second=0, microsecond=0)
    start, end = local.astimezone(timezone.utc), (local + timedelta(days=1)).astimezone(timezone.utc)
    rows = db.execute(
        select(LiveSession, Course.title, StudentGroup.name, StudentGroup.color_key)
        .join(Course, Course.id == LiveSession.course_id)
        .outerjoin(StudentGroup, StudentGroup.id == LiveSession.group_id)
        .where(LiveSession.academy_id == academy_id, LiveSession.is_active.is_(True), LiveSession.starts_at >= start, LiveSession.starts_at < end)
        .order_by(LiveSession.starts_at.asc(), LiveSession.id.asc())
    ).all()
    return [
        AdminTodaySession(
            id=s.id, title=s.title, course_title=course_title, group_name=group_name, group_color=color,
            starts_at=s.starts_at, ends_at=s.ends_at, finalized=s.attendance_finalized_at is not None,
        )
        for s, course_title, group_name, color in rows
    ]


def _open_exams(db: Session, academy_id: int, now, limit: int = 6) -> tuple[list[AdminOpenExam], int, list[AdminOpenExam]]:
    """Published exams open now, the nearest deadline first, with how many of the students who can
    see each one (their group's live, non-review grant; the exam's own group if it has one) handed
    it in. Foundation rule 1.3.13: only exams someone can take are listed and counted; the ones left
    with nobody (a group's stage changed, a group emptied) come back apart for a warning.
    Returns (listed, how many can be taken, nobody can take). Three queries for any number of exams."""
    rows = db.execute(
        select(Exam, Course.track, Course.stage)
        .join(Course, Course.id == Exam.course_id)
        .where(
            Exam.academy_id == academy_id, Exam.is_published.is_(True), scored(),
            or_(Exam.starts_at.is_(None), Exam.starts_at <= now), or_(Exam.ends_at.is_(None), Exam.ends_at >= now),
        )
        .order_by(Exam.ends_at.asc().nulls_last(), Exam.id.desc())
    ).all()
    if not rows:
        return [], 0, []
    ids = [e.id for e, _, _ in rows]
    solved = dict(db.execute(
        select(ExamAttempt.exam_id, func.count(distinct(ExamAttempt.user_id)))
        .where(ExamAttempt.exam_id.in_(ids), ExamAttempt.status.in_(_FINISHED)).group_by(ExamAttempt.exam_id)
    ).all())
    grant_live = or_(GroupCourseEnrollment.expires_at.is_(None), GroupCourseEnrollment.expires_at > func.now())
    eligible = dict(db.execute(
        select(Exam.id, func.count(distinct(GroupMembership.user_id)))
        .join(GroupCourseEnrollment, and_(GroupCourseEnrollment.course_id == Exam.course_id, GroupCourseEnrollment.is_review.is_(False), grant_live))
        .join(GroupMembership, GroupMembership.group_id == GroupCourseEnrollment.group_id)
        .where(Exam.id.in_(ids), or_(Exam.group_id.is_(None), Exam.group_id == GroupMembership.group_id))
        .group_by(Exam.id)
    ).all())
    found = [
        AdminOpenExam(
            id=e.id, title=e.title, kind=e.kind.value, track=track.value, stage=stage.value, ends_at=e.ends_at,
            solved=solved.get(e.id, 0), eligible=eligible.get(e.id, 0),
        )
        for e, track, stage in rows
    ]
    takeable = [x for x in found if x.eligible]
    return takeable[:limit], len(takeable), [x for x in found if not x.eligible]


def _groups_preview(db: Session, academy_id: int) -> list:
    groups = db.scalars(select(StudentGroup).where(StudentGroup.academy_id == academy_id).order_by(StudentGroup.id.asc())).all()
    return group_stats.group_cards(db, list(groups))


def _first_colors(db: Session, user_ids: set[int]) -> dict[int, int]:
    """Each student's group colour (the first group they joined)."""
    if not user_ids:
        return {}
    colors: dict[int, int] = {}
    for uid, color in db.execute(
        select(GroupMembership.user_id, StudentGroup.color_key)
        .join(StudentGroup, StudentGroup.id == GroupMembership.group_id)
        .where(GroupMembership.user_id.in_(user_ids))
        .order_by(GroupMembership.user_id, StudentGroup.id)
    ).all():
        colors.setdefault(uid, color)
    return colors


def _students_who_need_her(db: Session, academy_id: int, now) -> list[AdminNeed]:
    """Active students in a group whose average is under 50 %, whose attendance over the last 30
    days is under 80 %, or whose last exam came in lower than the one before -- the weakest first."""
    graded = (
        select(
            ExamAttempt.user_id.label("uid"),
            ExamAttempt.percentage.label("pct"),
            func.row_number().over(partition_by=ExamAttempt.user_id, order_by=(ExamAttempt.submitted_at.desc(), ExamAttempt.id.desc())).label("rn"),
            func.avg(ExamAttempt.percentage).over(partition_by=ExamAttempt.user_id).label("avg"),
        )
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .join(User, User.id == ExamAttempt.user_id)
        .where(
            Exam.academy_id == academy_id, scored(), ExamAttempt.status.in_(_FINISHED),
            ExamAttempt.superseded_by_id.is_(None), User.is_active.is_(True),
            User.id.in_(select(GroupMembership.user_id)),
        )
        .subquery()
    )
    exams: dict[int, dict] = {}
    for uid, pct, rn, avg in db.execute(select(graded.c.uid, graded.c.pct, graded.c.rn, graded.c.avg).where(graded.c.rn <= 2)).all():
        row = exams.setdefault(uid, {"avg": round(float(avg)), "last": []})
        row["last"].append(pct)
    since = now - timedelta(days=30)
    attendance: dict[int, int] = {}
    for uid, attended, marked in db.execute(
        select(
            AttendanceRecord.user_id,
            func.count().filter(AttendanceRecord.status.in_((AttendanceStatus.present, AttendanceStatus.late))),
            func.count(),
        )
        .join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .join(User, User.id == AttendanceRecord.user_id)
        .where(LiveSession.academy_id == academy_id, LiveSession.starts_at >= since, User.is_active.is_(True))
        .group_by(AttendanceRecord.user_id)
    ).all():
        if marked:
            attendance[uid] = round(attended / marked * 100)

    flagged: list[tuple[int, int, str]] = []  # (sort key, uid, why)
    for uid in exams.keys() | attendance.keys():
        e = exams.get(uid)
        att = attendance.get(uid)
        if e and e["avg"] < WEAK_AVERAGE:
            flagged.append((e["avg"], uid, f"المتوسط {e['avg']}%"))
        elif att is not None and att < WEAK_ATTENDANCE:
            flagged.append((100 + att, uid, f"الحضور {att}%"))
        elif e and len(e["last"]) == 2 and e["last"][0] < e["last"][1]:
            flagged.append((200 + e["last"][0], uid, f"آخر امتحان نزل {e['last'][1] - e['last'][0]}"))
    flagged.sort()
    flagged = flagged[:NEEDS_STUDENTS]
    if not flagged:
        return []
    names = dict(db.execute(select(User.id, User.full_name).where(User.id.in_([uid for _, uid, _ in flagged]))).all())
    return [
        AdminNeed(code="student", title=names.get(uid, ""), detail=why, href=f"/admin/students/{uid}", tone="danger" if key < 100 else "warning")
        for key, uid, why in flagged
    ]


def _needs(
    db: Session, academy_id: int, students: AdminDashboardStudentsOut, sessions: AdminDashboardSessionsOut, warnings: list[AdminWarning], now,
    nobody: list[AdminOpenExam] | None = None,
) -> list[AdminNeed]:
    needs: list[AdminNeed] = []
    if sessions.pending_finalization:
        oldest = db.scalar(
            select(LiveSession.id).where(
                LiveSession.academy_id == academy_id, LiveSession.is_active.is_(True),
                LiveSession.ends_at < now - timedelta(hours=1), LiveSession.attendance_finalized_at.is_(None),
            ).order_by(LiveSession.starts_at.asc()).limit(1)
        )
        needs.append(AdminNeed(
            code="attendance", title="اقفلي الحضور", detail="حصص خلصت ولسه حضورها مفتوح",
            count=sessions.pending_finalization, href=f"/admin/attendance/{oldest}" if sessions.pending_finalization == 1 and oldest else "/admin/attendance",
        ))
    pending = students.by_subscription.get("pending", 0)
    if pending:
        needs.append(AdminNeed(code="subscriptions_pending", title="اشتراكات مستنية تراجعيها", count=pending, href="/admin/students?subscription=pending"))
    expired = students.by_subscription.get("expired", 0)
    if expired:
        needs.append(AdminNeed(code="subscriptions_expired", title="اشتراكهم خلص", detail="مش شايفين حاجة لحد ما تجدديه", count=expired, href="/admin/students?subscription=expired", tone="danger"))
    # Foundation rule 1.3.8: a clear way to the locked attempts, to unlock one before its time ends.
    locked = db.execute(
        select(ExamAttempt.exam_id, func.count()).join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(Exam.academy_id == academy_id, ExamAttempt.status == AttemptStatus.locked)
        .group_by(ExamAttempt.exam_id).order_by(ExamAttempt.exam_id)
    ).all()
    if locked:
        needs.append(AdminNeed(
            code="attempts_locked", title="محاولات امتحان مقفولة", detail="افتحي القفل قبل ما وقتها يخلص، وإلا هتتسلّم بالإجابات اللي اتحفظت",
            count=sum(n for _, n in locked),
            href=f"/admin/exams/{locked[0][0]}?tab=attempts&status=locked" if len(locked) == 1 else "/admin/exams",
        ))
    # Foundation rule 1.3.13: an open exam nobody can take (a stage change, an emptied group).
    if nobody:
        needs.append(AdminNeed(
            code="exams_nobody", title="امتحانات مفتوحة محدش يقدر يحلها", detail="مفيش جروب في مرحلتها دلوقتي",
            count=len(nobody), href=f"/admin/exams/{nobody[0].id}" if len(nobody) == 1 else "/admin/exams",
        ))
    no_group = db.scalar(
        select(func.count()).select_from(User).where(
            User.academy_id == academy_id, User.role == UserRole.student, User.is_active.is_(True),
            User.id.not_in(select(GroupMembership.user_id)),
        )
    ) or 0
    if no_group:
        needs.append(AdminNeed(code="no_group", title="طلاب لسه مش في جروب", detail="مش هيشوفوا دروس ولا امتحانات", count=no_group, href="/admin/students?no_group=1", tone="info"))
    for w in warnings:
        if w.code == "storage_not_configured":
            needs.append(AdminNeed(
                code=w.code, title="تخزين الملفات مش متظبط على السيرفر", detail="الصور والملفات مش هتظهر ورفع الملفات متوقف لحد ما يتظبط",
                href="/admin/settings", tone="danger",
            ))
        if w.code.startswith("backup_"):
            needs.append(AdminNeed(
                code=w.code, title="آخر نسخة احتياطية فشلت" if w.code == "backup_failed" else "لسه مفيش نسخة احتياطية",
                href="/admin/settings", tone=w.severity,
            ))
    return needs + _students_who_need_her(db, academy_id, now)


def _latest_results(db: Session, academy_id: int, limit: int = 6) -> list[AdminLatestResult]:
    rows = db.execute(
        select(ExamAttempt.id, ExamAttempt.user_id, User.full_name, Exam.title, ExamAttempt.percentage, ExamAttempt.submitted_at)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .join(User, User.id == ExamAttempt.user_id)
        .where(Exam.academy_id == academy_id, scored(), ExamAttempt.status.in_(_FINISHED), ExamAttempt.submitted_at.is_not(None))
        .order_by(ExamAttempt.submitted_at.desc(), ExamAttempt.id.desc())
        .limit(limit)
    ).all()
    colors = _first_colors(db, {r[1] for r in rows})
    return [
        AdminLatestResult(
            attempt_id=aid, student_id=uid, student_name=name, group_color=colors.get(uid), exam_title=title,
            percentage=pct, submitted_at=at,
        )
        for aid, uid, name, title, pct, at in rows
    ]


def get_admin_dashboard(db: Session, academy_id: int) -> AdminDashboardOut:
    now = utcnow()
    students = _students(db, academy_id, now)
    courses = _courses(db, academy_id)
    groups = _groups(db, academy_id)
    sessions = _sessions(db, academy_id, now)
    exams = _exams(db, academy_id, now)
    attendance = _attendance(db, academy_id, now)
    warnings = _warnings(db, students, sessions)
    open_listed, open_total, open_nobody = _open_exams(db, academy_id, now)
    return AdminDashboardOut(
        students=students, courses=courses, groups=groups, sessions=sessions, exams=exams, attendance=attendance,
        recent_activity=_recent_activity(db, academy_id),
        warnings=warnings,
        today=_today(db, academy_id, now),
        open_exams=open_listed, open_exams_total=open_total,
        groups_preview=_groups_preview(db, academy_id),
        needs=_needs(db, academy_id, students, sessions, warnings, now, open_nobody),
        latest_results=_latest_results(db, academy_id),
    )
