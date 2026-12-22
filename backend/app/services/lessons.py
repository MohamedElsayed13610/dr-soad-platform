"""Student-facing course/lesson reads, progress, and the recorded-lessons page (ARCHITECTURE.md
§5.2). Course access (subscription + enrollment) is checked on every call via services/access.py —
this module never trusts a lesson/course id without re-checking who's asking.
"""

from __future__ import annotations

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.errors import NotFoundError
from app.core.time import utcnow
from app.models.courses import Course, Lesson, LessonMaterial, LessonProgress, Section
from app.models.files import File
from app.models.identity import StudentProfile, User
from app.services import files as files_svc
from app.services import video as video_svc
from app.services.access import StudentAccess, accessible_course_ids, has_course_access, subscription_allows_access
from app.services.audit import record_audit
from app.schemas.courses import (
    CourseCard,
    CourseDetailOut,
    LessonDetailOut,
    ProgressUpdateOut,
    RecordedLessonRow,
    RecordedLessonsGroup,
    StudentLessonSummary,
    StudentMaterialOut,
    StudentSectionOut,
)


def course_progress_percent(db: Session, user_id: int, course_id: int) -> int:
    lesson_ids = db.scalars(
        select(Lesson.id).join(Section, Section.id == Lesson.section_id).where(Section.course_id == course_id)
    ).all()
    if not lesson_ids:
        return 0
    completed = db.scalar(
        select(func.count()).where(LessonProgress.user_id == user_id, LessonProgress.lesson_id.in_(lesson_ids), LessonProgress.completed.is_(True)).select_from(LessonProgress)
    ) or 0
    return round((completed / len(lesson_ids)) * 100)


def _course_card(db: Session, user_id: int, course: Course, lesson_count: int, completed_count: int) -> CourseCard:
    cover_url = None
    if course.cover_file_id:
        result = files_svc.signed_url(db, course.cover_file_id, expires_in=3600)
        cover_url = result[0] if result else None
    progress = round((completed_count / lesson_count) * 100) if lesson_count else 0
    return CourseCard(
        id=course.id, title=course.title, subtitle=course.subtitle, track=course.track.value,
        stage=course.stage.value, accent=course.accent.value, cover_url=cover_url, progress=progress,
        lesson_count=lesson_count, completed_count=completed_count,
    )


def list_course_cards(db: Session, user: User, access: StudentAccess | None = None) -> list[CourseCard]:
    if access is None:
        profile = db.get(StudentProfile, user.id)
        if not subscription_allows_access(user, profile):
            return []
        course_ids = accessible_course_ids(db, user.id)
    else:
        if not access.subscription_ok:
            return []
        course_ids = access.course_ids
    if not course_ids:
        return []
    courses = db.scalars(select(Course).where(Course.id.in_(course_ids), Course.is_published.is_(True)).order_by(Course.id)).all()
    if not courses:
        return []
    visible_ids = [c.id for c in courses]
    # Load every cover's File row in one query, so the per-card files_svc.signed_url() db.get()
    # below is served from the session's identity map instead of one query per course.
    cover_ids = [c.cover_file_id for c in courses if c.cover_file_id]
    if cover_ids:
        db.scalars(select(File).where(File.id.in_(cover_ids))).all()

    lesson_counts = dict(db.execute(
        select(Section.course_id, func.count(Lesson.id)).select_from(Section)
        .join(Lesson, Lesson.section_id == Section.id).where(Section.course_id.in_(visible_ids)).group_by(Section.course_id)
    ).all())
    completed_counts = dict(db.execute(
        select(Section.course_id, func.count(LessonProgress.id)).select_from(LessonProgress)
        .join(Lesson, Lesson.id == LessonProgress.lesson_id).join(Section, Section.id == Lesson.section_id)
        .where(LessonProgress.user_id == user.id, LessonProgress.completed.is_(True), Section.course_id.in_(visible_ids))
        .group_by(Section.course_id)
    ).all())

    return [_course_card(db, user.id, c, int(lesson_counts.get(c.id, 0) or 0), int(completed_counts.get(c.id, 0) or 0)) for c in courses]


def course_detail(db: Session, user: User, course_id: int) -> CourseDetailOut:
    profile = db.get(StudentProfile, user.id)
    if not has_course_access(db, user, profile, course_id):
        raise NotFoundError(code="COURSE_NOT_FOUND", message="الكورس غير موجود أو غير متاح لك")
    course = db.scalar(
        select(Course).where(Course.id == course_id, Course.is_published.is_(True))
        .options(selectinload(Course.sections).selectinload(Section.lessons).selectinload(Lesson.materials))
    )
    if not course:
        raise NotFoundError(code="COURSE_NOT_FOUND", message="الكورس غير موجود أو غير متاح لك")

    lesson_ids = [lesson.id for s in course.sections for lesson in s.lessons]
    completed_ids: set[int] = set()
    if lesson_ids:
        completed_ids = set(db.scalars(
            select(LessonProgress.lesson_id).where(LessonProgress.user_id == user.id, LessonProgress.lesson_id.in_(lesson_ids), LessonProgress.completed.is_(True))
        ).all())

    card = _course_card(db, user.id, course, len(lesson_ids), len(completed_ids))
    return CourseDetailOut(
        course=card,
        sections=[
            StudentSectionOut(
                id=s.id, title=s.title,
                lessons=[
                    StudentLessonSummary(
                        id=lesson.id, title=lesson.title, duration_minutes=lesson.duration_minutes,
                        completed=lesson.id in completed_ids, is_preview=lesson.is_preview,
                        has_recording=bool(lesson.recording_url), materials_count=len(lesson.materials),
                    )
                    for lesson in s.lessons
                ],
            )
            for s in course.sections
        ],
    )


def recorded_lessons(db: Session, user: User) -> list[RecordedLessonsGroup]:
    profile = db.get(StudentProfile, user.id)
    if not subscription_allows_access(user, profile):
        return []
    course_ids = accessible_course_ids(db, user.id)
    if not course_ids:
        return []
    courses = db.scalars(
        select(Course).where(Course.id.in_(course_ids), Course.is_published.is_(True))
        .options(selectinload(Course.sections).selectinload(Section.lessons))
        .order_by(Course.title.asc())
    ).unique().all()
    lesson_ids = [lesson.id for c in courses for s in c.sections for lesson in s.lessons]
    completed_ids: set[int] = set()
    if lesson_ids:
        completed_ids = set(db.scalars(
            select(LessonProgress.lesson_id).where(LessonProgress.user_id == user.id, LessonProgress.lesson_id.in_(lesson_ids), LessonProgress.completed.is_(True))
        ).all())

    groups: list[RecordedLessonsGroup] = []
    for c in courses:
        lessons = [lesson for s in c.sections for lesson in s.lessons]
        if not lessons:
            continue
        groups.append(RecordedLessonsGroup(
            course_id=c.id, course_title=c.title,
            lessons=[RecordedLessonRow(id=lesson.id, title=lesson.title, duration_minutes=lesson.duration_minutes, completed=lesson.id in completed_ids) for lesson in lessons],
        ))
    return groups


def _student_lesson(db: Session, user: User, lesson_id: int) -> tuple[Lesson, Course]:
    """The lesson, if this student may see it: it exists, its course is published, and the
    student has access (group + subscription). Same 404 otherwise, so ids can't be probed."""
    lesson = db.get(Lesson, lesson_id)
    section = db.get(Section, lesson.section_id) if lesson else None
    course = db.get(Course, section.course_id) if section else None
    profile = db.get(StudentProfile, user.id)
    if course is None or not course.is_published or not has_course_access(db, user, profile, course.id):
        raise NotFoundError(code="LESSON_NOT_FOUND", message="الدرس غير موجود أو غير متاح لك")
    return lesson, course


def _recording_open_url(lesson_id: int) -> str:
    return f"{settings.api_prefix}/me/lessons/{lesson_id}/recording"


def lesson_detail(db: Session, user: User, lesson_id: int) -> LessonDetailOut:
    lesson, course = _student_lesson(db, user, lesson_id)

    siblings = db.scalars(
        select(Lesson.id).join(Section, Section.id == Lesson.section_id)
        .where(Section.course_id == course.id).order_by(Section.position, Lesson.position)
    ).all()
    idx = siblings.index(lesson.id) if lesson.id in siblings else -1
    prev_id = siblings[idx - 1] if idx > 0 else None
    next_id = siblings[idx + 1] if 0 <= idx < len(siblings) - 1 else None

    completed = bool(db.scalar(
        select(LessonProgress.completed).where(LessonProgress.user_id == user.id, LessonProgress.lesson_id == lesson.id)
    ))

    materials_out = []
    for m in lesson.materials:
        url = m.url
        if m.material_type.value == "file" and m.file_id:
            # View-only files open in the browser; downloadable ones download (SECURITY.md B4).
            disposition = "attachment" if m.is_downloadable else "inline"
            result = files_svc.signed_url(db, m.file_id, expires_in=300, disposition=disposition)
            url = result[0] if result else None
        materials_out.append(StudentMaterialOut(id=m.id, title=m.title, material_type=m.material_type.value, url=url, is_downloadable=m.is_downloadable))

    return LessonDetailOut(
        id=lesson.id, title=lesson.title, description=lesson.description, course_id=course.id, course_title=course.title,
        recording=video_svc.playback(lesson.recording_url, open_url=_recording_open_url(lesson.id)), materials=materials_out,
        prev_id=prev_id, next_id=next_id, completed=completed, quiz_exam_id=_lesson_quiz_id(db, user, course.academy_id, lesson.id),
    )


def _lesson_quiz_id(db: Session, user: User, academy_id: int, lesson_id: int) -> int | None:
    """The newest basic quiz this student may open right now that has questions on this lesson
    (exam questions keep their bank lesson tag). Mocks and practice quizzes are not lesson quizzes."""
    from app.models.exams import ExamKind, ExamQuestion
    from app.services.access import load_student_access
    from app.services.student_exams import eligible_exams

    access = load_student_access(db, user)
    if not access.subscription_ok:
        return None
    now = utcnow()
    exams = {
        e.id: e for e in eligible_exams(db, academy_id, user, access)
        if e.kind == ExamKind.basic and (e.starts_at is None or e.starts_at <= now) and (e.ends_at is None or e.ends_at >= now)
    }
    if not exams:
        return None
    with_lesson = db.scalars(
        select(ExamQuestion.exam_id).where(ExamQuestion.exam_id.in_(exams), ExamQuestion.lesson_id == lesson_id).distinct()
    ).all()
    newest = max(with_lesson, key=lambda i: (exams[i].published_at or exams[i].created_at, i), default=None)
    return newest


def update_progress(db: Session, user: User, lesson_id: int, completed: bool, request: Request | None) -> ProgressUpdateOut:
    lesson, course = _student_lesson(db, user, lesson_id)

    progress = db.scalar(select(LessonProgress).where(LessonProgress.user_id == user.id, LessonProgress.lesson_id == lesson_id))
    if not progress:
        progress = LessonProgress(user_id=user.id, lesson_id=lesson_id)
        db.add(progress)
    progress.completed = completed
    progress.completed_at = utcnow() if completed else None

    record_audit(db, academy_id=course.academy_id, actor=user, action="lesson.progress", entity_type="lesson", entity_id=str(lesson_id), summary={"completed": completed}, request=request)
    db.commit()
    return ProgressUpdateOut(completed=completed)


def material_download_url(db: Session, user: User, material_id: int) -> str:
    material = db.get(LessonMaterial, material_id)
    if not material or material.material_type.value != "file" or not material.file_id:
        raise NotFoundError(code="MATERIAL_NOT_FOUND", message="المرفق غير موجود")
    _student_lesson(db, user, material.lesson_id)
    disposition = "attachment" if material.is_downloadable else "inline"
    result = files_svc.signed_url(db, material.file_id, expires_in=300, disposition=disposition)
    if not result:
        raise NotFoundError(code="FILE_NOT_FOUND", message="الملف غير موجود")
    return result[0]


def recording_redirect_url(db: Session, user: User, lesson_id: int, request: Request | None) -> str:
    """The stored link of a recording that can't be embedded (Zoom cloud recording, other host),
    only for a student who may watch the lesson, and audited (SECURITY.md B4)."""
    lesson, course = _student_lesson(db, user, lesson_id)
    if not lesson.recording_url:
        raise NotFoundError(code="RECORDING_NOT_FOUND", message="لا يوجد تسجيل لهذا الدرس")
    record_audit(db, academy_id=course.academy_id, actor=user, action="lesson.recording_open", entity_type="lesson", entity_id=str(lesson.id), request=request)
    db.commit()
    return lesson.recording_url
