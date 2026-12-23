from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.files import File


class CourseAccent(str, Enum):
    """7 brand-safe tokens instead of free hex (ARCHITECTURE.md A14 / DESIGN.md §2.3)."""

    blue = "blue"
    navy = "navy"
    sky = "sky"
    teal = "teal"
    gold = "gold"
    violet = "violet"
    rose = "rose"


class CourseTrack(str, Enum):
    """Which exam the course prepares for (SPEC §3)."""

    est = "est"
    sat = "sat"


class CourseStage(str, Enum):
    """Basics = lessons + quizzes; Advanced = mock exams from real past exams (SPEC §3)."""

    basics = "basics"
    advanced = "advanced"


class MaterialType(str, Enum):
    pdf = "pdf"
    link = "link"
    file = "file"


class Course(Base, TimestampMixin):
    __tablename__ = "courses"

    id: Mapped[int] = mapped_column(primary_key=True)
    academy_id: Mapped[int] = mapped_column(ForeignKey("academies.id", ondelete="RESTRICT"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    title_search: Mapped[str] = mapped_column(String(180), default="")
    subtitle: Mapped[str] = mapped_column(String(255), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    track: Mapped[CourseTrack] = mapped_column(
        SQLEnum(CourseTrack, name="course_track"), default=CourseTrack.est, server_default=CourseTrack.est.value, index=True
    )
    stage: Mapped[CourseStage] = mapped_column(
        SQLEnum(CourseStage, name="course_stage"), default=CourseStage.basics, server_default=CourseStage.basics.value, index=True
    )
    accent: Mapped[CourseAccent] = mapped_column(SQLEnum(CourseAccent, name="course_accent"), default=CourseAccent.blue)
    cover_file_id: Mapped[str | None] = mapped_column(ForeignKey("files.id", ondelete="SET NULL"), nullable=True)
    is_published: Mapped[bool] = mapped_column(Boolean, default=False)

    sections: Mapped[list["Section"]] = relationship(
        back_populates="course", cascade="all, delete-orphan", order_by="Section.position"
    )
    cover_file: Mapped["File | None"] = relationship(foreign_keys=[cover_file_id])


class Section(Base):
    __tablename__ = "sections"
    __table_args__ = (UniqueConstraint("course_id", "position", name="uq_section_course_position", deferrable=True, initially="DEFERRED"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    position: Mapped[int] = mapped_column(Integer, default=0)

    course: Mapped[Course] = relationship(back_populates="sections")
    lessons: Mapped[list["Lesson"]] = relationship(
        back_populates="section", cascade="all, delete-orphan", order_by="Lesson.position"
    )


class Lesson(Base, TimestampMixin):
    __tablename__ = "lessons"
    __table_args__ = (UniqueConstraint("section_id", "position", name="uq_lesson_section_position", deferrable=True, initially="DEFERRED"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    section_id: Mapped[int] = mapped_column(ForeignKey("sections.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text, default="")
    duration_minutes: Mapped[int] = mapped_column(Integer, default=20)
    recording_url: Mapped[str | None] = mapped_column(String(800), nullable=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    # No longer read or written (PHASE-R R7: the "تعريفي" lesson is gone). Kept mapped, default False, until
    # the owner answers QUESTIONS 11 about dropping the column.
    is_preview: Mapped[bool] = mapped_column(Boolean, default=False)
    # A Zoom cloud recording played in the lesson page (Phase R2, services/zoom.py). Never its
    # download URL: the streaming endpoint asks Zoom for a fresh one.
    zoom_meeting_uuid: Mapped[str | None] = mapped_column(String(120), nullable=True)
    zoom_file_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    zoom_topic: Mapped[str | None] = mapped_column(String(300), nullable=True)
    video_duration_s: Mapped[int | None] = mapped_column(Integer, nullable=True)
    video_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    # Set when Zoom answered that the recording is gone (deleted, or the account's retention).
    zoom_missing_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    section: Mapped[Section] = relationship(back_populates="lessons")
    materials: Mapped[list["LessonMaterial"]] = relationship(
        back_populates="lesson", cascade="all, delete-orphan", order_by="LessonMaterial.position"
    )


class LessonMaterial(Base):
    __tablename__ = "lesson_materials"

    id: Mapped[int] = mapped_column(primary_key=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    material_type: Mapped[MaterialType] = mapped_column(SQLEnum(MaterialType, name="material_type"), default=MaterialType.link)
    url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    file_id: Mapped[str | None] = mapped_column(ForeignKey("files.id", ondelete="RESTRICT"), nullable=True)
    is_downloadable: Mapped[bool] = mapped_column(Boolean, default=True)
    position: Mapped[int] = mapped_column(Integer, default=0)

    lesson: Mapped[Lesson] = relationship(back_populates="materials")
    file: Mapped["File | None"] = relationship(foreign_keys=[file_id])


class LessonProgress(Base):
    """Old client-reported completion; read by nothing since R2 (lesson_watch). Dropped in R7 [ASK]."""

    __tablename__ = "lesson_progress"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id", name="uq_progress_user_lesson"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    completed: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()", onupdate="now()")


class WatchCompletion(str, Enum):
    """How a lesson_watch row became complete."""

    watched = "watched"  # the tracked player reached 90 % (services/lesson_watch.py)
    migrated = "migrated"  # copied from lesson_progress by migration 0023; never awards points


class LessonWatch(Base):
    """One student's watch of one lesson, tracked on the server from the player's heartbeat
    (SPEC §16, Phase R2): watched seconds are credited by wall-clock time, never by what the
    client says it watched."""

    __tablename__ = "lesson_watch"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id", name="uq_lesson_watch_user_lesson"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    # Furthest point reached; grows only by credited seconds (a forward jump earns nothing).
    max_position_s: Mapped[float] = mapped_column(Float, default=0.0)
    # Credited seconds of new ground; the lesson is complete at 90 % of duration_s.
    watched_s: Mapped[float] = mapped_column(Float, default=0.0)
    # Where the student stopped last ("واقف عند m:ss" and resume).
    last_position_s: Mapped[float] = mapped_column(Float, default=0.0)
    # The video length this watch is measured against (fixed on the first ping; see lesson_watch.py).
    duration_s: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_ping_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    first_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    completion: Mapped[WatchCompletion | None] = mapped_column(
        SQLEnum(WatchCompletion, name="watch_completion", native_enum=False, length=10), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")
