"""Shared test helpers."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.groups import GroupCourseEnrollment, GroupMembership, StudentGroup
from app.models.identity import User


def enroll(db: Session, user_id: int, course_id: int, expires_at: datetime | None = None) -> StudentGroup:
    """Give a student a course the only way left (SPEC §16 D2): a grant on their group. A student
    without a group gets one of their own. Flushes, doesn't commit."""
    db.flush()
    group = db.scalar(select(StudentGroup).join(GroupMembership, GroupMembership.group_id == StudentGroup.id).where(GroupMembership.user_id == user_id))
    if group is None:
        academy_id = db.get(User, user_id).academy_id
        group = StudentGroup(academy_id=academy_id, name=f"auto-{user_id}", name_search=f"auto-{user_id}", course_id=course_id)
        db.add(group)
        db.flush()
        db.add(GroupMembership(group_id=group.id, user_id=user_id))
    grant = db.scalar(select(GroupCourseEnrollment).where(GroupCourseEnrollment.group_id == group.id, GroupCourseEnrollment.course_id == course_id))
    if grant is None:
        db.add(GroupCourseEnrollment(group_id=group.id, course_id=course_id, expires_at=expires_at))
    else:
        grant.expires_at = expires_at
    db.flush()
    return group
