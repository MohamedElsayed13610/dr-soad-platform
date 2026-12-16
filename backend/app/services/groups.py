from __future__ import annotations

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError, ValidationAppError
from app.core.search import normalize_search_text
from app.models.courses import Course, CourseStage
from app.models.exams import Exam
from app.models.groups import GroupCourseEnrollment, GroupMembership, StudentGroup
from app.models.identity import GradeLevel, StudentProfile, User, UserRole
from app.models.live import LiveSession
from app.services.audit import record_audit
from app.schemas.common import Page
from app.schemas.groups import GroupCourseOut, GroupIn, GroupOut, GroupStandingsOut, StandingRow
from app.services import group_points, group_stats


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
        courses.setdefault(enrollment.group_id, []).append(GroupCourseOut(id=enrollment.course_id, title=title, expires_at=enrollment.expires_at))
    current = {c.id: c for c in db.scalars(select(Course).where(Course.id.in_({g.course_id for g in groups if g.course_id}))).all()}
    out = []
    for g in groups:
        course = current.get(g.course_id) if g.course_id else None
        out.append(GroupOut(
            id=g.id, name=g.name, description=g.description, members_count=counts.get(g.id, 0), courses=courses.get(g.id, []),
            course_id=course.id if course else None, course_title=course.title if course else None,
            track=course.track.value if course else None, stage=course.stage.value if course else None,
            schedule_text=g.schedule_text or "",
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


def create_group(db: Session, academy_id: int, payload: GroupIn, actor: User, request: Request | None) -> GroupOut:
    name = payload.name.strip()
    if db.scalar(select(StudentGroup.id).where(StudentGroup.academy_id == academy_id, func.lower(StudentGroup.name) == name.lower())):
        raise ConflictError(code="GROUP_NAME_TAKEN", message="اسم المجموعة مستخدم بالفعل")
    group = StudentGroup(
        academy_id=academy_id, name=name, name_search=normalize_search_text(name), description=payload.description.strip(),
        schedule_text=payload.schedule_text.strip(),
    )
    db.add(group)
    db.flush()
    if payload.course_id is not None:
        _set_course(db, academy_id, group, payload.course_id, actor)
    record_audit(db, academy_id=academy_id, actor=actor, action="group.create", entity_type="group", entity_id=str(group.id), summary={"name": name}, request=request)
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
    # A group's course is changed or promoted, never cleared: null keeps the current one.
    if payload.course_id is not None and payload.course_id != group.course_id:
        _set_course(db, academy_id, group, payload.course_id, actor)
    record_audit(db, academy_id=academy_id, actor=actor, action="group.update", entity_type="group", entity_id=str(group.id), request=request)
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


def assign_course(db: Session, academy_id: int, group: StudentGroup, course_id: int, expires_at, actor: User, request: Request | None) -> None:
    if not db.scalar(select(Course.id).where(Course.id == course_id, Course.academy_id == academy_id)):
        raise NotFoundError(code="COURSE_NOT_FOUND", message="الكورس غير موجود")
    row = db.scalar(select(GroupCourseEnrollment).where(GroupCourseEnrollment.group_id == group.id, GroupCourseEnrollment.course_id == course_id))
    if row:
        row.expires_at = expires_at
    else:
        db.add(GroupCourseEnrollment(group_id=group.id, course_id=course_id, expires_at=expires_at, granted_by=actor.id))
    record_audit(db, academy_id=academy_id, actor=actor, action="group.assign_course", entity_type="group", entity_id=str(group.id), summary={"course_id": course_id}, request=request)
    db.commit()


def remove_course(db: Session, academy_id: int, group: StudentGroup, course_id: int, actor: User, request: Request | None) -> None:
    row = db.scalar(select(GroupCourseEnrollment).where(GroupCourseEnrollment.group_id == group.id, GroupCourseEnrollment.course_id == course_id))
    if not row:
        raise NotFoundError(code="GROUP_COURSE_NOT_FOUND", message="الإسناد غير موجود")
    db.delete(row)
    record_audit(db, academy_id=academy_id, actor=actor, action="group.remove_course", entity_type="group", entity_id=str(group.id), summary={"course_id": course_id}, request=request)
    db.commit()


def _set_course(db: Session, academy_id: int, group: StudentGroup, course_id: int, actor: User) -> Course:
    """Make `course_id` the group's current course; its members get access through the group grant.
    Grants for earlier courses stay, so finished-stage lessons and results remain visible (SPEC §3)."""
    course = db.scalar(select(Course).where(Course.id == course_id, Course.academy_id == academy_id))
    if not course:
        raise NotFoundError(code="COURSE_NOT_FOUND", message="الكورس غير موجود")
    group.course_id = course.id
    if not db.scalar(select(GroupCourseEnrollment.id).where(GroupCourseEnrollment.group_id == group.id, GroupCourseEnrollment.course_id == course.id)):
        db.add(GroupCourseEnrollment(group_id=group.id, course_id=course.id, granted_by=actor.id))
    return course


def promote(db: Session, academy_id: int, group: StudentGroup, target_course_id: int | None, actor: User, request: Request | None) -> GroupOut:
    """SPEC §4 "رقّي الجروب للأدفانسد": the group (and so its students) moves to the advanced course
    of the same track. Points, basics grants and basics results stay."""
    current = db.get(Course, group.course_id) if group.course_id else None
    if current is None:
        raise ConflictError(code="GROUP_HAS_NO_COURSE", message="اختاري كورس الجروب الأول")
    if current.stage == CourseStage.advanced:
        raise ConflictError(code="GROUP_ALREADY_ADVANCED", message="الجروب ده في الأدفانسد بالفعل")
    candidates = db.scalars(
        select(Course).where(Course.academy_id == academy_id, Course.track == current.track, Course.stage == CourseStage.advanced)
        .order_by(Course.created_at.desc())
    ).all()
    if target_course_id is not None:
        target = next((c for c in candidates if c.id == target_course_id), None)
        if target is None:
            raise ValidationAppError(code="PROMOTE_TARGET_INVALID", message="الكورس ده مش أدفانسد لنفس التراك")
    elif len(candidates) == 1:
        target = candidates[0]
    elif not candidates:
        raise ConflictError(code="NO_ADVANCED_COURSE", message="مفيش كورس أدفانسد لنفس التراك. اعملي واحد الأول")
    else:
        raise ConflictError(
            code="PROMOTE_TARGET_REQUIRED", message="فيه أكتر من كورس أدفانسد، اختاري واحد",
            details={"candidates": [{"id": c.id, "title": c.title} for c in candidates]},
        )
    _set_course(db, academy_id, group, target.id, actor)
    record_audit(
        db, academy_id=academy_id, actor=actor, action="group.promote", entity_type="group", entity_id=str(group.id),
        summary={"from_course": current.id, "to_course": target.id}, request=request,
    )
    db.commit()
    return _to_out(db, group)


def move_member(db: Session, academy_id: int, group: StudentGroup, student_id: int, to_group: StudentGroup, actor: User, request: Request | None) -> None:
    if not db.scalar(select(GroupMembership.id).where(GroupMembership.group_id == group.id, GroupMembership.user_id == student_id)):
        raise NotFoundError(code="MEMBERSHIP_NOT_FOUND", message="الطالب غير موجود في المجموعة")
    group_points.place_in_group(db, student_id, to_group, actor)
    record_audit(
        db, academy_id=academy_id, actor=actor, action="group.move_member", entity_type="user", entity_id=str(student_id),
        summary={"from_group": group.id, "to_group": to_group.id}, request=request,
    )
    db.commit()


def standings(db: Session, group: StudentGroup) -> GroupStandingsOut:
    card = group_stats.group_cards(db, [group])[0]
    rows = group_points.group_standings(db, group)
    return GroupStandingsOut(group=card, members=[StandingRow(**vars(r)) for r in rows])
