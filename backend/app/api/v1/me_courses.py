from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.api.deps import require_student
from app.db.session import get_db
from app.models.identity import User
from app.api.v1.zoom_stream import issue_playback
from app.core.rate_limit import PLAYBACK_PER_USER, WATCH_PER_USER, rate_limiter
from app.schemas.courses import CourseCard, CourseDetailOut, LessonDetailOut, MyLessonsOut, PlaybackOut, WatchOut, WatchPingIn
from app.services import lessons as svc

router = APIRouter(prefix="/me", tags=["me:courses"])


@router.get("/courses", response_model=list[CourseCard])
def my_courses(user: User = Depends(require_student), db: Session = Depends(get_db)):
    return svc.list_course_cards(db, user)


@router.get("/courses/{course_id}", response_model=CourseDetailOut)
def my_course_detail(course_id: int, user: User = Depends(require_student), db: Session = Depends(get_db)):
    return svc.course_detail(db, user, course_id)


@router.get("/lessons", response_model=MyLessonsOut)
def my_lessons(user: User = Depends(require_student), db: Session = Depends(get_db)):
    return svc.my_lessons(db, user)


@router.get("/lessons/{lesson_id}", response_model=LessonDetailOut)
def my_lesson_detail(lesson_id: int, user: User = Depends(require_student), db: Session = Depends(get_db)):
    return svc.lesson_detail(db, user, lesson_id)


@router.post("/lessons/{lesson_id}/watch", response_model=WatchOut)
def watch_ping(lesson_id: int, payload: WatchPingIn, user: User = Depends(require_student), db: Session = Depends(get_db)):
    """The player's heartbeat (services/lesson_watch.py): the server credits watched time itself."""
    rate_limiter.hit(f"watch:{user.id}", *WATCH_PER_USER)
    return svc.watch_ping(db, user, lesson_id, payload)


@router.get("/lessons/{lesson_id}/playback", response_model=PlaybackOut)
def lesson_playback(lesson_id: int, request: Request, user: User = Depends(require_student), db: Session = Depends(get_db)):
    """The source of the page's own player for a Zoom recording: a signed link to the stream
    endpoint, for this student, this lesson and this login only (api/v1/zoom_stream.py)."""
    rate_limiter.hit(f"playback:{user.id}", *PLAYBACK_PER_USER)
    lesson = svc.playable_lesson(db, user, lesson_id)
    src, expires = issue_playback(db, request, user, lesson)
    return PlaybackOut(src=src, expires_at=expires, duration_s=lesson.video_duration_s)


@router.get("/materials/{material_id}/download")
def download_material(material_id: int, user: User = Depends(require_student), db: Session = Depends(get_db)):
    url = svc.material_download_url(db, user, material_id)
    return RedirectResponse(url, status_code=302)


@router.get("/lessons/{lesson_id}/recording")
def open_recording(lesson_id: int, request: Request, user: User = Depends(require_student), db: Session = Depends(get_db)):
    """Recordings that can't be embedded: redirect after an access check, so the link itself never
    appears in the lesson JSON (SECURITY.md B4)."""
    url = svc.recording_redirect_url(db, user, lesson_id, request)
    return RedirectResponse(url, status_code=302, headers={"Referrer-Policy": "no-referrer"})
