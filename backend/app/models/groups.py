from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

from enum import Enum

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, SmallInteger, String, Text, UniqueConstraint
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.identity import User


class StudentGroup(Base, TimestampMixin):
    __tablename__ = "student_groups"
    __table_args__ = (
        UniqueConstraint("academy_id", "name", name="uq_group_academy_name"),
        CheckConstraint("color_key BETWEEN 0 AND 7", name="ck_group_color_key"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    academy_id: Mapped[int] = mapped_column(ForeignKey("academies.id", ondelete="RESTRICT"), index=True)
    name: Mapped[str] = mapped_column(String(140))
    name_search: Mapped[str] = mapped_column(String(140), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    # SPEC §16 D3: the group's stage course (track + stage picked on the group; `services/stages.py`).
    course_id: Mapped[int | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"), nullable=True, index=True)
    schedule_text: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # PHASE-R R5.2: one of the eight object colour pairs (frontend lib/object-palette.ts), round-robin on create.
    color_key: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")


class GroupMembership(Base):
    __tablename__ = "group_memberships"
    __table_args__ = (
        UniqueConstraint("group_id", "user_id", name="uq_group_membership"),
        # SPEC §3/§4: a student is in one group (one stage) at a time; moving keeps their points.
        Index("uq_group_membership_user", "user_id", unique=True),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("student_groups.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    added_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")

    # Two FKs to users (user_id, added_by) mean foreign_keys= is required to disambiguate.
    group: Mapped["StudentGroup"] = relationship(foreign_keys=[group_id])
    user: Mapped["User"] = relationship(foreign_keys=[user_id])


class Enrollment(Base):
    __tablename__ = "enrollments"
    __table_args__ = (UniqueConstraint("user_id", "course_id", name="uq_enrollment_user_course"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    granted_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")


class GroupCourseEnrollment(Base):
    __tablename__ = "group_course_enrollments"
    __table_args__ = (UniqueConstraint("group_id", "course_id", name="uq_group_course"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("student_groups.id", ondelete="CASCADE"), index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    # SPEC §16 D5: the Basics lessons an Advanced group still sees, read-only, as "مراجعة".
    is_review: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    granted_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")


class GroupPoints(Base):
    """A student's points in one group: the running total of their point events (services/points.py).
    Every change goes through services.points.apply, which writes the event in the same transaction."""

    __tablename__ = "group_points"
    __table_args__ = (UniqueConstraint("group_id", "user_id", name="uq_group_points_group_user"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("student_groups.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    points: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")


class GroupPointsSnapshot(Base):
    """The group's standings at the start of a week (written before the week's first change), so the
    leaderboard can show each student's rank movement this week."""

    __tablename__ = "group_points_snapshots"
    __table_args__ = (UniqueConstraint("group_id", "user_id", "week_start", name="uq_group_points_snapshot"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("student_groups.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    week_start: Mapped[date] = mapped_column(Date)
    points: Mapped[int] = mapped_column(Integer)
    rank: Mapped[int] = mapped_column(Integer)


class PointKind(str, Enum):
    """Where points came from (SPEC §16 D10, Phase R3)."""

    live_attend = "live_attend"  # a live session's attendance: on time / late / absent
    lesson_first_watch = "lesson_first_watch"  # the first full watch of a recorded lesson
    exam_first_attempt = "exam_first_attempt"  # the first finished attempt of a quiz / mock
    manual_adjust = "manual_adjust"  # the teacher's pencil / ±10


class PointEvent(Base):
    """One award (or the teacher's change) behind a student's group points. Unique per
    (student, kind, thing) so nothing is awarded twice; manual changes have no `ref_id` and never
    collide (NULLs are distinct in a unique index)."""

    __tablename__ = "point_events"
    __table_args__ = (
        UniqueConstraint("user_id", "kind", "ref_type", "ref_id", name="uq_point_event_once"),
        Index("ix_point_events_user_created", "user_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    academy_id: Mapped[int] = mapped_column(ForeignKey("academies.id", ondelete="RESTRICT"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # The group whose total it went into (the student's group then; points move with the student).
    group_id: Mapped[int | None] = mapped_column(ForeignKey("student_groups.id", ondelete="SET NULL"), nullable=True, index=True)
    kind: Mapped[PointKind] = mapped_column(SQLEnum(PointKind, name="point_kind", native_enum=False, length=24))
    ref_type: Mapped[str] = mapped_column(String(24))  # live_session / lesson / exam / manual
    ref_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    points: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
