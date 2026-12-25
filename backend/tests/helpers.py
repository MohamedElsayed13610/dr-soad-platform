"""Shared test helpers."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.courses import Lesson, LessonWatch, WatchCompletion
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


def complete_lesson(db: Session, user_id: int, lesson_id: int, at: datetime | None = None) -> LessonWatch:
    """A finished watch, as the heartbeat leaves it (services/lesson_watch.py). Flushes. Only a lesson
    with a video can be watched (foundation rule 1.3.7), so one without gets a recording link."""
    lesson = db.get(Lesson, lesson_id)
    if lesson is not None and not lesson.recording_url and not lesson.zoom_file_id:
        lesson.recording_url = f"https://videos.example/lesson-{lesson_id}.mp4"
    watch = LessonWatch(
        user_id=user_id, lesson_id=lesson_id, max_position_s=600.0, watched_s=600.0, last_position_s=600.0,
        duration_s=600.0, first_completed_at=at or utcnow(), completion=WatchCompletion.watched,
    )
    db.add(watch)
    db.flush()
    return watch
