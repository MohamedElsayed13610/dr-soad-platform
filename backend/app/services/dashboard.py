"""Phase 8: GET /me/dashboard -- one request combining courses, next session/exam, attendance,
unread notifications and recent results (ARCHITECTURE.md §5.2). Composes the already-tested
service functions from earlier phases rather than re-deriving their logic.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.identity import StudentProfile, User
from app.models.notifications import AnnouncementRead
from app.services import group_points
from app.services import lessons as lessons_svc
from app.services import live_sessions as live_svc
from app.services import student_exams as exams_svc
from app.services.access import effective_subscription_status, load_student_access, subscription_allows_access
from app.schemas.dashboard import AccessBlockedOut, AttendanceSummaryOut, DashboardOut, DashboardStudentOut, NextLessonOut
from app.schemas.student_exams import Result, StudentExamCard
from app.services.exam_scope import scored

_STATUS_URGENCY = {"in_progress": 0, "available": 1, "upcoming": 2, "submitted": 3, "completed": 4, "expired": 5, "locked": 6}


def _access_blocked(user: User, profile: StudentProfile | None) -> AccessBlockedOut | None:
    if subscription_allows_access(user, profile):
        return None
    status = effective_subscription_status(profile)
    return AccessBlockedOut(reason=f"subscription_{status}")  # type: ignore[arg-type]


def _attendance_summary(db: Session, user_id: int, own_courses: list) -> AttendanceSummaryOut:
    """Foundation rule 1.3.10: the home's «حضورك» is over her current stage's sessions, and says so."""
    if not own_courses:
        return AttendanceSummaryOut(**live_svc.attendance_summary_for_student(db, user_id))
    return AttendanceSummaryOut(
        **live_svc.attendance_summary_for_student(db, user_id, course_ids=[c.id for c in own_courses]), stage=own_courses[0].stage,
    )


def _next_exam(cards: list[StudentExamCard]) -> StudentExamCard | None:
    """The home's «الكويز / الموك الجاي»: her own stage's exams only; review ones (an Advanced
    student's Basics quizzes, practice with no points, QUESTIONS 12) stay on «الامتحانات»."""
    candidates = [c for c in cards if c.status in ("in_progress", "available", "upcoming") and not c.review]
    if not candidates:
        return None
    return sorted(candidates, key=lambda c: (_STATUS_URGENCY[c.status], c.starts_at or c.ends_at or utcnow()))[0]


def _recent_results(db: Session, user_id: int) -> list[Result]:
    rows = db.execute(
        select(ExamAttempt, Exam.title).join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(ExamAttempt.user_id == user_id, ExamAttempt.status.in_((AttemptStatus.submitted, AttemptStatus.expired)), scored())
        .order_by(ExamAttempt.submitted_at.desc()).limit(3)
    ).all()
    return [
        Result(
            attempt_id=a.id, exam_title=title, score_points=a.score_points, total_points=a.total_points,
            percentage=a.percentage, passed=a.passed, submitted_at=a.submitted_at,
        )
        for a, title in rows
    ]


def get_dashboard(db: Session, academy_id: int, user: User) -> DashboardOut:
    # Profile, course grants and group memberships are loaded once here and shared by every
    # section below, instead of each section (and each exam inside one) re-querying them.
    access = load_student_access(db, user)
    profile = access.profile
    blocked = _access_blocked(user, profile)

    courses = [] if blocked else lessons_svc.list_course_cards(db, user, access)
    # R6 «كمّل»: the first unfinished lesson of her own stage (the «الدروس» order).
    upcoming, seen, total = (None, 0, 0) if blocked else lessons_svc.next_lesson(db, user, access)
    known_titles = {c.id: c.title for c in courses}  # sessions and exams reuse these, no second lookup
    sessions = [] if blocked else live_svc.list_my_sessions(db, academy_id, user, None, access, known_titles)
    now = utcnow()
    next_session = next((s for s in sessions if s.ends_at >= now), None)

    exam_cards = [] if blocked else exams_svc.list_my_exams(db, academy_id, user, access, known_titles)
    next_exam = _next_exam(exam_cards)

    unread = 0
    from app.services.announcements import visible_announcement_ids  # local import avoids a cycle at module load time

    visible_ids = set() if blocked else visible_announcement_ids(db, academy_id, user, access)
    if visible_ids:
        read_ids = set(db.scalars(select(AnnouncementRead.announcement_id).where(AnnouncementRead.user_id == user.id, AnnouncementRead.announcement_id.in_(visible_ids))).all())
        unread = len(visible_ids - read_ids)

    return DashboardOut(
        student=DashboardStudentOut(id=user.id, full_name=user.full_name, student_code=user.student_code, grade_level=profile.grade_level.value if profile and profile.grade_level else None),
        access_blocked=blocked,
        courses=courses,
        next_session=next_session,
        next_exam=next_exam,
        attendance=_attendance_summary(db, user.id, [c for c in courses if c.id not in access.review_course_ids]),
        unread_notifications=unread,
        recent_results=_recent_results(db, user.id),
        points=None if blocked else group_points.student_points_card(db, user, access.group_ids, {c.id: c for c in courses}),
        next_lesson=NextLessonOut(
            id=upcoming.id, number=upcoming.number, title=upcoming.title, unit=upcoming.unit, state=upcoming.state, percent=upcoming.percent,
        ) if upcoming else None,
        lessons_seen=seen,
        lessons_total=total,
    )
