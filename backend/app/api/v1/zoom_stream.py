"""The lesson player's video stream (SPEC §16 D6, Phase R2).

`GET /me/lessons/{id}/playback` (access-checked, in me_courses.py) gives the player
`/api/v1/storage/zoom/recording.mp4?token=…`: a signed token for one student, one lesson and one
login (session family), at most ZOOM_STREAM_TOKEN_HOURS (6) long.

`GET /storage/zoom/recording.mp4` checks the token and that the browser's own login cookie is the
same student's same login, asks Zoom (server side) for the recording's download URL, and streams
the bytes with full HTTP Range support (206 / Content-Range / Accept-Ranges / Content-Length), so
seeking works. It never buffers the file, never redirects the browser to Zoom and never shows the
Zoom URL or token. Streams are capped per student and in total; when the browser goes away the
upstream connection is closed. This router is async and uses its own connection pool to Zoom
(services/zoom.stream_client), apart from the rest of the API; the database is touched once per
request, in a worker thread. Bandwidth and sizing: docs/DEPLOYMENT.md.
"""

from __future__ import annotations

import re
import threading
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import timedelta

import anyio
import httpx
from fastapi import APIRouter, Query, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from jwt import InvalidTokenError
from sqlalchemy import func, select

from app.core.config import settings
from app.core.errors import AppError, ForbiddenError, GoneError, NotFoundError, RateLimitedError, UnauthorizedError
from app.core.security import create_stream_token, decode_access_token, decode_stream_token
from app.core.time import utcnow
from app.db.session import SessionLocal

from app.models.courses import Lesson
from app.models.identity import AuthSession, User
from app.services import lesson_video, zoom
from app.services.auth_service import ACCESS_COOKIE

router = APIRouter(prefix="/storage/zoom", tags=["storage"])

RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")
CHUNK = 64 * 1024
GONE_MESSAGE = "التسجيل ده مش متاح دلوقتي. كلّم د. سعاد."


class StreamSlots:
    """Concurrent streams per student and in total (one process)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._per_user: dict[int, int] = {}
        self.total = 0

    def acquire(self, user_id: int) -> bool:
        with self._lock:
            if self.total >= settings.zoom_stream_max_total or self._per_user.get(user_id, 0) >= settings.zoom_stream_max_per_user:
                return False
            self._per_user[user_id] = self._per_user.get(user_id, 0) + 1
            self.total += 1
            return True

    def release(self, user_id: int) -> None:
        with self._lock:
            left = self._per_user.get(user_id, 0) - 1
            if left > 0:
                self._per_user[user_id] = left
            else:
                self._per_user.pop(user_id, None)
            self.total = max(0, self.total - 1)

    def of(self, user_id: int) -> int:
        with self._lock:
            return self._per_user.get(user_id, 0)

    def clear(self) -> None:
        with self._lock:
            self._per_user.clear()
            self.total = 0


slots = StreamSlots()


# --------------------------------------------------------------------- the player token ----

def session_family(db, request: Request) -> str:
    """The login (refresh-token family) of the request's access cookie; it survives rotation."""
    try:
        sid = str(decode_access_token(request.cookies.get(ACCESS_COOKIE) or "")["sid"])
    except (InvalidTokenError, KeyError):
        raise UnauthorizedError(code="NO_SESSION", message="لازم تسجيل الدخول الأول")
    family = db.scalar(select(AuthSession.family_id).where(AuthSession.id == sid))
    if not family:
        raise UnauthorizedError(code="NO_SESSION", message="لازم تسجيل الدخول الأول")
    return family


def issue_playback(db, request: Request, user: User, lesson: Lesson) -> tuple[str, object]:
    """(player source, expiry) for a lesson the caller already access-checked."""
    if not lesson.zoom_file_id:
        raise NotFoundError(code="PLAYBACK_NOT_AVAILABLE", message="الدرس ده مالوش فيديو في المنصة")
    if lesson.zoom_missing_at is not None:
        raise GoneError(code="RECORDING_GONE", message=GONE_MESSAGE)
    hours = max(1, min(settings.zoom_stream_token_hours, 6))
    expires = utcnow() + timedelta(hours=hours)
    token = create_stream_token(user_id=user.id, lesson_id=lesson.id, family_id=session_family(db, request), expires=expires)
    return f"{settings.api_prefix}/storage/zoom/recording.mp4?token={token}", expires


# ----------------------------------------------------------------------------- stream ----

@dataclass(frozen=True)
class StreamRef:
    user_id: int
    lesson_id: int
    meeting_uuid: str
    file_id: str


def _claims(token: str) -> dict:
    try:
        claims = decode_stream_token(token)
        int(claims["sub"]), int(claims["lid"]), str(claims["fam"])
        return claims
    except (InvalidTokenError, KeyError, ValueError, TypeError):
        raise UnauthorizedError(code="STREAM_TOKEN_INVALID", message="لينك الفيديو خلص، افتح الدرس من جديد")


def _load(claims: dict, cookie: str | None) -> StreamRef:
    """The browser's own login must be this token's student and login; the login still live; the
    lesson still linked to a recording. One short database visit, in a worker thread."""
    user_id, lesson_id, family = int(claims["sub"]), int(claims["lid"]), str(claims["fam"])
    try:
        cookie_claims = decode_access_token(cookie or "", verify_exp=False)  # the cookie outlives its 15 minutes
        cookie_user, cookie_sid = int(cookie_claims["sub"]), str(cookie_claims["sid"])
    except (InvalidTokenError, KeyError, ValueError):
        raise UnauthorizedError(code="NO_SESSION", message="لازم تسجيل الدخول الأول")
    if cookie_user != user_id:
        raise ForbiddenError(code="STREAM_NOT_YOURS", message="الفيديو ده مش متاح للحساب ده")
    with SessionLocal() as db:
        if db.scalar(select(AuthSession.family_id).where(AuthSession.id == cookie_sid, AuthSession.user_id == user_id)) != family:
            raise ForbiddenError(code="STREAM_NOT_YOURS", message="الفيديو ده مش متاح للحساب ده")
        live = db.scalar(
            select(func.count()).select_from(AuthSession)
            .join(User, User.id == AuthSession.user_id)
            .where(
                AuthSession.user_id == user_id, AuthSession.family_id == family, AuthSession.revoked_at.is_(None),
                AuthSession.expires_at > utcnow(), User.is_active.is_(True),
            )
        )
        if not live:
            raise UnauthorizedError(code="SESSION_REVOKED", message="انتهت الجلسة، سجل الدخول من جديد")
        lesson = db.get(Lesson, lesson_id)
        if lesson is None or not lesson.zoom_file_id or not lesson.zoom_meeting_uuid:
            raise NotFoundError(code="PLAYBACK_NOT_AVAILABLE", message="الدرس ده مالوش فيديو في المنصة")
        if lesson.zoom_missing_at is not None:
            raise GoneError(code="RECORDING_GONE", message=GONE_MESSAGE)
        return StreamRef(user_id, lesson_id, lesson.zoom_meeting_uuid, lesson.zoom_file_id)


def _mark_missing(lesson_id: int) -> None:
    with SessionLocal() as db:
        lesson_video.mark_missing(db, lesson_id)


class _StreamFailed(AppError):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(status_code, code, message)


async def _open_upstream(ref: StreamRef, byte_range: str | None) -> httpx.Response:
    """Zoom's response for this range, opened but not read. One retry with a fresh token and URL."""
    client = zoom.stream_client()
    for attempt in range(2):
        fresh = attempt > 0
        try:
            url = await run_in_threadpool(zoom.download_url, ref.meeting_uuid, ref.file_id, fresh=fresh)
            token = await run_in_threadpool(zoom.access_token, force=fresh)
        except zoom.ZoomRecordingGone:
            await run_in_threadpool(_mark_missing, ref.lesson_id)
            raise GoneError(code="RECORDING_GONE", message=GONE_MESSAGE)
        except zoom.ZoomNotConfigured:
            raise _StreamFailed(status.HTTP_503_SERVICE_UNAVAILABLE, "ZOOM_NOT_CONFIGURED", "Zoom مش متوصل لسه")
        except zoom.ZoomError:
            raise _StreamFailed(status.HTTP_502_BAD_GATEWAY, "ZOOM_UNAVAILABLE", "الفيديو مش بيحمّل دلوقتي، جرّب كمان شوية")
        headers = {"Authorization": f"Bearer {token}"}
        if byte_range:
            headers["Range"] = byte_range
        try:
            response = await client.send(client.build_request("GET", url, headers=headers), stream=True)
        except httpx.HTTPError:
            continue
        if response.status_code in (200, 206):
            return response
        await response.aclose()
        if response.status_code == 416:
            raise _StreamFailed(status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE, "RANGE_NOT_SATISFIABLE", "الجزء ده من الفيديو مش موجود")
        if response.status_code == 404 and fresh:
            await run_in_threadpool(_mark_missing, ref.lesson_id)
            raise GoneError(code="RECORDING_GONE", message=GONE_MESSAGE)
        zoom.forget_download_url(ref.meeting_uuid, ref.file_id)
    raise _StreamFailed(status.HTTP_502_BAD_GATEWAY, "ZOOM_UNAVAILABLE", "الفيديو مش بيحمّل دلوقتي، جرّب كمان شوية")


async def relay(upstream: httpx.Response, user_id: int) -> AsyncIterator[bytes]:
    """The bytes as they come. Closing (the end, an error, or the browser leaving — Starlette cancels
    the response) frees the slot and closes the connection to Zoom."""
    try:
        async for chunk in upstream.aiter_raw(CHUNK):
            yield chunk
    finally:
        slots.release(user_id)
        with anyio.CancelScope(shield=True):
            await upstream.aclose()


@router.get("/recording.mp4")
async def recording(request: Request, token: str | None = Query(default=None, max_length=4000)):
    claims = _claims(token or "")  # no token: 401, like every route that needs a login
    byte_range = (request.headers.get("range") or "").strip() or None
    if byte_range and not RANGE_RE.match(byte_range) or byte_range == "bytes=-":
        raise _StreamFailed(status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE, "RANGE_NOT_SATISFIABLE", "الجزء ده من الفيديو مش موجود")
    ref = await run_in_threadpool(_load, claims, request.cookies.get(ACCESS_COOKIE))
    if not slots.acquire(ref.user_id):
        raise RateLimitedError(code="STREAM_LIMIT", message="الفيديو مفتوح في أماكن كتير، اقفل واحد وجرّب تاني", retry_after=5)
    try:
        upstream = await _open_upstream(ref, byte_range)
    except BaseException:
        slots.release(ref.user_id)
        raise

    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
    }
    for name in ("content-length", "content-range"):
        if name in upstream.headers:
            headers[name.title()] = upstream.headers[name]
    return StreamingResponse(relay(upstream, ref.user_id), status_code=upstream.status_code, headers=headers, media_type="video/mp4")
