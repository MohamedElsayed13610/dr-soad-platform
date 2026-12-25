"""Student-facing lesson reads: the «الدروس» notebooks, the video-only lesson page, and the watch
heartbeat (SPEC §16 D5/D6, Phase R2). Access (subscription + the group's stage grants) is checked
on every call via services/access.py — this module never trusts a lesson/course id without
re-checking who's asking. Watched / complete comes from lesson_watch (services/lesson_watch.py).
"""

from __future__ import annotations

from fastapi import Request
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.errors import NotFoundError
from app.models.courses import Course, Lesson, LessonMaterial, LessonWatch, Section
from app.models.files import File
from app.models.identity import StudentProfile, User, UserRole
from app.services import points as points_svc
from app.services import files as files_svc
from app.services import video as video_svc
from app.services import lesson_watch as watch_svc
from app.services.access import StudentAccess, accessible_course_ids, course_grants, has_course_access, subscription_allows_access
from app.services.audit import record_audit
from app.services.lesson_scope import lesson_has_video, watched
from app.schemas.courses import (
    CourseCard,
    CourseDetailOut,
    LessonCardOut,
    LessonDetailOut,
    MyLessonsOut,
    RecordingOut,
    StudentLessonSummary,
    StudentMaterialOut,
    StudentSectionOut,
    WatchOut,
    WatchPingIn,
)


def course_progress_percent(db: Session, user_id: int, course_id: int) -> int:
    lesson_ids = db.scalars(
        select(Lesson.id).join(Section, Section.id == Lesson.section_id).where(Section.course_id == course_id)
    ).all()
    if not lesson_ids:
        return 0
    completed = db.scalar(
        select(func.count()).select_from(LessonWatch).join(Lesson, Lesson.id == LessonWatch.lesson_id)
        .where(LessonWatch.user_id == user_id, LessonWatch.lesson_id.in_(lesson_ids), watched())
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
        select(Section.course_id, func.count(LessonWatch.id)).select_from(LessonWatch)
        .join(Lesson, Lesson.id == LessonWatch.lesson_id).join(Section, Section.id == Lesson.section_id)
        .where(LessonWatch.user_id == user.id, watched(), Section.course_id.in_(visible_ids))
        .group_by(Section.course_id)
    ).all())

    return [_course_card(db, user.id, c, int(lesson_counts.get(c.id, 0) or 0), int(completed_counts.get(c.id, 0) or 0)) for c in courses]


def course_detail(db: Session, user: User, course_id: int) -> CourseDetailOut:
    profile = db.get(StudentProfile, user.id)
    if not has_course_access(db, user, profile, course_id):
        raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة أو مش متاحة ليك")
    course = db.scalar(
        select(Course).where(Course.id == course_id, Course.is_published.is_(True))
        .options(selectinload(Course.sections).selectinload(Section.lessons).selectinload(Lesson.materials))
    )
    if not course:
        raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة أو مش متاحة ليك")

    lesson_ids = [lesson.id for s in course.sections for lesson in s.lessons]
    completed_ids: set[int] = set()
    if lesson_ids:
        completed_ids = set(db.scalars(
            select(LessonWatch.lesson_id).join(Lesson, Lesson.id == LessonWatch.lesson_id)
            .where(LessonWatch.user_id == user.id, LessonWatch.lesson_id.in_(lesson_ids), watched())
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
                        completed=lesson.id in completed_ids,
                        has_recording=lesson_has_video(lesson), materials_count=len(lesson.materials),
                    )
                    for lesson in s.lessons
                ],
            )
            for s in course.sections
        ],
    )


def _card(lesson: Lesson, unit: str, number: int, watch: LessonWatch | None, counts: bool, paid: int = 0) -> LessonCardOut:
    # Foundation rule 1.3.7: with no video there is nothing to have watched, whatever an old row says.
    video = lesson_has_video(lesson)
    if not video:
        watch = None
    done = bool(watch and watch.first_completed_at)
    duration = watch_svc.effective_duration(watch, lesson.duration_minutes) if watch else 0.0
    reached = watch.max_position_s if watch else 0.0
    state = "done" if done else ("mid" if reached > 0 else "new")
    percent = 100 if done else (min(99, round(100 * reached / duration)) if duration else 0)
    return LessonCardOut(
        id=lesson.id, number=number, title=lesson.title, unit=unit, duration_minutes=lesson.duration_minutes,
        state=state, position_s=round(watch.last_position_s, 1) if watch and state == "mid" else 0.0,
        percent=percent, counts=counts, has_video=video, paid=paid,
    )


def my_lessons(db: Session, user: User) -> MyLessonsOut:
    """The «الدروس» page: the lessons of the student's own stage, then (Advanced) the Basics lessons as
    «مراجعة» (D5). Numbered from 1 in each list, in the admin's unit/lesson order."""
    profile = db.get(StudentProfile, user.id)
    if not subscription_allows_access(user, profile):
        return MyLessonsOut(lessons=[], review=[], seen=0, total=0)
    grants = course_grants(db, user.id)
    if not grants:
        return MyLessonsOut(lessons=[], review=[], seen=0, total=0)
    courses = db.scalars(
        select(Course).where(Course.id.in_(grants), Course.is_published.is_(True))
        .options(selectinload(Course.sections).selectinload(Section.lessons))
    ).unique().all()
    courses = sorted(courses, key=lambda c: (grants[c.id], c.id))  # own stage first, review last
    lesson_ids = [lesson.id for c in courses for sec in c.sections for lesson in sec.lessons]
    watches = {
        w.lesson_id: w for w in db.scalars(select(LessonWatch).where(LessonWatch.user_id == user.id, LessonWatch.lesson_id.in_(lesson_ids))).all()
    } if lesson_ids else {}
    paid = points_svc.paid_for_lessons(db, user.id, lesson_ids)

    own: list[LessonCardOut] = []
    review: list[LessonCardOut] = []
    for course in courses:
        is_review = grants[course.id]
        target = review if is_review else own
        for sec in sorted(course.sections, key=lambda x: (x.position, x.id)):
            for lesson in sorted(sec.lessons, key=lambda x: (x.position, x.id)):
                counts = watch_svc.tracking_for(lesson, is_review=is_review).counts
                target.append(_card(lesson, sec.title, len(target) + 1, watches.get(lesson.id), counts, paid.get(lesson.id, 0)))
    return MyLessonsOut(
        lessons=own, review=review, seen=sum(1 for c in own if c.state == "done"), total=len(own),
        lesson_points=points_svc.values(db, user.academy_id).lesson,
    )


def next_lesson(db: Session, user: User, access: StudentAccess) -> tuple[LessonCardOut | None, int, int]:
    """The home's «كمّل» (PHASE-R R6): the first lesson of her own stage she hasn't finished and can
    watch (it has a video), in the «الدروس» order, with how many of them she has seen. One query on
    top of the loaded access."""
    own = sorted(access.course_ids - access.review_course_ids) if access.subscription_ok else []
    if not own:
        return None, 0, 0
    rows = db.execute(
        select(Lesson, Section.title, LessonWatch)
        .join(Section, Section.id == Lesson.section_id)
        .join(Course, Course.id == Section.course_id)
        .outerjoin(LessonWatch, and_(LessonWatch.lesson_id == Lesson.id, LessonWatch.user_id == user.id))
        .where(Section.course_id.in_(own), Course.is_published.is_(True))
        .order_by(Course.id, Section.position, Section.id, Lesson.position, Lesson.id)
    ).all()
    upcoming: LessonCardOut | None = None
    seen = 0
    for number, (lesson, unit, watch) in enumerate(rows, start=1):
        if not lesson_has_video(lesson):
            continue
        if watch is not None and watch.first_completed_at:
            seen += 1
        elif upcoming is None:
            upcoming = _card(lesson, unit, number, watch, counts=True)
    return upcoming, seen, len(rows)


def _student_lesson(db: Session, user: User, lesson_id: int) -> tuple[Lesson, Course, bool]:
    """The lesson, if this student may see it: it exists, its course is published, and the student
    has access (group + subscription). Also whether it is review for them (D5). Same 404 otherwise,
    so ids can't be probed."""
    lesson = db.get(Lesson, lesson_id)
    section = db.get(Section, lesson.section_id) if lesson else None
    course = db.get(Course, section.course_id) if section else None
    not_found = NotFoundError(code="LESSON_NOT_FOUND", message="الدرس ده مش موجود أو مش متاح ليك")
    if lesson is None or course is None or not course.is_published:
        raise not_found
    if user.role == UserRole.admin:
        return lesson, course, False
    profile = db.get(StudentProfile, user.id)
    grants = course_grants(db, user.id) if subscription_allows_access(user, profile) else {}
    if course.id not in grants:
        raise not_found
    return lesson, course, grants[course.id]


def _recording_open_url(lesson_id: int) -> str:
    return f"{settings.api_prefix}/me/lessons/{lesson_id}/recording"


def _recording(lesson: Lesson) -> RecordingOut | None:
    if lesson.zoom_file_id:  # our own player; its source comes from /playback
        return RecordingOut(kind="stream", embed_url=None, open_url=None, missing=lesson.zoom_missing_at is not None)
    return video_svc.playback(lesson.recording_url, open_url=_recording_open_url(lesson.id))


def lesson_detail(db: Session, user: User, lesson_id: int) -> LessonDetailOut:
    lesson, course, is_review = _student_lesson(db, user, lesson_id)

    siblings = db.scalars(
        select(Lesson.id).join(Section, Section.id == Lesson.section_id)
        .where(Section.course_id == course.id).order_by(Section.position, Section.id, Lesson.position, Lesson.id)
    ).all()
    idx = siblings.index(lesson.id) if lesson.id in siblings else -1
    prev_id = siblings[idx - 1] if idx > 0 else None
    next_id = siblings[idx + 1] if 0 <= idx < len(siblings) - 1 else None

    watch = db.scalar(select(LessonWatch).where(LessonWatch.user_id == user.id, LessonWatch.lesson_id == lesson.id))
    tracking = watch_svc.tracking_for(lesson, is_review=is_review)

    materials_out = []
    for m in lesson.materials:
        url = m.url
        if m.material_type.value == "file" and m.file_id:
            # View-only files open in the browser; downloadable ones download (SECURITY.md B4).
            disposition = "attachment" if m.is_downloadable else "inline"
            result = files_svc.signed_url(db, m.file_id, expires_in=300, disposition=disposition)
            url = result[0] if result else None
        materials_out.append(StudentMaterialOut(id=m.id, title=m.title, material_type=m.material_type.value, url=url, is_downloadable=m.is_downloadable))

    # No quiz button (D7: exams live only in «الامتحانات»).
    return LessonDetailOut(
        id=lesson.id, title=lesson.title, description=lesson.description, course_id=course.id, course_title=course.title,
        recording=_recording(lesson), materials=materials_out,
        prev_id=prev_id, next_id=next_id, number=idx + 1, is_review=is_review, duration_minutes=lesson.duration_minutes,
        watch=watch_svc.watch_out(watch, lesson, tracking), lesson_points=points_svc.values(db, course.academy_id).lesson,
        paid=points_svc.paid_for_lessons(db, user.id, [lesson.id]).get(lesson.id, 0),
    )


def playable_lesson(db: Session, user: User, lesson_id: int) -> Lesson:
    """The lesson, access-checked the same way as its page (review lessons play too)."""
    return _student_lesson(db, user, lesson_id)[0]


def watch_ping(db: Session, user: User, lesson_id: int, payload: WatchPingIn) -> WatchOut:
    lesson, course, is_review = _student_lesson(db, user, lesson_id)
    tracking = watch_svc.tracking_for(lesson, is_review=is_review)
    return watch_svc.ping(db, user.id, lesson, tracking, position_s=payload.position_s, duration_s=payload.duration_s, academy_id=course.academy_id)


def material_download_url(db: Session, user: User, material_id: int) -> str:
    material = db.get(LessonMaterial, material_id)
    if not material or material.material_type.value != "file" or not material.file_id:
        raise NotFoundError(code="MATERIAL_NOT_FOUND", message="المرفق ده مش موجود")
    _student_lesson(db, user, material.lesson_id)
    disposition = "attachment" if material.is_downloadable else "inline"
    files_svc.require_storage()
    result = files_svc.signed_url(db, material.file_id, expires_in=300, disposition=disposition)
    if not result:
        raise NotFoundError(code="FILE_NOT_FOUND", message="الملف ده مش موجود")
    return result[0]


def recording_redirect_url(db: Session, user: User, lesson_id: int, request: Request | None) -> str:
    """The stored link of a recording that can't be embedded (Zoom cloud recording, other host),
    only for a student who may watch the lesson, and audited (SECURITY.md B4). Since R2 only Zoom
    links not yet matched to a recording (and other hosts) take this path; it never completes."""
    lesson, course, _ = _student_lesson(db, user, lesson_id)
    if not lesson.recording_url:
        raise NotFoundError(code="RECORDING_NOT_FOUND", message="الدرس ده ملوش تسجيل")
    record_audit(db, academy_id=course.academy_id, actor=user, action="lesson.recording_open", entity_type="lesson", entity_id=str(lesson.id), request=request)
    db.commit()
    return lesson.recording_url
