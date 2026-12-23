"""PHASE-R R6: the student's own file. Only her own row; the admin's student file is elsewhere."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.courses import Course
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import StudentProfile, User
from app.schemas.me_profile import MyProfileOut
from app.services.access import effective_subscription_status
from app.services.stages import stage_label


def my_profile(db: Session, user: User) -> MyProfileOut:
    profile = db.get(StudentProfile, user.id)
    group = db.execute(
        select(StudentGroup.name, StudentGroup.color_key, Course.track, Course.stage)
        .join(GroupMembership, GroupMembership.group_id == StudentGroup.id)
        .outerjoin(Course, Course.id == StudentGroup.course_id)
        .where(GroupMembership.user_id == user.id)
        .order_by(StudentGroup.id)
        .limit(1)
    ).first()
    return MyProfileOut(
        full_name=user.full_name,
        student_code=user.student_code,
        phone=profile.phone if profile else "",
        address=profile.address if profile else None,
        guardian_phone=profile.guardian_phone if profile else "",
        group_name=group.name if group else None,
        group_color=group.color_key if group else None,
        stage_label=stage_label(group.track, group.stage) if group and group.track and group.stage else None,
        subscription_status=effective_subscription_status(profile),
        subscription_expires_at=profile.subscription_expires_at if profile else None,
    )
