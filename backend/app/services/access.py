"""Course-access rules shared by every module (ARCHITECTURE.md §4.1)."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy import ColumnElement, and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.courses import Course
from app.models.groups import GroupCourseEnrollment, GroupMembership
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


def course_grants(db: Session, user_id: int, group_ids: Iterable[int] | None = None) -> dict[int, bool]:
    """The not-expired course grants of the student's group, as {course_id: is_review} (SPEC §16 D2:
    access comes only through the group; direct enrolments are no longer read; D5: an Advanced
    group keeps its track's Basics as review). Callers that already loaded the student's groups
    pass them (no membership join). A course granted both ways counts as not review."""
    group_live = or_(GroupCourseEnrollment.expires_at.is_(None), GroupCourseEnrollment.expires_at > func.now())
    columns = (GroupCourseEnrollment.course_id, GroupCourseEnrollment.is_review)
    if group_ids is None:
        stmt = (
            select(*columns)
            .join(GroupMembership, GroupMembership.group_id == GroupCourseEnrollment.group_id)
            .where(GroupMembership.user_id == user_id, group_live)
        )
    else:
        group_ids = list(group_ids)
        if not group_ids:
            return {}
        stmt = select(*columns).where(GroupCourseEnrollment.group_id.in_(group_ids), group_live)
    grants: dict[int, bool] = {}
    for course_id, is_review in db.execute(stmt).all():
        grants[course_id] = grants.get(course_id, True) and bool(is_review)
    return grants


def accessible_course_ids(db: Session, user_id: int, group_ids: Iterable[int] | None = None) -> set[int]:
    return set(course_grants(db, user_id, group_ids))


@dataclass(frozen=True)
class StudentAccess:
    """One student's access facts, loaded once per request and handed to every per-student listing
    (courses, sessions, exams, announcements, ranks) instead of each of them -- or each *item* in
    them -- re-querying the same profile, course grants and group memberships."""

    profile: StudentProfile | None
    subscription_ok: bool
    course_ids: frozenset[int]
    group_ids: frozenset[int]
    # Of course_ids, the ones the student sees as «مراجعة» (D5): readable, never tracked.
    review_course_ids: frozenset[int] = frozenset()


def load_student_access(db: Session, user: User) -> StudentAccess:
    profile = db.get(StudentProfile, user.id)
    group_ids = db.scalars(select(GroupMembership.group_id).where(GroupMembership.user_id == user.id)).all()
    grants = course_grants(db, user.id, group_ids)
    return StudentAccess(
        profile=profile,
        subscription_ok=subscription_allows_access(user, profile),
        course_ids=frozenset(grants),
        group_ids=frozenset(group_ids),
        review_course_ids=frozenset(cid for cid, review in grants.items() if review),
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
