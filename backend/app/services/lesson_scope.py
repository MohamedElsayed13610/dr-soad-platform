"""Which lessons can count as watched (foundation rule 1.3.7). A lesson with no video, neither a
recording link nor a Zoom recording, can't be "اتشاف 100%", can't count as finished and pays no
points, even when an old completion row exists for it (migration 0023 copied the old progress
marks without looking at the video)."""

from sqlalchemy import and_, or_

from app.models.courses import Lesson, LessonWatch


def has_video():
    """WHERE clause on Lesson: there is something to watch."""
    return or_(Lesson.recording_url.is_not(None), Lesson.zoom_file_id.is_not(None))


def lesson_has_video(lesson: Lesson) -> bool:
    return bool(lesson.recording_url or lesson.zoom_file_id)


def watched():
    """WHERE clause on LessonWatch joined to its Lesson: a first full watch of a lesson with a video."""
    return and_(LessonWatch.first_completed_at.is_not(None), has_video())
