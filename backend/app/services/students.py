"""Student CRUD, search/filter/pagination, bulk actions, and delete (ARCHITECTURE.md §5.3, §3)."""

from __future__ import annotations

import re


from fastapi import Request
from sqlalchemy import String, and_, case, cast, func, or_, select, text
from sqlalchemy.orm import Session, selectinload

from app.core.errors import ConflictError, NotFoundError, ValidationAppError
from app.core.phone import normalize_phone
from app.core.search import normalize_search_text
from app.core.security import generate_password, hash_password
from app.models.courses import Course
from app.core.stickers import STICKER_NAMES, thresholds_or_default
from app.models.academy import AcademySettings
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.groups import GroupCourseEnrollment, GroupMembership, GroupPoints, StudentGroup
from app.models.identity import GradeLevel, StudentProfile, SubscriptionStatus, User, UserRole
from app.models.live import AttendanceRecord
from app.services.access import effective_subscription_status
from app.services.exam_scope import scored
from app.services import group_points
from app.services.audit import record_audit
from app.schemas.common import Page
from app.schemas.students import (
    DeletePreviewOut,
    QuickAddIn,
    QuickAddOut,
    QuickAddRow,
    StudentBulkAction,
    StudentCreate,
    StudentDetail,
    StudentEnrollmentOut,
    StudentGroupSummary,
    StudentRow,
    StudentUpdate,
)

_EFFECTIVE_STATUS_EXPR = case(
    (
        and_(
            StudentProfile.subscription_expires_at.isnot(None),
            StudentProfile.subscription_expires_at <= func.now(),
        ),
        cast(SubscriptionStatus.expired.value, String),
    ),
    else_=cast(StudentProfile.subscription_status, String),
)


def _to_row(user: User, profile: StudentProfile, groups_count: int, courses_count: int) -> StudentRow:
    return StudentRow(
        id=user.id,
        full_name=user.full_name,
        student_code=user.student_code,
        email=user.email,
        grade_level=profile.grade_level.value if profile.grade_level else None,
        effective_subscription=effective_subscription_status(profile),
        guardian_phone=profile.guardian_phone or "",
        phone=profile.phone or "",
        address=profile.address or "",
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        groups_count=groups_count,
        courses_count=courses_count,
    )


def student_filter_stmt(
    academy_id: int,
    *,
    q: str | None,
    grade: str | None,
    subscription: str | None,
    group_id: int | None,
    course_id: int | None,
    active: bool | None = None,
    no_group: bool = False,
):
    """The (User, StudentProfile) filter shared by the admin student list and the admin reports
    list (ARCHITECTURE.md §5.3) -- kept in one place so the two never drift on what a filter means."""
    stmt = (
        select(User, StudentProfile)
        .join(StudentProfile, StudentProfile.user_id == User.id)
        .where(User.academy_id == academy_id, User.role == UserRole.student)
    )
    if q:
        needle = f"%{normalize_search_text(q)}%"
        matches = [
            User.full_name_search.ilike(needle),
            func.upper(User.student_code).ilike(f"%{q.strip().upper()}%"),
            func.lower(func.coalesce(User.email, "")).ilike(f"%{q.strip().lower()}%"),
        ]
        digits = "".join(ch for ch in q if ch.isdigit())
        if len(digits) >= 3:  # design v2: «دوري بالاسم أو الموبايل» -- spaces in a stored number don't matter
            for phone in (StudentProfile.phone, StudentProfile.guardian_phone):
                matches.append(func.replace(func.coalesce(phone, ""), " ", "").like(f"%{digits}%"))
        stmt = stmt.where(or_(*matches))
    if grade:
        stmt = stmt.where(StudentProfile.grade_level == GradeLevel(grade))
    if subscription:
        stmt = stmt.where(_EFFECTIVE_STATUS_EXPR == subscription)
    if active is not None:
        stmt = stmt.where(User.is_active.is_(active))
    if group_id:
        stmt = stmt.where(
            User.id.in_(select(GroupMembership.user_id).where(GroupMembership.group_id == group_id))
        )
    if no_group:
        stmt = stmt.where(User.id.not_in(select(GroupMembership.user_id)))
    if course_id:
        group_ids = (
            select(GroupMembership.user_id)
            .join(GroupCourseEnrollment, GroupCourseEnrollment.group_id == GroupMembership.group_id)
            .where(GroupCourseEnrollment.course_id == course_id)
        )
        stmt = stmt.where(User.id.in_(group_ids))
    return stmt


def list_students(
    db: Session,
    academy_id: int,
    *,
    q: str | None,
    grade: str | None,
    subscription: str | None,
    group_id: int | None,
    course_id: int | None,
    active: bool | None,
    sort: str | None,
    page: int,
    page_size: int,
    no_group: bool = False,
) -> Page[StudentRow]:
    stmt = student_filter_stmt(academy_id, q=q, grade=grade, subscription=subscription, group_id=group_id, course_id=course_id, active=active, no_group=no_group)

    total = db.scalar(select(func.count()).select_from(stmt.with_only_columns(User.id).subquery())) or 0

    sort_map = {
        "name": User.full_name.asc(),
        "-name": User.full_name.desc(),
        "created": User.created_at.desc(),
    }
    stmt = stmt.order_by(sort_map.get(sort or "created", User.created_at.desc()))
    stmt = stmt.offset((page - 1) * page_size).limit(page_size)

    rows = db.execute(stmt).all()
    user_ids = [row.User.id for row in rows]

    groups_counts: dict[int, int] = {}
    courses_counts: dict[int, int] = {}
    if user_ids:
        groups_counts = dict(
            db.execute(
                select(GroupMembership.user_id, func.count())
                .where(GroupMembership.user_id.in_(user_ids))
                .group_by(GroupMembership.user_id)
            ).all()
        )
        group_course_counts = dict(
            db.execute(
                select(GroupMembership.user_id, func.count(GroupCourseEnrollment.id))
                .select_from(GroupMembership)
                .join(GroupCourseEnrollment, GroupCourseEnrollment.group_id == GroupMembership.group_id)
                .where(GroupMembership.user_id.in_(user_ids))
                .group_by(GroupMembership.user_id)
            ).all()
        )
        for uid, count in group_course_counts.items():
            courses_counts[uid] = courses_counts.get(uid, 0) + count

    items = [_to_row(row.User, row.StudentProfile, groups_counts.get(row.User.id, 0), courses_counts.get(row.User.id, 0)) for row in rows]
    _add_folder_facts(db, academy_id, items)
    return Page[StudentRow](items=items, total=total, page=page, page_size=page_size)


_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)


def _add_folder_facts(db: Session, academy_id: int, items: list[StudentRow]) -> None:
    """The folder's tab and paper sheet (design v2 Main `students`): group, colour, points, top
    sticker and average. Three queries for the page, whatever its size."""
    ids = [r.id for r in items]
    if not ids:
        return
    first: dict[int, tuple] = {}
    for uid, gid, name, color, pts, track, stage in db.execute(
        select(GroupMembership.user_id, StudentGroup.id, StudentGroup.name, StudentGroup.color_key, GroupPoints.points, Course.track, Course.stage)
        .join(StudentGroup, StudentGroup.id == GroupMembership.group_id)
        .outerjoin(Course, Course.id == StudentGroup.course_id)
        .outerjoin(GroupPoints, and_(GroupPoints.group_id == GroupMembership.group_id, GroupPoints.user_id == GroupMembership.user_id))
        .where(GroupMembership.user_id.in_(ids))
        .order_by(GroupMembership.user_id, StudentGroup.id)
    ).all():
        first.setdefault(uid, (gid, name, color, pts or 0, track.value if track else None, stage.value if stage else None))
    averages = {
        uid: round(float(avg))
        for uid, avg in db.execute(
            select(ExamAttempt.user_id, func.avg(ExamAttempt.percentage))
            .join(Exam, Exam.id == ExamAttempt.exam_id)
            .where(ExamAttempt.user_id.in_(ids), ExamAttempt.status.in_(_FINISHED), ExamAttempt.superseded_by_id.is_(None), scored())
            .group_by(ExamAttempt.user_id)
        ).all()
    }
    settings = db.get(AcademySettings, academy_id)
    thresholds = thresholds_or_default(settings.sticker_thresholds if settings else None)
    for row in items:
        if row.id in first:
            row.group_id, row.group_name, row.group_color, row.points, row.group_track, row.group_stage = first[row.id]
            unlocked = [name for name, t in zip(STICKER_NAMES, thresholds) if row.points >= t]
            row.sticker = unlocked[-1] if unlocked else None
        row.average_percent = averages.get(row.id)


def get_student_or_404(db: Session, academy_id: int, student_id: int) -> User:
    student = db.scalar(
        select(User)
        .where(User.id == student_id, User.academy_id == academy_id, User.role == UserRole.student)
        .options(
            selectinload(User.student_profile),
            selectinload(User.group_memberships).selectinload(GroupMembership.group),
        )
    )
    if not student:
        raise NotFoundError(code="STUDENT_NOT_FOUND", message="الطالب ده مش موجود")
    return student


def student_detail(db: Session, student: User) -> StudentDetail:
    profile = student.student_profile
    group_ids = [m.group_id for m in student.group_memberships]
    grouped = []
    if group_ids:
        grouped = db.execute(
            select(GroupCourseEnrollment, Course.title)
            .join(Course, Course.id == GroupCourseEnrollment.course_id)
            .where(GroupCourseEnrollment.group_id.in_(group_ids))
        ).all()

    enrollments = [
        StudentEnrollmentOut(course_id=g.course_id, course_title=title, expires_at=g.expires_at, source="group")
        for g, title in grouped
    ]
    groups = [StudentGroupSummary(id=m.group.id, name=m.group.name, color_key=m.group.color_key) for m in sorted(student.group_memberships, key=lambda m: m.group.name.lower())]

    row = _to_row(student, profile, len(groups), len({e.course_id for e in enrollments}))
    return StudentDetail(
        **row.model_dump(),
        school=profile.school or "",
        guardian_name=profile.guardian_name or "",
        guardian_relation=profile.guardian_relation or "",
        admin_notes=profile.admin_notes or "",
        subscription_status=profile.subscription_status.value,
        subscription_expires_at=profile.subscription_expires_at,
        created_at=student.created_at,
        groups=groups,
        enrollments=enrollments,
    )


def generate_student_code(db: Session) -> str:
    """DS-000001, DS-000002, ... via a Postgres sequence (migration 0006) -- nextval() is atomic
    across concurrent transactions and never transactional itself, so two simultaneous creates can
    never collide and a rolled-back or later-deleted student's number is never reused (Scope B).

    Codes typed in by hand (an import sheet, a corrected typo, the dev seed) can be ahead of the
    sequence, so a number that is already taken is skipped instead of failing the insert."""
    while True:
        n = db.scalar(text("SELECT nextval('student_code_seq')"))
        code = f"DS-{n:06d}"
        if db.scalar(select(User.id).where(func.upper(User.student_code) == code).limit(1)) is None:
            return code


def _assert_unique_code_and_email(db: Session, academy_id: int, code: str, email: str | None, *, exclude_id: int | None = None) -> None:
    code_stmt = select(User.id).where(User.academy_id == academy_id, func.upper(User.student_code) == code.upper())
    if exclude_id:
        code_stmt = code_stmt.where(User.id != exclude_id)
    if db.scalar(code_stmt):
        raise ConflictError(code="STUDENT_CODE_TAKEN", message="Student ID ده مستخدم قبل كده")
    if email:
        email_stmt = select(User.id).where(User.academy_id == academy_id, func.lower(User.email) == email.lower())
        if exclude_id:
            email_stmt = email_stmt.where(User.id != exclude_id)
        if db.scalar(email_stmt):
            raise ConflictError(code="EMAIL_TAKEN", message="الإيميل ده مستخدم قبل كده")


def create_student(
    db: Session, academy_id: int, payload: StudentCreate, actor: User, request: Request | None,
) -> tuple[User, str | None]:
    """Returns (student, generated password). The parent portal needs nothing here any more: the
    parent logs in with this student's code + the guardian phone (Phase R4)."""
    # The generated code is unique by construction (student_code_seq), so only email needs the
    # pre-flight check here -- unlike update_student, which lets an admin retype a code by hand.
    email = payload.email.lower().strip() if payload.email else None
    if email and db.scalar(select(User.id).where(User.academy_id == academy_id, func.lower(User.email) == email)):
        raise ConflictError(code="EMAIL_TAKEN", message="الإيميل ده مستخدم قبل كده")
    code = generate_student_code(db)

    generated: str | None = None
    password = payload.password
    if not password:
        generated = generate_password()
        password = generated

    student = User(
        academy_id=academy_id,
        role=UserRole.student,
        full_name=payload.full_name.strip(),
        full_name_search=normalize_search_text(payload.full_name),
        email=email,
        student_code=code,
        password_hash=hash_password(password),
        must_change_password=True,
    )
    db.add(student)
    db.flush()
    db.add(
        StudentProfile(
            user_id=student.id,
            phone=payload.phone.strip(),
            school=payload.school.strip(),
            address=payload.address.strip() or None,
            guardian_name=payload.guardian_name.strip(),
            guardian_relation=payload.guardian_relation.strip(),
            guardian_phone=payload.guardian_phone.strip(),
            grade_level=GradeLevel(payload.grade_level) if payload.grade_level else None,
            subscription_status=SubscriptionStatus(payload.subscription_status),
            subscription_expires_at=payload.subscription_expires_at,
            admin_notes=payload.admin_notes.strip(),
        )
    )
    if len(set(payload.group_ids)) > 1:
        raise ValidationAppError(code="ONE_GROUP_ONLY", message="الطالب بيكون في جروب واحد بس")
    for group_id in set(payload.group_ids):
        group = db.scalar(select(StudentGroup).where(StudentGroup.id == group_id, StudentGroup.academy_id == academy_id))
        if not group:
            raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")
        group_points.place_in_group(db, student.id, group, actor)

    record_audit(db, academy_id=academy_id, actor=actor, action="student.create", entity_type="user", entity_id=str(student.id), summary={"student_code": code}, request=request)
    db.commit()
    db.refresh(student)
    return student, generated


# ------------------------------------------------------------------ PHASE-R R6 quick add ----

QUICK_MESSAGES = {
    "ready": "جاهز",
    "created": "اتضاف",
    "name": "اكتبي الاسم",
    "phone_missing": "الموبايل ناقص",
    "phone_invalid": "رقم الموبايل مش كامل",
    "phone_taken": "الرقم ده متسجل قبل كده",
}
_EG_MOBILE = re.compile(r"201[0125]\d{8}")


def local_mobile(normalized: str) -> str:
    """«0100 123 4567» from `20100…` (design v2 Main `nice`)."""
    local = "0" + normalized[2:]
    return f"{local[:4]} {local[4:7]} {local[7:]}"


def quick_add(db: Session, academy_id: int, payload: QuickAddIn, actor: User, request: Request | None) -> QuickAddOut:
    """Check every row the way design v2 Main does (a name; an Egyptian mobile; not a number a student
    already has, here or higher up the list), then -- unless dry_run -- add the good ones into the
    group, each with a generated password shown once. Bad rows are left for the teacher to fix."""
    if payload.group_id is not None and not db.scalar(
        select(StudentGroup.id).where(StudentGroup.id == payload.group_id, StudentGroup.academy_id == academy_id)
    ):
        raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")
    taken = {
        n for n in (
            normalize_phone(phone) for phone in db.scalars(
                select(StudentProfile.phone).join(User, User.id == StudentProfile.user_id)
                .where(User.academy_id == academy_id, User.role == UserRole.student)
            ).all()
        ) if n
    }
    rows: list[QuickAddRow] = []
    for item in payload.students:
        name = " ".join(item.full_name.split())
        number = normalize_phone(item.phone)
        if len(name) < 2:
            status = "name"
        elif not item.phone.strip():
            status = "phone_missing"
        elif not number or not _EG_MOBILE.fullmatch(number):
            status = "phone_invalid"
        elif number in taken:
            status = "phone_taken"
        else:
            status = "ready"
            taken.add(number)
        phone = local_mobile(number) if status in ("ready", "phone_taken") and number else item.phone.strip()
        rows.append(QuickAddRow(status=status, message=QUICK_MESSAGES[status], full_name=name, phone=phone))
    if payload.dry_run:
        return QuickAddOut(rows=rows)
    for row, item in zip(rows, payload.students):
        if row.status != "ready":
            continue
        student, generated = create_student(
            db, academy_id,
            StudentCreate(full_name=row.full_name, phone=row.phone, address=item.address.strip(),
                          group_ids=[payload.group_id] if payload.group_id else []),
            actor, request,
        )
        row.status, row.message = "created", QUICK_MESSAGES["created"]
        row.student_id, row.student_code, row.generated_password = student.id, student.student_code, generated
    return QuickAddOut(rows=rows)


def update_student(db: Session, academy_id: int, student: User, payload: StudentUpdate, actor: User, request: Request | None) -> User:
    data = payload.model_dump(exclude_unset=True)
    profile = student.student_profile

    new_code = data.get("student_code")
    new_email = data.get("email")
    if new_code is not None or new_email is not None:
        _assert_unique_code_and_email(
            db, academy_id,
            (new_code or student.student_code or "").strip().upper() or (student.student_code or ""),
            (new_email or student.email),
            exclude_id=student.id,
        )
    if new_code is not None:
        code = new_code.strip().upper()
        if not code:
            raise ValidationAppError(code="STUDENT_CODE_REQUIRED", message="Student ID مطلوب")
        student.student_code = code
    if "full_name" in data and data["full_name"] is not None:
        student.full_name = data["full_name"].strip()
        student.full_name_search = normalize_search_text(data["full_name"])
    if new_email is not None:
        student.email = new_email.lower().strip()
    if "is_active" in data and data["is_active"] is not None:
        student.is_active = data["is_active"]
        if not student.is_active:
            from app.services.auth_service import revoke_all_sessions

            revoke_all_sessions(db, student.id, commit=False)
    old_guardian_phone = profile.guardian_phone
    for field in ("phone", "school", "guardian_name", "guardian_relation", "guardian_phone"):
        if data.get(field) is not None:
            setattr(profile, field, data[field].strip())
    if data.get("guardian_phone") is not None and data["guardian_phone"].strip() != (old_guardian_phone or ""):
        # Phase R4.4: a parent whose phone is no longer the guardian phone loses this child.
        from app.services import parents as parents_svc

        parents_svc.unlink_mismatched(db, student.id, profile.guardian_phone)
    if data.get("address") is not None:
        profile.address = data["address"].strip() or None
    if "grade_level" in data:
        profile.grade_level = GradeLevel(data["grade_level"]) if data["grade_level"] else None
    if "subscription_status" in data and data["subscription_status"] is not None:
        profile.subscription_status = SubscriptionStatus(data["subscription_status"])
    if "subscription_expires_at" in data:
        profile.subscription_expires_at = data["subscription_expires_at"]
    if "admin_notes" in data and data["admin_notes"] is not None:
        profile.admin_notes = data["admin_notes"].strip()

    record_audit(db, academy_id=academy_id, actor=actor, action="student.update", entity_type="user", entity_id=str(student.id), summary=data, request=request)
    db.commit()
    db.refresh(student)
    return student


def delete_preview(db: Session, student: User) -> DeletePreviewOut:
    uid = student.id
    return DeletePreviewOut(
        groups=db.scalar(select(func.count()).where(GroupMembership.user_id == uid).select_from(GroupMembership)) or 0,
        attempts=db.scalar(select(func.count()).where(ExamAttempt.user_id == uid).select_from(ExamAttempt)) or 0,
        attendance=db.scalar(select(func.count()).where(AttendanceRecord.user_id == uid).select_from(AttendanceRecord)) or 0,
    )


def delete_student(db: Session, academy_id: int, student: User, actor: User, request: Request | None) -> None:
    """Relies on the DB's own ON DELETE CASCADE for every child row (ARCHITECTURE.md §3) — no
    manual cleanup needed. The freed student_code is never reissued (Scope B): student_code_seq
    only ever advances, independent of this delete, so the deleted student's number stays retired
    permanently rather than going back into circulation."""
    preview = delete_preview(db, student)
    student_code = student.student_code
    record_audit(
        db, academy_id=academy_id, actor=actor, action="student.delete", entity_type="user", entity_id=str(student.id),
        summary={"student_code": student_code, **preview.model_dump()}, request=request,
    )
    db.delete(student)
    db.commit()


def reset_password(db: Session, academy_id: int, student: User, password: str | None, actor: User, request: Request | None) -> str | None:
    generated: str | None = None
    if not password:
        generated = generate_password()
        password = generated
    student.password_hash = hash_password(password)
    student.must_change_password = True
    from app.services.auth_service import revoke_all_sessions

    record_audit(db, academy_id=academy_id, actor=actor, action="student.reset_password", entity_type="user", entity_id=str(student.id), request=request)
    db.commit()
    revoke_all_sessions(db, student.id)
    return generated


def bulk_action(db: Session, academy_id: int, payload: StudentBulkAction, actor: User, request: Request | None) -> int:
    students = db.scalars(
        select(User).where(User.id.in_(payload.student_ids), User.academy_id == academy_id, User.role == UserRole.student)
    ).all()
    if not students:
        return 0
    ids = [s.id for s in students]
    affected = 0
    # The target group must be this academy's too (SECURITY.md B7).
    if payload.action in ("add_to_group", "remove_from_group") and payload.group_id is not None:
        if not db.scalar(select(StudentGroup.id).where(StudentGroup.id == payload.group_id, StudentGroup.academy_id == academy_id)):
            raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")

    if payload.action == "activate":
        for s in students:
            s.is_active = True
        affected = len(students)
    elif payload.action == "deactivate":
        from app.services.auth_service import revoke_all_sessions

        for s in students:
            s.is_active = False
            revoke_all_sessions(db, s.id, commit=False)
        affected = len(students)
    elif payload.action == "delete":
        for s in students:
            db.delete(s)
        affected = len(students)
    elif payload.action == "add_to_group":
        if not payload.group_id:
            raise ValidationAppError(code="GROUP_ID_REQUIRED", message="اختر مجموعة")
        # One group per student: students in another group move here with their points (SPEC §4).
        target = db.get(StudentGroup, payload.group_id)
        affected = sum(group_points.place_in_group(db, uid, target, actor) for uid in ids)
    elif payload.action == "remove_from_group":
        if not payload.group_id:
            raise ValidationAppError(code="GROUP_ID_REQUIRED", message="اختر مجموعة")
        source = db.get(StudentGroup, payload.group_id)
        affected = sum(group_points.remove_from_group(db, source, uid) for uid in ids) if source else 0

    record_audit(db, academy_id=academy_id, actor=actor, action=f"student.bulk.{payload.action}", entity_type="user", entity_id="bulk", summary={"student_ids": ids, "affected": affected}, request=request)
    db.commit()
    return affected
