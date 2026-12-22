"""Zoom cloud recordings for lesson videos (SPEC §16 D6, Phase R2).

The teacher's Zoom account is reached through a Server-to-Server OAuth app (credentials in the
environment only: ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET, docs/DEPLOYMENT.md). This
module:

- keeps one access token per process and refreshes it a minute before it expires;
- lists cloud recordings by date range (Zoom allows at most a month per request) and reads one
  meeting's recording files;
- picks the MP4 to play (screen share with speaker view first);
- matches a pasted Zoom share / play link to a recording;
- gives the streaming endpoint (api/v1/zoom_stream.py) a fresh download URL and the token for it.

Every call is time-boxed and retried once (network error, 5xx, or a 401 after which the token is
fetched again). Tests swap the HTTP transport (`use_transport`). The download URL and the access
token never leave the server.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any
from urllib.parse import quote, urlparse

import httpx

from app.core.config import settings

# The MP4 to play, best first (Zoom's `recording_type`).
MP4_PREFERENCE = (
    "shared_screen_with_speaker_view",
    "shared_screen_with_speaker_view(CC)",
    "speaker_view",
    "shared_screen_with_gallery_view",
    "active_speaker",
    "shared_screen",
    "gallery_view",
)
TOKEN_REFRESH_MARGIN_S = 60.0
DOWNLOAD_URL_TTL_S = 30 * 60


class ZoomError(Exception):
    """Base for Zoom failures the API turns into an answer."""


class ZoomNotConfigured(ZoomError):
    pass


class ZoomUnavailable(ZoomError):
    """Zoom did not answer usefully (after one retry)."""


class ZoomRecordingGone(ZoomError):
    """The meeting or file is no longer in the account's cloud recordings."""


@dataclass(frozen=True)
class RecordingFile:
    id: str
    recording_type: str
    file_type: str
    file_size: int
    download_url: str
    play_url: str
    recording_start: datetime | None
    recording_end: datetime | None
    status: str

    @property
    def duration_s(self) -> int | None:
        if self.recording_start and self.recording_end:
            return max(0, round((self.recording_end - self.recording_start).total_seconds()))
        return None


@dataclass(frozen=True)
class Recording:
    uuid: str
    meeting_id: str
    topic: str
    start_time: datetime | None
    duration_min: int
    share_url: str
    files: tuple[RecordingFile, ...] = field(default_factory=tuple)

    def file(self, file_id: str) -> RecordingFile | None:
        return next((f for f in self.files if f.id == file_id), None)

    @property
    def best_mp4(self) -> RecordingFile | None:
        mp4s = [f for f in self.files if f.file_type.upper() == "MP4" and f.status in ("", "completed")]
        if not mp4s:
            return None
        rank = {kind: i for i, kind in enumerate(MP4_PREFERENCE)}
        return min(mp4s, key=lambda f: (rank.get(f.recording_type, len(rank)), -(f.file_size or 0)))


def _dt(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def parse_recording(raw: dict) -> Recording:
    files = tuple(
        RecordingFile(
            id=str(f.get("id") or ""), recording_type=str(f.get("recording_type") or ""), file_type=str(f.get("file_type") or ""),
            file_size=int(f.get("file_size") or 0), download_url=str(f.get("download_url") or ""), play_url=str(f.get("play_url") or ""),
            recording_start=_dt(f.get("recording_start")), recording_end=_dt(f.get("recording_end")), status=str(f.get("status") or ""),
        )
        for f in raw.get("recording_files") or []
        if f.get("id")
    )
    return Recording(
        uuid=str(raw.get("uuid") or ""), meeting_id=str(raw.get("id") or ""), topic=str(raw.get("topic") or ""),
        start_time=_dt(raw.get("start_time")), duration_min=int(raw.get("duration") or 0), share_url=str(raw.get("share_url") or ""),
        files=files,
    )


def meeting_path(uuid: str) -> str:
    """Zoom wants a meeting UUID that starts with "/" or contains "//" encoded twice."""
    once = quote(uuid, safe="")
    return quote(once, safe="") if uuid.startswith("/") or "//" in uuid else once


# ------------------------------------------------------------------------ share links ----

def link_key(url: str) -> str | None:
    """The comparable part of a Zoom recording link: the token after /rec/share/ or /rec/play/,
    without the host (us02web.zoom.us vs zoom.us), query (?startTime=…) or fragment."""
    try:
        parsed = urlparse(url.strip())
    except ValueError:
        return None
    host = (parsed.hostname or "").lower()
    if not (host == "zoom.us" or host.endswith(".zoom.us")):
        return None
    parts = [p for p in parsed.path.split("/") if p]
    if len(parts) >= 3 and parts[0] == "rec" and parts[1] in ("share", "play"):
        return f"{parts[1]}:{parts[2]}"
    return None


def is_zoom_link(url: str | None) -> bool:
    if not url:
        return False
    try:
        host = (urlparse(url.strip()).hostname or "").lower()
    except ValueError:
        return False
    return host == "zoom.us" or host.endswith(".zoom.us")


def match_link(url: str, recordings: list[Recording]) -> tuple[Recording, RecordingFile] | None:
    """The recording (and the file to play) a pasted share or play link points at."""
    key = link_key(url)
    if key is None:
        return None
    for rec in recordings:
        if link_key(rec.share_url) == key:
            best = rec.best_mp4
            return (rec, best) if best else None
        for f in rec.files:
            if link_key(f.play_url) == key:
                chosen = f if f.file_type.upper() == "MP4" else rec.best_mp4
                return (rec, chosen) if chosen else None
    return None


# ----------------------------------------------------------------------------- client ----

_transport: httpx.BaseTransport | None = None
_async_transport: httpx.AsyncBaseTransport | None = None


def use_transport(sync: httpx.BaseTransport | None = None, async_: httpx.AsyncBaseTransport | None = None) -> None:
    """Tests: send every Zoom request to these transports (None = the network)."""
    global _transport, _async_transport, _async_client
    _transport, _async_transport = sync, async_
    _async_client = None
    _token_cache.clear()
    _download_cache.clear()


class _TokenCache:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._token: str | None = None
        self._expires_at = 0.0

    def clear(self) -> None:
        with self._lock:
            self._token, self._expires_at = None, 0.0

    def get(self, *, force: bool = False) -> str:
        with self._lock:
            if not force and self._token and time.monotonic() < self._expires_at - TOKEN_REFRESH_MARGIN_S:
                return self._token
            self._token, self._expires_at = _fetch_token()
            return self._token


def _client() -> httpx.Client:
    return httpx.Client(transport=_transport, timeout=settings.zoom_timeout_seconds, follow_redirects=False)


def _fetch_token() -> tuple[str, float]:
    if not settings.zoom_configured:
        raise ZoomNotConfigured()
    last: Exception | None = None
    for _ in range(2):
        try:
            with _client() as c:
                r = c.post(
                    settings.zoom_oauth_url,
                    params={"grant_type": "account_credentials", "account_id": settings.zoom_account_id},
                    auth=(settings.zoom_client_id, settings.zoom_client_secret),
                )
            if r.status_code == 200:
                body = r.json()
                return str(body["access_token"]), time.monotonic() + float(body.get("expires_in") or 3600)
            if r.status_code < 500:
                raise ZoomUnavailable(f"oauth {r.status_code}")  # wrong credentials: retrying won't help
            last = ZoomUnavailable(f"oauth {r.status_code}")
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            last = exc
    raise ZoomUnavailable(str(last))


_token_cache = _TokenCache()


def access_token(*, force: bool = False) -> str:
    return _token_cache.get(force=force)


def _api_get(path: str, params: dict | None = None, *, gone_on_404: bool = False) -> dict:
    last: Exception | None = None
    force = False
    for _ in range(2):
        try:
            token = access_token(force=force)
            with _client() as c:
                r = c.get(f"{settings.zoom_api_base}{path}", params=params, headers={"Authorization": f"Bearer {token}"})
        except httpx.HTTPError as exc:
            last = exc
            continue
        if r.status_code == 200:
            return r.json()
        if r.status_code == 401:
            force, last = True, ZoomUnavailable("401")
            continue
        if r.status_code == 404 and gone_on_404:
            raise ZoomRecordingGone(path)
        if r.status_code >= 500 or r.status_code == 429:
            last = ZoomUnavailable(str(r.status_code))
            continue
        raise ZoomUnavailable(f"{r.status_code}")
    raise ZoomUnavailable(str(last))


def list_recordings(date_from: date, date_to: date) -> list[Recording]:
    """Cloud recordings of the account's user between two dates, newest first (month-sized requests)."""
    out: list[Recording] = []
    end = date_to
    while end >= date_from:
        start = max(date_from, end - timedelta(days=30))
        token = ""
        while True:
            params = {"from": start.isoformat(), "to": end.isoformat(), "page_size": 300}
            if token:
                params["next_page_token"] = token
            body = _api_get("/users/me/recordings", params)
            out.extend(parse_recording(m) for m in body.get("meetings") or [])
            token = body.get("next_page_token") or ""
            if not token:
                break
        end = start - timedelta(days=1)
    seen: set[str] = set()
    unique = [r for r in out if not (r.uuid in seen or seen.add(r.uuid))]
    return sorted(unique, key=lambda r: r.start_time.timestamp() if r.start_time else 0.0, reverse=True)


def meeting_recording(meeting_uuid: str) -> Recording:
    return parse_recording(_api_get(f"/meetings/{meeting_path(meeting_uuid)}/recordings", gone_on_404=True))


def find_by_link(url: str, *, today: date | None = None) -> tuple[Recording, RecordingFile] | None:
    today = today or date.today()
    return match_link(url, list_recordings(today - timedelta(days=31 * settings.zoom_match_months), today))


def check_connection() -> None:
    """Raises ZoomError unless the credentials work (a token and one small listing)."""
    today = date.today()
    access_token(force=True)
    _api_get("/users/me/recordings", {"from": (today - timedelta(days=1)).isoformat(), "to": today.isoformat(), "page_size": 1})


# ------------------------------------------------------------------------- streaming ----

class _DownloadCache:
    """Download URLs per (meeting, file), so a seek (a new Range request) doesn't ask Zoom's API again."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._items: dict[tuple[str, str], tuple[str, float]] = {}

    def clear(self) -> None:
        with self._lock:
            self._items.clear()

    def get(self, key: tuple[str, str]) -> str | None:
        with self._lock:
            item = self._items.get(key)
            return item[0] if item and item[1] > time.monotonic() else None

    def put(self, key: tuple[str, str], url: str) -> None:
        with self._lock:
            if len(self._items) > 2000:
                self._items.clear()
            self._items[key] = (url, time.monotonic() + DOWNLOAD_URL_TTL_S)

    def drop(self, key: tuple[str, str]) -> None:
        with self._lock:
            self._items.pop(key, None)


_download_cache = _DownloadCache()


def download_url(meeting_uuid: str, file_id: str, *, fresh: bool = False) -> str:
    key = (meeting_uuid, file_id)
    if not fresh and (cached := _download_cache.get(key)):
        return cached
    rec = meeting_recording(meeting_uuid)
    f = rec.file(file_id)
    if f is None or not f.download_url:
        raise ZoomRecordingGone(file_id)
    _download_cache.put(key, f.download_url)
    return f.download_url


def forget_download_url(meeting_uuid: str, file_id: str) -> None:
    _download_cache.drop((meeting_uuid, file_id))


_async_client: httpx.AsyncClient | None = None


def stream_client() -> httpx.AsyncClient:
    """The streaming endpoint's own connection pool to Zoom, apart from everything else."""
    global _async_client
    if _async_client is None:
        _async_client = httpx.AsyncClient(
            transport=_async_transport,
            timeout=httpx.Timeout(settings.zoom_timeout_seconds, read=60.0),
            follow_redirects=True,
            limits=httpx.Limits(max_connections=settings.zoom_stream_max_total + 5, max_keepalive_connections=10),
        )
    return _async_client
