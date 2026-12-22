"""The four stage courses (docs/dr-soad/SPEC.md §16 D1-D5).

Admins never see courses: they pick a track and a stage. Internally each (track, stage) pair is one
course that holds the stage's lessons and exams. It is found here, or created on first use.
More than one course for the same pair is never merged or guessed between: the owner decides
(QUESTIONS.md), and until then that stage can't be assigned (409 STAGE_DUPLICATED).
"""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError, ValidationAppError
from app.core.search import normalize_search_text
from app.models.courses import Course, CourseStage, CourseTrack, Lesson, Section
from app.models.groups import GroupCourseEnrollment, StudentGroup
from app.models.identity import User

STAGE_TITLES: dict[tuple[CourseTrack, CourseStage], str] = {
    (CourseTrack.est, CourseStage.basics): "EST Basics",
    (CourseTrack.est, CourseStage.advanced): "EST Advanced",
    (CourseTrack.sat, CourseStage.basics): "SAT Basics",
    (CourseTrack.sat, CourseStage.advanced): "SAT Advanced",
}
STAGE_LABELS = {CourseStage.basics: "بيزكس", CourseStage.advanced: "أدفانسد"}
# First key of the advisory lock, so two requests never create the same stage course twice.
_LOCK_SPACE = 7316


def stage_label(track: CourseTrack | str, stage: CourseStage | str) -> str:
    """"EST · بيزكس" -- how screens name a stage (never "كورس")."""
    return f"{CourseTrack(track).value.upper()} · {STAGE_LABELS[CourseStage(stage)]}"


def _duplicated(found: list[Course]) -> ConflictError:
    return ConflictError(
        code="STAGE_DUPLICATED", message="المرحلة دي متسجلة مرتين. لازم نختار واحدة الأول",
        details={"courses": [{"id": c.id, "title": c.title} for c in found]},
    )


def stage_course(db: Session, academy_id: int, track: CourseTrack, stage: CourseStage) -> Course:
    """The course of a stage, created if missing. The caller commits."""
    db.execute(select(func.pg_advisory_xact_lock(_LOCK_SPACE, academy_id)))
    found = list(db.scalars(
        select(Course).where(Course.academy_id == academy_id, Course.track == track, Course.stage == stage).order_by(Course.id)
    ).all())
    if len(found) > 1:
        raise _duplicated(found)
    if found:
        return found[0]
    title = STAGE_TITLES[(track, stage)]
    course = Course(academy_id=academy_id, title=title, title_search=normalize_search_text(title), track=track, stage=stage, is_published=True)
    db.add(course)
    db.flush()
    return course


@dataclass
class StageRow:
    track: CourseTrack
    stage: CourseStage
    course_id: int | None
    lessons_count: int
    duplicated: list[dict]


def all_stages(db: Session, academy_id: int) -> list[StageRow]:
    """The four stages in screen order, each with its course (made here when missing, so the admin
    lessons page always has four tabs). A duplicated stage is listed with its courses and no id."""
    rows = []
    for track in (CourseTrack.est, CourseTrack.sat):
        for stage in (CourseStage.basics, CourseStage.advanced):
            try:
                course = stage_course(db, academy_id, track, stage)
                rows.append(StageRow(track, stage, course.id, 0, []))
            except ConflictError as err:
                rows.append(StageRow(track, stage, None, 0, err.details["courses"]))
    db.commit()
    ids = [r.course_id for r in rows if r.course_id]
    counts = dict(db.execute(
        select(Section.course_id, func.count(Lesson.id)).join(Lesson, Lesson.section_id == Section.id)
        .where(Section.course_id.in_(ids)).group_by(Section.course_id)
    ).all()) if ids else {}
    for r in rows:
        r.lessons_count = counts.get(r.course_id, 0) if r.course_id else 0
    return rows


def resolve_course_id(db: Session, academy_id: int, track: str, stage: str) -> int:
    """For forms that pick a track + stage instead of a course (exams, live sessions)."""
    return stage_course(db, academy_id, CourseTrack(track), CourseStage(stage)).id


def check_stage(db: Session, academy_id: int, track: CourseTrack, stage: CourseStage) -> None:
    """Raise STAGE_DUPLICATED before anything is written for a group of this stage."""
    stage_course(db, academy_id, track, stage)
    if stage == CourseStage.advanced:
        stage_course(db, academy_id, track, CourseStage.basics)


def set_group_stage(db: Session, academy_id: int, group: StudentGroup, track: CourseTrack, stage: CourseStage, actor: User) -> None:
    """Make the group behave as (track, stage): its own stage course, plus the Basics lessons of the
    same track as review for an Advanced group (D5). Other grants are removed. The caller commits."""
    own = stage_course(db, academy_id, track, stage)
    wanted = {own: False}
    if stage == CourseStage.advanced:
        wanted[stage_course(db, academy_id, track, CourseStage.basics)] = True
    # Courses have no publish switch on screen any more (D1): a stage a group studies is visible.
    for course in wanted:
        course.is_published = True
    wanted = {course.id: is_review for course, is_review in wanted.items()}
    group.course_id = own.id
    db.execute(delete(GroupCourseEnrollment).where(GroupCourseEnrollment.group_id == group.id, GroupCourseEnrollment.course_id.not_in(wanted)))
    rows = {r.course_id: r for r in db.scalars(select(GroupCourseEnrollment).where(GroupCourseEnrollment.group_id == group.id))}
    for course_id, is_review in wanted.items():
        if row := rows.get(course_id):
            row.is_review = is_review
            row.expires_at = None
        else:
            db.add(GroupCourseEnrollment(group_id=group.id, course_id=course_id, is_review=is_review, granted_by=actor.id))
    db.flush()


def fill_course_id(db: Session, academy_id: int, payload, *, required: bool) -> None:
    """Exams and live sessions keep `course_id` internally (SPEC §16 R1.7). Their forms send a track
    + stage, or only a group (the group's stage); this sets `payload.course_id` from either."""
    track, stage = getattr(payload, "track", None), getattr(payload, "stage", None)
    if (track is None) != (stage is None):
        raise ValidationAppError(code="STAGE_INCOMPLETE", message="اختاري التراك والمرحلة")
    if track and stage:
        payload.course_id = resolve_course_id(db, academy_id, track, stage)
    elif payload.course_id is None and getattr(payload, "group_id", None):
        group = db.scalar(select(StudentGroup).where(StudentGroup.id == payload.group_id, StudentGroup.academy_id == academy_id))
        if group is None:
            raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")
        if group.course_id is None:
            raise ValidationAppError(code="GROUP_HAS_NO_STAGE", message="الجروب ده مالوش مرحلة. اختاريله التراك والمرحلة الأول")
        payload.course_id = group.course_id
    if required and payload.course_id is None:
        raise ValidationAppError(code="STAGE_REQUIRED", message="اختاري التراك والمرحلة أو الجروب")
