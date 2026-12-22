"""Admin side of lesson videos (Phase R2): linking a lesson to a Zoom cloud recording, the
recordings picker, matching a pasted Zoom link, and the "Zoom متوصل" check. Zoom failures become
the API's error envelope here (services/zoom.py raises plain ZoomError subclasses)."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, timedelta
from typing import TypeVar

from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError, ConflictError, NotFoundError, ValidationAppError
from app.models.courses import Lesson
from app.schemas.lesson_video import AdminVideoOut, ZoomRecordingOut, ZoomStatusOut
from app.services import video as video_svc
from app.services import zoom

T = TypeVar("T")


class ZoomUnavailableError(AppError):
    def __init__(self) -> None:
        super().__init__(status.HTTP_502_BAD_GATEWAY, "ZOOM_UNAVAILABLE", "Zoom مش بيرد دلوقتي، جرّبي كمان شوية")


def _zoom_call(fn: Callable[[], T]) -> T:
    try:
        return fn()
    except zoom.ZoomNotConfigured:
        raise ConflictError(code="ZOOM_NOT_CONFIGURED", message="Zoom مش متوصل لسه")
    except zoom.ZoomRecordingGone:
        raise NotFoundError(code="ZOOM_RECORDING_NOT_FOUND", message="التسجيل ده مش موجود في Zoom")
    except zoom.ZoomError:
        raise ZoomUnavailableError()


def recording_out(rec: zoom.Recording, f: zoom.RecordingFile) -> ZoomRecordingOut:
    return ZoomRecordingOut(
        meeting_uuid=rec.uuid, file_id=f.id, topic=rec.topic, start_time=rec.start_time,
        duration_s=f.duration_s or rec.duration_min * 60, size_bytes=f.file_size, recording_type=f.recording_type,
    )


def admin_video(lesson: Lesson) -> AdminVideoOut:
    source = video_svc.lesson_source(lesson)
    return AdminVideoOut(
        source=source, tracked=source in video_svc.TRACKED_SOURCES, zoom_topic=lesson.zoom_topic,
        duration_s=lesson.video_duration_s, size_bytes=lesson.video_size_bytes, missing=lesson.zoom_missing_at is not None,
    )


def link_recording(lesson: Lesson, meeting_uuid: str, file_id: str) -> None:
    """Points the lesson at one MP4 of a Zoom cloud recording, checked against Zoom (the client's
    duration / size are never taken). Replaces any link the lesson had. The caller commits."""
    rec = _zoom_call(lambda: zoom.meeting_recording(meeting_uuid))
    f = rec.file(file_id)
    if f is None or f.file_type.upper() != "MP4":
        raise ValidationAppError(code="ZOOM_FILE_NOT_VIDEO", message="اختاري ملف الفيديو بتاع التسجيل")
    lesson.zoom_meeting_uuid, lesson.zoom_file_id = rec.uuid or meeting_uuid, f.id
    lesson.zoom_topic = rec.topic[:300] or None
    lesson.video_duration_s = f.duration_s or (rec.duration_min * 60 or None)
    lesson.video_size_bytes = f.file_size or None
    lesson.zoom_missing_at = None
    lesson.recording_url = None
    if lesson.video_duration_s:
        lesson.duration_minutes = max(1, round(lesson.video_duration_s / 60))


def unlink_recording(lesson: Lesson) -> None:
    lesson.zoom_meeting_uuid = lesson.zoom_file_id = lesson.zoom_topic = None
    lesson.video_duration_s = lesson.video_size_bytes = None
    lesson.zoom_missing_at = None


def recordings(date_from: date | None, date_to: date | None, q: str | None) -> list[ZoomRecordingOut]:
    today = date.today()
    date_to = date_to or today
    date_from = date_from or (date_to - timedelta(days=30))
    if date_from > date_to or (date_to - date_from).days > 366:
        raise ValidationAppError(code="BAD_RANGE", message="اختاري فترة لحد سنة")
    found = _zoom_call(lambda: zoom.list_recordings(date_from, date_to))
    needle = (q or "").strip().casefold()
    out = []
    for rec in found:
        f = rec.best_mp4
        if f is None or (needle and needle not in rec.topic.casefold()):
            continue
        out.append(recording_out(rec, f))
    return out


def match(url: str) -> ZoomRecordingOut:
    if not zoom.is_zoom_link(url) or zoom.link_key(url) is None:
        raise ValidationAppError(code="NOT_A_ZOOM_RECORDING_LINK", message="ده مش لينك تسجيل Zoom")
    found = _zoom_call(lambda: zoom.find_by_link(url))
    if found is None:
        raise NotFoundError(code="ZOOM_NO_MATCH", message="ملقيناش التسجيل ده في Zoom")
    return recording_out(*found)


def status_out(*, test: bool) -> ZoomStatusOut:
    if not settings.zoom_configured:
        return ZoomStatusOut(configured=False, connected=False)
    if not test:
        return ZoomStatusOut(configured=True, connected=None)
    try:
        zoom.check_connection()
        return ZoomStatusOut(configured=True, connected=True)
    except zoom.ZoomError:
        return ZoomStatusOut(configured=True, connected=False)


def mark_missing(db: Session, lesson_id: int) -> None:
    from app.core.time import utcnow

    lesson = db.get(Lesson, lesson_id)
    if lesson is not None and lesson.zoom_missing_at is None:
        lesson.zoom_missing_at = utcnow()
        db.commit()
