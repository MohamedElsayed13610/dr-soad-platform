from __future__ import annotations

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.core.search import normalize_search_text
from app.models.courses import Course, CourseStage, CourseTrack
from app.models.exams import Exam
from app.models.groups import GroupCourseEnrollment, GroupMembership, StudentGroup
from app.models.identity import GradeLevel, StudentProfile, User, UserRole
from app.models.live import LiveSession
from app.services.audit import record_audit
from app.schemas.common import Page
from app.schemas.groups import GroupCourseOut, GroupCreate, GroupIn, GroupOut, GroupStandingsOut, MoveStudentsIn, MoveStudentsOut, StandingRow
from app.services import group_points, group_stats, stages


def _to_outs(db: Session, groups: list[StudentGroup]) -> list[GroupOut]:
    """Member counts and courses for many groups in two queries, not two per group (P-SEC)."""
    ids = [g.id for g in groups]
    if not ids:
        return []
    counts = dict(db.execute(
        select(GroupMembership.group_id, func.count()).where(GroupMembership.group_id.in_(ids)).group_by(GroupMembership.group_id)
    ).all())
    courses: dict[int, list[GroupCourseOut]] = {}
    for enrollment, title in db.execute(
        select(GroupCourseEnrollment, Course.title)
        .join(Course, Course.id == GroupCourseEnrollment.course_id)
        .where(GroupCourseEnrollment.group_id.in_(ids))
        .order_by(GroupCourseEnrollment.id)
    ).all():
        courses.setdefault(enrollment.group_id, []).append(GroupCourseOut(id=enrollment.course_id, title=title, expires_at=enrollment.expires_at, is_review=enrollment.is_review))
    current = {c.id: c for c in db.scalars(select(Course).where(Course.id.in_({g.course_id for g in groups if g.course_id}))).all()}
    out = []
    for g in groups:
        course = current.get(g.course_id) if g.course_id else None
        out.append(GroupOut(
            id=g.id, name=g.name, description=g.description, members_count=counts.get(g.id, 0), courses=courses.get(g.id, []),
            course_id=course.id if course else None, course_title=course.title if course else None,
            track=course.track.value if course else None, stage=course.stage.value if course else None,
            schedule_text=g.schedule_text or "", color_key=g.color_key,
        ))
    return out


def _to_out(db: Session, group: StudentGroup) -> GroupOut:
    return _to_outs(db, [group])[0]


def list_groups(db: Session, academy_id: int, q: str | None, page: int, page_size: int) -> Page[GroupOut]:
    stmt = select(StudentGroup).where(StudentGroup.academy_id == academy_id)
    if q:
        stmt = stmt.where(StudentGroup.name_search.ilike(f"%{normalize_search_text(q)}%"))
    total = db.scalar(select(func.count()).select_from(stmt.with_only_columns(StudentGroup.id).subquery())) or 0
    stmt = stmt.order_by(StudentGroup.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    groups = db.scalars(stmt).all()
    return Page[GroupOut](items=_to_outs(db, list(groups)), total=total, page=page, page_size=page_size)


def get_group_or_404(db: Session, academy_id: int, group_id: int) -> StudentGroup:
    group = db.scalar(select(StudentGroup).where(StudentGroup.id == group_id, StudentGroup.academy_id == academy_id))
    if not group:
        raise NotFoundError(code="GROUP_NOT_FOUND", message="المجموعة غير موجودة")
    return group


def group_detail(db: Session, group: StudentGroup) -> GroupOut:
    return _to_out(db, group)


COLOR_KEYS = 8


def next_color_key(db: Session, academy_id: int) -> int:
    """Round-robin (PHASE-R R5.2): the colour after the newest group's, so neighbours differ."""
    last = db.scalar(select(StudentGroup.color_key).where(StudentGroup.academy_id == academy_id).order_by(StudentGroup.id.desc()).limit(1))
    return 0 if last is None else (last + 1) % COLOR_KEYS


def _new_group(db: Session, academy_id: int, payload: GroupCreate, actor: User, request: Request | None) -> StudentGroup:
    """Create and audit a group with its stage (SPEC §16 D3). The caller commits."""
    stages.check_stage(db, academy_id, CourseTrack(payload.track), CourseStage(payload.stage))
    name = payload.name.strip()
    if db.scalar(select(StudentGroup.id).where(StudentGroup.academy_id == academy_id, func.lower(StudentGroup.name) == name.lower())):
        raise ConflictError(code="GROUP_NAME_TAKEN", message="اسم المجموعة مستخدم بالفعل")
    group = StudentGroup(
        academy_id=academy_id, name=name, name_search=normalize_search_text(name), description=payload.description.strip(),
        schedule_text=payload.schedule_text.strip(),
        color_key=payload.color_key if payload.color_key is not None else next_color_key(db, academy_id),
    )
    db.add(group)
    db.flush()
    stages.set_group_stage(db, academy_id, group, CourseTrack(payload.track), CourseStage(payload.stage), actor)
    record_audit(
        db, academy_id=academy_id, actor=actor, action="group.create", entity_type="group", entity_id=str(group.id),
        summary={"name": name, "track": payload.track, "stage": payload.stage}, request=request,
    )
    return group


def create_group(db: Session, academy_id: int, payload: GroupCreate, actor: User, request: Request | None) -> GroupOut:
    group = _new_group(db, academy_id, payload, actor, request)
    db.commit()
    return _to_out(db, group)


def update_group(db: Session, academy_id: int, group: StudentGroup, payload: GroupIn, actor: User, request: Request | None) -> GroupOut:
    name = payload.name.strip()
    if name.lower() != group.name.lower() and db.scalar(select(StudentGroup.id).where(StudentGroup.academy_id == academy_id, func.lower(StudentGroup.name) == name.lower())):
        raise ConflictError(code="GROUP_NAME_TAKEN", message="اسم المجموعة مستخدم بالفعل")
    group.name = name
    group.name_search = normalize_search_text(name)
    # PATCH: fields the client left out keep their value (the settings page edits name +
    # description, the groups screen name + course + schedule).
    sent = payload.model_fields_set
    if "description" in sent:
        group.description = payload.description.strip()
    if "schedule_text" in sent:
        group.schedule_text = payload.schedule_text.strip()
    if "color_key" in sent and payload.color_key is not None:
        group.color_key = payload.color_key
    # The stage is changed, never cleared: leaving track + stage out keeps it.
    summary = {}
    if payload.track and payload.stage:
        stages.set_group_stage(db, academy_id, group, CourseTrack(payload.track), CourseStage(payload.stage), actor)
        summary = {"track": payload.track, "stage": payload.stage}
    record_audit(db, academy_id=academy_id, actor=actor, action="group.update", entity_type="group", entity_id=str(group.id), summary=summary, request=request)
    db.commit()
    return _to_out(db, group)


def delete_group(db: Session, academy_id: int, group: StudentGroup, actor: User, request: Request | None) -> None:
    sessions = db.scalars(select(LiveSession.title).where(LiveSession.group_id == group.id)).all()
    exams = db.scalars(select(Exam.title).where(Exam.group_id == group.id)).all()
    if sessions or exams:
        raise ConflictError(
            code="GROUP_IN_USE",
            message="لا يمكن حذف المجموعة لأنها مرتبطة بحصص أو امتحانات",
            details={"live_sessions": list(sessions), "exams": list(exams)},
        )
    record_audit(db, academy_id=academy_id, actor=actor, action="group.delete", entity_type="group", entity_id=str(group.id), summary={"name": group.name}, request=request)
    db.delete(group)
    db.commit()


def add_members(db: Session, academy_id: int, group: StudentGroup, student_ids: list[int], actor: User, request: Request | None) -> int:
    valid_ids = set(db.scalars(select(User.id).where(User.id.in_(student_ids), User.academy_id == academy_id, User.role == UserRole.student)).all())
    # One group per student: students in another group move here, with their points.
    added = sum(group_points.place_in_group(db, uid, group, actor) for uid in sorted(valid_ids))
    record_audit(db, academy_id=academy_id, actor=actor, action="group.add_members", entity_type="group", entity_id=str(group.id), summary={"added": added}, request=request)
    db.commit()
    return added


def remove_member(db: Session, academy_id: int, group: StudentGroup, student_id: int, actor: User, request: Request | None) -> None:
    if not group_points.remove_from_group(db, group, student_id):
        raise NotFoundError(code="MEMBERSHIP_NOT_FOUND", message="الطالب غير موجود في المجموعة")
    record_audit(db, academy_id=academy_id, actor=actor, action="group.remove_member", entity_type="group", entity_id=str(group.id), summary={"student_id": student_id}, request=request)
    db.commit()


def add_by_grade(db: Session, academy_id: int, group: StudentGroup, grade_level: str, dry_run: bool, actor: User, request: Request | None) -> int:
    student_ids = set(db.scalars(
        select(User.id).join(StudentProfile, StudentProfile.user_id == User.id)
        .where(User.academy_id == academy_id, User.role == UserRole.student, StudentProfile.grade_level == GradeLevel(grade_level))
    ).all())
    # Only students without a group: a whole grade is never moved out of other groups in one click.
    grouped = set(db.scalars(select(GroupMembership.user_id).where(GroupMembership.user_id.in_(student_ids))).all()) if student_ids else set()
    to_add = student_ids - grouped
    if dry_run:
        return len(to_add)
    for uid in sorted(to_add):
        group_points.place_in_group(db, uid, group, actor)
    record_audit(db, academy_id=academy_id, actor=actor, action="group.add_by_grade", entity_type="group", entity_id=str(group.id), summary={"grade_level": grade_level, "added": len(to_add)}, request=request)
    db.commit()
    return len(to_add)


def move_member(db: Session, academy_id: int, group: StudentGroup, student_id: int, to_group: StudentGroup, actor: User, request: Request | None) -> None:
    if not db.scalar(select(GroupMembership.id).where(GroupMembership.group_id == group.id, GroupMembership.user_id == student_id)):
        raise NotFoundError(code="MEMBERSHIP_NOT_FOUND", message="الطالب غير موجود في المجموعة")
    group_points.place_in_group(db, student_id, to_group, actor)
    record_audit(
        db, academy_id=academy_id, actor=actor, action="group.move_member", entity_type="user", entity_id=str(student_id),
        summary={"from_group": group.id, "to_group": to_group.id}, request=request,
    )
    db.commit()


def move_students(db: Session, academy_id: int, payload: MoveStudentsIn, actor: User, request: Request | None) -> MoveStudentsOut:
    """SPEC §16 D4 "انقليهم لجروب جديد": move students, with their points, to a group that exists or
    is created here. One transaction: a wrong student id moves nobody and creates nothing."""
    ids = set(payload.student_ids)
    valid = set(db.scalars(select(User.id).where(User.id.in_(ids), User.academy_id == academy_id, User.role == UserRole.student)).all())
    if missing := ids - valid:
        raise NotFoundError(code="STUDENT_NOT_FOUND", message="فيه طالب من اللي اخترتيهم مش موجود", details={"student_ids": sorted(missing)})
    new = payload.target.new_group
    if new is not None:
        group = _new_group(db, academy_id, GroupCreate(**new.model_dump()), actor, request)
    else:
        assert payload.target.group_id is not None
        group = get_group_or_404(db, academy_id, payload.target.group_id)
    moved = sum(group_points.place_in_group(db, uid, group, actor) for uid in sorted(ids))
    record_audit(
        db, academy_id=academy_id, actor=actor, action="group.move_students", entity_type="group", entity_id=str(group.id),
        summary={"student_ids": sorted(ids), "moved": moved, "new_group": new is not None}, request=request,
    )
    db.commit()
    return MoveStudentsOut(group=_to_out(db, group), moved=moved)


def standings(db: Session, group: StudentGroup) -> GroupStandingsOut:
    card = group_stats.group_cards(db, [group])[0]
    rows = group_points.group_standings(db, group)
    return GroupStandingsOut(group=card, members=[StandingRow(**vars(r)) for r in rows])
