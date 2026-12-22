"""Lesson video playback (docs/dr-soad/SECURITY.md B4): students never receive a lesson's stored
recording URL. The lesson API returns only what the player needs:

- Bunny Stream (the recommended host, DECISIONS.md SEC-7): a token-signed embed URL that expires
  (`BUNNY_STREAM_TOKEN_KEY` = the library's "Embed view token authentication" key). Without the key
  the embed is unsigned, which only plays if token authentication is off for that library.
- Cloudflare Stream: recognised and embedded; signed tokens need the RS256 signing key and the
  `cryptography` package (SECURITY.md, "Video plan"), so the embed is unsigned today.
- YouTube / Google Drive: the provider's embed URL (its video id is visible by nature; use Bunny for
  paid content).
- Anything else (Zoom cloud recordings, other links): no URL in the JSON; the player gets
  `open_url`, an access-checked, audited redirect (`GET /me/lessons/{id}/recording`).

A lesson linked to a Zoom cloud recording (Phase R2) is not a URL at all: it plays in the page's own
player from the streaming endpoint (services/zoom.py, api/v1/zoom_stream.py), kind "stream".

Watch tracking (services/lesson_watch.py) needs a player the lesson page can read: our own player
(Zoom recordings) and YouTube's IFrame API — TRACKED_SOURCES. Drive embeds, Bunny / Cloudflare (no
adapter yet) and Zoom links not yet matched to a recording play or open, but never complete.
"""

from __future__ import annotations

import hashlib
import re
import time
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

from app.core.config import settings
from app.schemas.courses import RecordingOut

_YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com"}
_DRIVE_HOSTS = {"drive.google.com"}
_BUNNY_HOSTS = {"iframe.mediadelivery.net", "player.mediadelivery.net", "video.bunnycdn.com"}
_BUNNY_PATH = re.compile(r"^/(?:embed|play)/(\d+)/([0-9a-fA-F-]{36})")
_CF_STREAM_HOST = re.compile(r"^(?:customer-[a-z0-9]+\.cloudflarestream\.com|watch\.cloudflarestream\.com|iframe\.videodelivery\.net)$")
_CF_UID = re.compile(r"^/([0-9a-f]{32})(?:/|$)")


TRACKED_SOURCES = frozenset({"zoom", "youtube"})


def kind_of(url: str | None) -> str | None:
    """The provider kind of a stored recording URL (None without one); same rules as playback()."""
    result = playback(url, open_url="", now=0)
    return result.kind if result else None


def lesson_source(lesson) -> str | None:
    """Where a lesson's video comes from: "zoom" (a linked cloud recording, our player), "zoom_link"
    (a Zoom link not matched yet: audited redirect), or the URL's kind (youtube, drive, bunny,
    cfstream, other). None without a video."""
    if lesson.zoom_file_id:
        return "zoom"
    kind = kind_of(lesson.recording_url)
    return "zoom_link" if kind == "zoom" else kind


def is_tracked(lesson) -> bool:
    return lesson_source(lesson) in TRACKED_SOURCES


def bunny_embed_url(library_id: str, video_id: str, *, token_key: str, expires: int) -> str:
    """Bunny Stream embed URL, token-signed when a key is set: token = sha256_hex(key + video_id + expires)."""
    base = f"https://iframe.mediadelivery.net/embed/{library_id}/{video_id}"
    if not token_key:
        return base
    token = hashlib.sha256(f"{token_key}{video_id}{expires}".encode()).hexdigest()
    return f"{base}?token={token}&expires={expires}"


def playback(url: str | None, *, open_url: str, now: float | None = None) -> RecordingOut | None:
    """What a student's player gets for a stored recording URL; never the URL itself."""
    if not url:
        return None
    try:
        parsed = urlparse(url.strip())
    except ValueError:
        return RecordingOut(kind="other", embed_url=None, open_url=open_url, expires_at=None)
    host = (parsed.hostname or "").lower()

    if host in _BUNNY_HOSTS and (match := _BUNNY_PATH.match(parsed.path)):
        expires = int(now if now is not None else time.time()) + settings.video_token_ttl_seconds
        embed = bunny_embed_url(match.group(1), match.group(2), token_key=settings.bunny_stream_token_key, expires=expires)
        signed = bool(settings.bunny_stream_token_key)
        return RecordingOut(
            kind="bunny", embed_url=embed, open_url=None,
            expires_at=datetime.fromtimestamp(expires, tz=timezone.utc) if signed else None,
        )
    if _CF_STREAM_HOST.match(host) and (match := _CF_UID.match(parsed.path)):
        return RecordingOut(kind="cfstream", embed_url=f"https://iframe.videodelivery.net/{match.group(1)}", open_url=None, expires_at=None)
    if host in _YOUTUBE_HOSTS:
        video_id = None
        if host == "youtu.be":
            video_id = parsed.path.lstrip("/").split("/")[0] or None
        else:
            video_id = (parse_qs(parsed.query).get("v") or [None])[0]
            if not video_id and (embed_match := re.search(r"/(?:embed|live|shorts)/([\w-]+)", parsed.path)):
                video_id = embed_match.group(1)
        if video_id and re.fullmatch(r"[\w-]{6,20}", video_id):
            return RecordingOut(kind="youtube", embed_url=f"https://www.youtube-nocookie.com/embed/{video_id}", open_url=None, expires_at=None)
    if host in _DRIVE_HOSTS and (drive_match := re.search(r"/d/([\w-]+)", parsed.path)):
        return RecordingOut(kind="drive", embed_url=f"https://drive.google.com/file/d/{drive_match.group(1)}/preview", open_url=None, expires_at=None)
    kind = "zoom" if host.endswith("zoom.us") else "other"
    return RecordingOut(kind=kind, embed_url=None, open_url=open_url, expires_at=None)
