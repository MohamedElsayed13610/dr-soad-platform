"""Admin course/section/lesson/material CRUD (ARCHITECTURE.md §5.3, §3 delete flows)."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import ConflictError, NotFoundError
from app.models.courses import Course, Lesson, LessonMaterial, MaterialType, Section
from app.models.files import FilePurpose
from app.models.groups import GroupCourseEnrollment, GroupMembership
from app.models.identity import StudentProfile, User, UserRole
from app.services import files as files_svc
from app.services import lesson_video
from app.services.access import subscription_ok_clause
from app.schemas.courses import (
    AdminCourseDetail,
    AdminLessonOut,
    AdminMaterialOut,
    AdminSectionOut,
    LessonIn,
    LessonPatch,
    MaterialIn,
    MaterialPatch,
    SectionIn,
)


# ------------------------------------------------------------------------------- audience ----

def course_student_ids(db: Session, course_id: int) -> set[int]:
    """Group grants (SPEC §16 D2), not expired, restricted to active students whose subscription
    currently allows access (services/access.py's subscription_ok_clause) — batched for a single
    course (student counts, roster), not the per-student accessible_course_ids() check."""
    return course_student_ids_many(db, {course_id}).get(course_id, set())


def course_student_ids_many(db: Session, course_ids: set[int]) -> dict[int, set[int]]:
    """course_student_ids for several courses in one query (the admin live list, PHASE-R R6)."""
    if not course_ids:
        return {}
    rows = db.execute(
        select(GroupCourseEnrollment.course_id, GroupMembership.user_id)
        .join(User, User.id == GroupMembership.user_id)
        .join(StudentProfile, StudentProfile.user_id == User.id)
        .join(GroupCourseEnrollment, GroupCourseEnrollment.group_id == GroupMembership.group_id)
        .where(
            GroupCourseEnrollment.course_id.in_(course_ids),
            (GroupCourseEnrollment.expires_at.is_(None)) | (GroupCourseEnrollment.expires_at > func.now()),
            User.role == UserRole.student,
            User.is_active.is_(True),
            subscription_ok_clause(),
        )
    ).all()
    out: dict[int, set[int]] = {cid: set() for cid in course_ids}
    for cid, uid in rows:
        out[cid].add(uid)
    return out


# --------------------------------------------------------------------------------- listing ----



def _detail(db: Session, course: Course) -> AdminCourseDetail:
    # populate_existing=True is required here: every builder mutation (add_section, add_lesson,
    # add_material, ...) calls this again on the same request-scoped session right after writing,
    # and with expire_on_commit=False a plain selectinload silently keeps whatever it loaded the
    # *first* time it saw this Course/Section in the identity map — so a second lesson added in
    # the same request would come back missing from the response without this.
    course = db.scalar(
        select(Course).where(Course.id == course.id)
        .options(selectinload(Course.sections).selectinload(Section.lessons).selectinload(Lesson.materials))
        .execution_options(populate_existing=True)
    )
    lesson_count = sum(len(s.lessons) for s in course.sections)
    cover_url = None
    if course.cover_file_id:
        result = files_svc.signed_url(db, course.cover_file_id, expires_in=3600)
        cover_url = result[0] if result else None
    return AdminCourseDetail(
        id=course.id, title=course.title, subtitle=course.subtitle, description=course.description,
        track=course.track.value, stage=course.stage.value, accent=course.accent.value,
        cover_file_id=course.cover_file_id, cover_url=cover_url, is_published=course.is_published,
        student_count=len(course_student_ids(db, course.id)), lesson_count=lesson_count,
        sections=[
            AdminSectionOut(
                id=s.id, title=s.title, position=s.position,
                lessons=[
                    AdminLessonOut(
                        id=lesson.id, title=lesson.title, description=lesson.description,
                        duration_minutes=lesson.duration_minutes, recording_url=lesson.recording_url,
                        position=lesson.position, video=lesson_video.admin_video(lesson),
                        materials=[
                            AdminMaterialOut(id=m.id, title=m.title, material_type=m.material_type.value, url=m.url, file_id=m.file_id, is_downloadable=m.is_downloadable, position=m.position)
                            for m in lesson.materials
                        ],
                    )
                    for lesson in s.lessons
                ],
            )
            for s in course.sections
        ],
    )


def get_course_or_404(db: Session, academy_id: int, course_id: int) -> Course:
    course = db.scalar(select(Course).where(Course.id == course_id, Course.academy_id == academy_id))
    if not course:
        raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة")
    return course


def course_detail(db: Session, course: Course) -> AdminCourseDetail:
    return _detail(db, course)


# ----------------------------------------------------------------------------- sections ----

def add_section(db: Session, course: Course, payload: SectionIn) -> None:
    position = (db.scalar(select(func.max(Section.position)).where(Section.course_id == course.id)) or 0) + 1
    db.add(Section(course_id=course.id, title=payload.title.strip(), position=position))
    db.commit()


def get_section_or_404(db: Session, section_id: int) -> Section:
    section = db.get(Section, section_id)
    if not section:
        raise NotFoundError(code="SECTION_NOT_FOUND", message="الوحدة دي مش موجودة")
    return section


def update_section(db: Session, section: Section, payload: SectionIn) -> None:
    section.title = payload.title.strip()
    db.commit()


def delete_section(db: Session, section: Section) -> None:
    db.delete(section)
    db.commit()


def reorder_sections(db: Session, course: Course, ids: list[int]) -> None:
    sections = {s.id: s for s in db.scalars(select(Section).where(Section.course_id == course.id)).all()}
    if set(ids) != set(sections):
        raise ConflictError(code="ORDER_MISMATCH", message="قائمة الترتيب لا تطابق الفصول الحالية")
    for position, section_id in enumerate(ids, start=1):
        sections[section_id].position = position
    db.commit()


# ------------------------------------------------------------------------------- lessons ----

def add_lesson(db: Session, section: Section, payload: LessonIn) -> None:
    position = (db.scalar(select(func.max(Lesson.position)).where(Lesson.section_id == section.id)) or 0) + 1
    lesson = Lesson(
        section_id=section.id, title=payload.title.strip(), description=payload.description.strip(),
        duration_minutes=payload.duration_minutes, recording_url=(payload.recording_url or "").strip() or None,
        position=position,
    )
    if payload.zoom is not None:
        lesson_video.link_recording(lesson, payload.zoom.meeting_uuid, payload.zoom.file_id)
    db.add(lesson)
    db.commit()


def get_lesson_or_404(db: Session, lesson_id: int) -> Lesson:
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise NotFoundError(code="LESSON_NOT_FOUND", message="الدرس ده مش موجود")
    return lesson


def update_lesson(db: Session, lesson: Lesson, payload: LessonPatch) -> None:
    data = payload.model_dump(exclude_unset=True)
    if "title" in data and data["title"] is not None:
        lesson.title = data["title"].strip()
    if "description" in data and data["description"] is not None:
        lesson.description = data["description"].strip()
    if "duration_minutes" in data and data["duration_minutes"] is not None:
        lesson.duration_minutes = data["duration_minutes"]
    if payload.zoom is not None:
        lesson_video.link_recording(lesson, payload.zoom.meeting_uuid, payload.zoom.file_id)
    elif "recording_url" in data:
        lesson.recording_url = (data["recording_url"] or "").strip() or None
        lesson_video.unlink_recording(lesson)
    db.commit()


def delete_lesson(db: Session, lesson: Lesson) -> None:
    db.delete(lesson)
    db.commit()


def reorder_lessons(db: Session, section: Section, ids: list[int]) -> None:
    lessons = {l.id: l for l in db.scalars(select(Lesson).where(Lesson.section_id == section.id)).all()}
    if set(ids) != set(lessons):
        raise ConflictError(code="ORDER_MISMATCH", message="قائمة الترتيب لا تطابق الدروس الحالية")
    for position, lesson_id in enumerate(ids, start=1):
        lessons[lesson_id].position = position
    db.commit()


# ----------------------------------------------------------------------------- materials ----

def add_material(db: Session, lesson: Lesson, payload: MaterialIn) -> None:
    if bool(payload.url) == bool(payload.file_id):
        raise ConflictError(code="MATERIAL_SOURCE_INVALID", message="حدد رابط خارجي أو ملف مرفوع، وليس الاثنين معًا")
    if payload.file_id:
        academy_id = db.scalar(select(Course.academy_id).join(Section, Section.course_id == Course.id).where(Section.id == lesson.section_id))
        files_svc.require_file(db, academy_id, payload.file_id, FilePurpose.material_pdf)
    position = (db.scalar(select(func.max(LessonMaterial.position)).where(LessonMaterial.lesson_id == lesson.id)) or 0) + 1
    db.add(LessonMaterial(
        lesson_id=lesson.id, title=payload.title.strip(), material_type=MaterialType(payload.material_type),
        url=payload.url, file_id=payload.file_id, is_downloadable=payload.is_downloadable, position=position,
    ))
    db.commit()


def get_material_or_404(db: Session, material_id: int) -> LessonMaterial:
    material = db.get(LessonMaterial, material_id)
    if not material:
        raise NotFoundError(code="MATERIAL_NOT_FOUND", message="المرفق ده مش موجود")
    return material


def update_material(db: Session, material: LessonMaterial, payload: MaterialPatch) -> None:
    data = payload.model_dump(exclude_unset=True)
    if "title" in data and data["title"] is not None:
        material.title = data["title"].strip()
    if "is_downloadable" in data and data["is_downloadable"] is not None:
        material.is_downloadable = data["is_downloadable"]
    db.commit()


def delete_material(db: Session, material: LessonMaterial) -> None:
    db.delete(material)
    db.commit()


def reorder_materials(db: Session, lesson: Lesson, ids: list[int]) -> None:
    materials = {m.id: m for m in db.scalars(select(LessonMaterial).where(LessonMaterial.lesson_id == lesson.id)).all()}
    if set(ids) != set(materials):
        raise ConflictError(code="ORDER_MISMATCH", message="قائمة الترتيب لا تطابق المرفقات الحالية")
    for position, material_id in enumerate(ids, start=1):
        materials[material_id].position = position
    db.commit()
