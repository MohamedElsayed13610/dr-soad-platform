"""Course-access rules shared by every module (ARCHITECTURE.md §4.1)."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy import ColumnElement, and_, func, or_, select, union
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.courses import Course
from app.models.groups import Enrollment, GroupCourseEnrollment, GroupMembership
from app.models.identity import StudentProfile, SubscriptionStatus, User, UserRole


def effective_subscription_status(profile: StudentProfile | None) -> str:
    """The status a student actually experiences right now, accounting for expiry."""
    if profile is None:
        return SubscriptionStatus.active.value
    # Every student is subscription-gated (P0.5: the academy/external student type is gone).
    if profile.subscription_expires_at is not None and profile.subscription_expires_at <= utcnow():
        return SubscriptionStatus.expired.value
    return profile.subscription_status.value


def subscription_allows_access(user: User, profile: StudentProfile | None) -> bool:
    if user.role == UserRole.admin:
        return True
    if profile is None:
        return True
    return effective_subscription_status(profile) == SubscriptionStatus.active.value


def subscription_ok_clause() -> ColumnElement[bool]:
    """SQL equivalent of subscription_allows_access(), for queries that filter a roster of
    students by a StudentProfile join (course_student_ids, admin student list) rather than
    checking one student at a time. Requires StudentProfile to already be joined in the query."""
    return and_(
        StudentProfile.subscription_status == SubscriptionStatus.active,
        or_(StudentProfile.subscription_expires_at.is_(None), StudentProfile.subscription_expires_at > func.now()),
    )


def accessible_course_ids(db: Session, user_id: int, group_ids: Iterable[int] | None = None) -> set[int]:
    """Union of direct + group course grants, both not-expired (ARCHITECTURE.md §4.1 rule 3), in
    one query. Callers that already loaded the student's groups pass them (no membership join)."""
    direct = select(Enrollment.course_id).where(
        Enrollment.user_id == user_id,
        or_(Enrollment.expires_at.is_(None), Enrollment.expires_at > func.now()),
    )
    group_live = or_(GroupCourseEnrollment.expires_at.is_(None), GroupCourseEnrollment.expires_at > func.now())
    if group_ids is None:
        grouped = (
            select(GroupCourseEnrollment.course_id)
            .join(GroupMembership, GroupMembership.group_id == GroupCourseEnrollment.group_id)
            .where(GroupMembership.user_id == user_id, group_live)
        )
    else:
        group_ids = list(group_ids)
        grouped = select(GroupCourseEnrollment.course_id).where(GroupCourseEnrollment.group_id.in_(group_ids), group_live) if group_ids else None
    stmt = direct if grouped is None else union(direct, grouped)
    return set(db.scalars(stmt).all())


@dataclass(frozen=True)
class StudentAccess:
    """One student's access facts, loaded once per request and handed to every per-student listing
    (courses, sessions, exams, announcements, ranks) instead of each of them -- or each *item* in
    them -- re-querying the same profile, course grants and group memberships."""

    profile: StudentProfile | None
    subscription_ok: bool
    course_ids: frozenset[int]
    group_ids: frozenset[int]


def load_student_access(db: Session, user: User) -> StudentAccess:
    profile = db.get(StudentProfile, user.id)
    group_ids = db.scalars(select(GroupMembership.group_id).where(GroupMembership.user_id == user.id)).all()
    return StudentAccess(
        profile=profile,
        subscription_ok=subscription_allows_access(user, profile),
        course_ids=frozenset(accessible_course_ids(db, user.id, group_ids)),
        group_ids=frozenset(group_ids),
    )


def has_course_access(db: Session, user: User, profile: StudentProfile | None, course_id: int) -> bool:
    if user.role == UserRole.admin:
        return True
    if not subscription_allows_access(user, profile):
        return False
    return course_id in accessible_course_ids(db, user.id)


def course_titles_for(db: Session, course_ids: set[int], known: dict[int, str] | None = None) -> dict[int, str]:
    """Titles for these courses, querying only the ones the caller doesn't already have."""
    known = known or {}
    titles = {cid: known[cid] for cid in course_ids if cid in known}
    missing = course_ids - titles.keys()
    if missing:
        titles.update(db.execute(select(Course.id, Course.title).where(Course.id.in_(missing))).all())
    return titles
