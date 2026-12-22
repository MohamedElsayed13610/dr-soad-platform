"""R2 (docs/dr-soad/PHASE-R.md R2.1-8, 11-12; SPEC §16 D6): Zoom cloud recordings played in the
lesson page. Zoom's API and download servers are faked (httpx.MockTransport); nothing reaches the
network."""

import io
import re
from datetime import date, datetime, timedelta
from urllib.parse import unquote

import anyio
import httpx
import pytest

from app.api.v1 import zoom_stream
from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.core.security import create_stream_token, decode_access_token, decode_stream_token
from app.core.time import utcnow
from app.models.courses import Lesson, LessonWatch
from app.models.identity import AuthSession
from app.services import zoom
from tests.test_lesson_watch_r2 import _course_row, _lesson, _stage_student

VIDEO = bytes(range(256)) * 4  # 1024 bytes
UUID_A = "aBc/DeF//gh=="  # needs double encoding
UUID_B = "Plain123=="
TODAY = date.today()
DAY_A = (TODAY - timedelta(days=21)).isoformat()
DAY_B = (TODAY - timedelta(days=32)).isoformat()


def _meeting(uuid, topic, start, *, files):
    return {"uuid": uuid, "id": 111, "topic": topic, "start_time": start, "duration": 20,
            "share_url": f"https://us02web.zoom.us/rec/share/SHARE-{topic.replace(' ', '')}", "recording_files": files}


def _file(fid, kind, ftype="MP4", size=len(VIDEO)):
    return {"id": fid, "recording_type": kind, "file_type": ftype, "file_size": size, "status": "completed",
            "download_url": f"https://zoom.us/rec/download/{fid}", "play_url": f"https://zoom.us/rec/play/PLAY-{fid}",
            "recording_start": "2026-12-01T10:00:00Z", "recording_end": "2026-12-01T10:20:00Z"}


class FakeZoom:
    def __init__(self):
        self.meetings = {
            UUID_A: _meeting(UUID_A, "EST Lesson 3", f"{DAY_A}T10:00:00Z", files=[
                _file("gal", "gallery_view"), _file("audio", "audio_only", "M4A"),
                _file("best", "shared_screen_with_speaker_view"), _file("spk", "speaker_view"),
            ]),
            UUID_B: _meeting(UUID_B, "SAT Lesson 1", f"{DAY_B}T10:00:00Z", files=[_file("only", "active_speaker")]),
        }
        self.tokens = 0
        self.expires_in = 3600
        self.reject_token: str | None = None  # answer 401 to this token once
        self.api_500 = 0  # answer 500 to the next N API calls
        self.calls: list[str] = []
        self.downloads: list[str | None] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        url = request.url
        self.calls.append(f"{request.method} {url.host}{url.raw_path.decode()}")
        if url.host == "zoom.us" and url.path == "/oauth/token":
            self.tokens += 1
            return httpx.Response(200, json={"access_token": f"tok{self.tokens}", "expires_in": self.expires_in})
        if url.host == "cdn.zoom.test":  # Zoom's signed file host: no token (httpx drops it on the redirect)
            self.downloads.append(request.headers.get("range"))
            return _ranged(request.headers.get("range"))
        auth = request.headers.get("authorization", "")
        if not auth.startswith("Bearer tok"):
            return httpx.Response(401)
        if self.reject_token and auth == f"Bearer {self.reject_token}":
            self.reject_token = None
            return httpx.Response(401)
        if url.host == "api.zoom.us":
            if self.api_500:
                self.api_500 -= 1
                return httpx.Response(500)
            if url.path == "/v2/users/me/recordings":
                meetings = [m for m in self.meetings.values() if url.params["from"] <= m["start_time"][:10] <= url.params["to"]]
                return httpx.Response(200, json={"meetings": meetings, "next_page_token": ""})
            match = re.fullmatch(r"/v2/meetings/(.+)/recordings", url.raw_path.decode().split("?")[0])
            if match:
                uuid = unquote(unquote(match.group(1)))
                meeting = self.meetings.get(uuid)
                return httpx.Response(200, json=meeting) if meeting else httpx.Response(404, json={"code": 3301})
        if url.host == "zoom.us" and url.path.startswith("/rec/download/"):
            fid = url.path.rsplit("/", 1)[1]
            if not any(f["id"] == fid for m in self.meetings.values() for f in m["recording_files"]):
                return httpx.Response(404)
            return httpx.Response(302, headers={"location": f"https://cdn.zoom.test/{fid}.mp4?sig=x"})
        return httpx.Response(404)


class _Body(httpx.SyncByteStream, httpx.AsyncByteStream):
    """A body that arrives as a stream, like a real download (a plain bytes body is read at once)."""

    def __init__(self, data: bytes) -> None:
        self.data = data

    def __iter__(self):
        yield self.data

    async def __aiter__(self):
        yield self.data


def _ranged(header):
    total = len(VIDEO)
    if not header:
        return httpx.Response(200, stream=_Body(VIDEO), headers={"content-length": str(total), "content-type": "video/mp4", "x-amz-secret": "s"})
    start_s, end_s = re.fullmatch(r"bytes=(\d*)-(\d*)", header).groups()
    if start_s == "":
        start, end = total - int(end_s), total - 1
    else:
        start, end = int(start_s), min(int(end_s) if end_s else total - 1, total - 1)
    if start >= total:
        return httpx.Response(416)
    body = VIDEO[start:end + 1]
    return httpx.Response(206, stream=_Body(body), headers={"content-range": f"bytes {start}-{end}/{total}", "content-length": str(len(body))})


@pytest.fixture
def fake_zoom(monkeypatch):
    fake = FakeZoom()
    monkeypatch.setattr(settings, "zoom_account_id", "acc")
    monkeypatch.setattr(settings, "zoom_client_id", "cid")
    monkeypatch.setattr(settings, "zoom_client_secret", "secret")
    transport = httpx.MockTransport(fake.handler)
    zoom.use_transport(transport, transport)
    zoom_stream.slots.clear()
    yield fake
    zoom.use_transport(None, None)
    zoom_stream.slots.clear()


def _linked_lesson(admin_client, db, code, *, meeting=UUID_A, file_id="best"):
    student, own, _, me = _stage_student(admin_client, db, code)
    lesson = _lesson(db, _course_row(db, own), "Ratios & Percent", None)
    lesson.zoom_meeting_uuid, lesson.zoom_file_id, lesson.video_duration_s = meeting, file_id, 1200
    db.commit()
    return student, lesson, me


def _src(me, lesson):
    r = me.get(f"/api/v1/me/lessons/{lesson.id}/playback")
    assert r.status_code == 200, r.text
    return r.json()["src"]


# ------------------------------------------------------------------------ the service ----

def test_the_token_is_cached_and_refreshed(fake_zoom):
    assert zoom.access_token() == "tok1"
    assert zoom.access_token() == "tok1"  # cached
    fake_zoom.expires_in = 30  # inside the refresh margin: fetched again every time
    assert zoom.access_token(force=True) == "tok2"
    assert zoom.access_token() == "tok3"
    fake_zoom.expires_in = 3600
    zoom.access_token(force=True)
    fake_zoom.reject_token = "tok4"  # Zoom revoked it early: one new token, one retry
    assert zoom.meeting_recording(UUID_B).topic == "SAT Lesson 1"
    assert fake_zoom.tokens == 5


def test_a_failing_call_is_retried_once(fake_zoom):
    fake_zoom.api_500 = 1
    assert zoom.meeting_recording(UUID_B).uuid == UUID_B
    fake_zoom.api_500 = 2
    with pytest.raises(zoom.ZoomUnavailable):
        zoom.meeting_recording(UUID_B)


def test_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "zoom_client_secret", "")
    with pytest.raises(zoom.ZoomNotConfigured):
        zoom.access_token(force=True)


def test_list_by_date_range_in_month_steps(fake_zoom):
    found = zoom.list_recordings(TODAY - timedelta(days=90), TODAY)
    assert [r.topic for r in found] == ["EST Lesson 3", "SAT Lesson 1"]  # newest first, no duplicates
    assert sum("users/me/recordings" in c for c in fake_zoom.calls) == 3  # Zoom allows a month per call
    assert zoom.list_recordings(TODAY - timedelta(days=20), TODAY) == []


def test_the_mp4_to_play(fake_zoom):
    rec = zoom.meeting_recording(UUID_A)  # a UUID with "//" is encoded twice
    assert rec.best_mp4.id == "best" and rec.best_mp4.duration_s == 1200
    assert any("aBc%252FDeF%252F%252Fgh%253D%253D" in c for c in fake_zoom.calls)
    only_audio = zoom.parse_recording({"uuid": "x", "recording_files": [_file("a", "audio_only", "M4A")]})
    assert only_audio.best_mp4 is None


def test_a_deleted_recording(fake_zoom):
    del fake_zoom.meetings[UUID_B]
    with pytest.raises(zoom.ZoomRecordingGone):
        zoom.meeting_recording(UUID_B)


def test_share_link_matching():
    recs = [zoom.parse_recording(_meeting(UUID_A, "EST Lesson 3", f"{DAY_A}T10:00:00Z", files=[_file("best", "shared_screen_with_speaker_view"), _file("spk", "speaker_view")]))]
    by_share = zoom.match_link("https://zoom.us/rec/share/SHARE-ESTLesson3?startTime=1733047200000", recs)
    assert by_share and (by_share[0].uuid, by_share[1].id) == (UUID_A, "best")
    by_play = zoom.match_link("https://us06web.zoom.us/rec/play/PLAY-spk", recs)
    assert by_play and by_play[1].id == "spk"  # the file the link points at
    assert zoom.match_link("https://zoom.us/rec/share/OTHER", recs) is None
    assert zoom.match_link("https://evil.example/rec/share/SHARE-ESTLesson3", recs) is None
    assert zoom.link_key("https://zoom.us/j/123456") is None


# --------------------------------------------------------------------------- admin ----

def test_status_and_connection_test(admin_client, fake_zoom, monkeypatch):
    assert admin_client.get("/api/v1/admin/zoom/status").json() == {"configured": True, "connected": None}
    assert admin_client.post("/api/v1/admin/zoom/test").json() == {"configured": True, "connected": True}
    monkeypatch.setattr(settings, "zoom_account_id", "")
    assert admin_client.post("/api/v1/admin/zoom/test").json() == {"configured": False, "connected": False}


def test_the_recordings_picker(admin_client, fake_zoom):
    r = admin_client.get("/api/v1/admin/zoom/recordings", params={"from": (TODAY - timedelta(days=60)).isoformat(), "to": TODAY.isoformat(), "q": "est"})
    assert r.status_code == 200, r.text
    assert [(x["topic"], x["file_id"], x["duration_s"]) for x in r.json()] == [("EST Lesson 3", "best", 1200)]
    assert "download" not in r.text  # never the download URL
    bad = admin_client.get("/api/v1/admin/zoom/recordings", params={"from": "2026-12-31", "to": "2026-01-01"})
    assert bad.status_code == 422


def test_pasting_a_share_link_finds_the_recording(admin_client, fake_zoom):
    r = admin_client.post("/api/v1/admin/zoom/match", json={"url": "https://us02web.zoom.us/rec/share/SHARE-SATLesson1"})
    assert r.status_code == 200, r.text
    assert (r.json()["meeting_uuid"], r.json()["file_id"]) == (UUID_B, "only")
    assert admin_client.post("/api/v1/admin/zoom/match", json={"url": "https://zoom.us/rec/share/NOPE"}).json()["error"]["code"] == "ZOOM_NO_MATCH"
    assert admin_client.post("/api/v1/admin/zoom/match", json={"url": "https://www.youtube.com/watch?v=x"}).status_code == 422


def test_linking_a_lesson_stores_ids_not_urls(admin_client, db_session, fake_zoom):
    _, own, _, _ = _stage_student(admin_client, db_session, "DS-R20101")
    lesson = _lesson(db_session, _course_row(db_session, own), "Lesson", "https://us02web.zoom.us/rec/share/old")
    db_session.commit()

    before = admin_client.get(f"/api/v1/admin/courses/{own}").json()["sections"][0]["lessons"][0]["video"]
    assert (before["source"], before["tracked"]) == ("zoom_link", False)  # «لسه لينك Zoom»

    r = admin_client.patch(f"/api/v1/admin/lessons/{lesson.id}", json={"zoom": {"meeting_uuid": UUID_A, "file_id": "best"}})
    assert r.status_code == 200, r.text
    video = r.json()["sections"][0]["lessons"][0]["video"]
    assert (video["source"], video["tracked"], video["zoom_topic"], video["duration_s"]) == ("zoom", True, "EST Lesson 3", 1200)
    db_session.expire_all()
    row = db_session.get(Lesson, lesson.id)
    assert (row.zoom_meeting_uuid, row.zoom_file_id, row.recording_url, row.duration_minutes) == (UUID_A, "best", None, 20)
    assert "rec/download" not in r.text

    audio = admin_client.patch(f"/api/v1/admin/lessons/{lesson.id}", json={"zoom": {"meeting_uuid": UUID_A, "file_id": "audio"}})
    assert audio.json()["error"]["code"] == "ZOOM_FILE_NOT_VIDEO"
    gone = admin_client.patch(f"/api/v1/admin/lessons/{lesson.id}", json={"zoom": {"meeting_uuid": "nope==", "file_id": "best"}})
    assert gone.json()["error"]["code"] == "ZOOM_RECORDING_NOT_FOUND"

    youtube = admin_client.patch(f"/api/v1/admin/lessons/{lesson.id}", json={"recording_url": "https://youtu.be/dQw4w9WgXcQ"})
    assert youtube.json()["sections"][0]["lessons"][0]["video"]["source"] == "youtube"
    db_session.expire_all()
    assert db_session.get(Lesson, lesson.id).zoom_file_id is None


def test_linking_without_zoom_connected(admin_client, db_session, monkeypatch):
    monkeypatch.setattr(settings, "zoom_account_id", "")
    _, own, _, _ = _stage_student(admin_client, db_session, "DS-R20102")
    lesson = _lesson(db_session, _course_row(db_session, own), "Lesson", None)
    db_session.commit()
    r = admin_client.patch(f"/api/v1/admin/lessons/{lesson.id}", json={"zoom": {"meeting_uuid": UUID_A, "file_id": "best"}})
    assert (r.status_code, r.json()["error"]["code"]) == (409, "ZOOM_NOT_CONFIGURED")


def test_the_one_off_command_matches_old_links(admin_client, db_session, fake_zoom):
    from app.cli import match_zoom_links

    _, own, _, _ = _stage_student(admin_client, db_session, "DS-R20103")
    course = _course_row(db_session, own)
    hit = _lesson(db_session, course, "Old link", "https://us02web.zoom.us/rec/share/SHARE-ESTLesson3")
    miss = _lesson(db_session, course, "Lost link", "https://us02web.zoom.us/rec/share/LOST", position=1)
    db_session.commit()

    out = io.StringIO()
    assert match_zoom_links.run(apply=False, today=TODAY, out=out) == (1, 1)
    db_session.expire_all()
    assert db_session.get(Lesson, hit.id).zoom_file_id is None  # report only
    assert match_zoom_links.run(apply=True, today=TODAY, out=out) == (1, 1)
    db_session.expire_all()
    assert db_session.get(Lesson, hit.id).zoom_file_id == "best"
    assert db_session.get(Lesson, miss.id).recording_url.endswith("/LOST")
    report = out.getvalue()
    assert f"NOT matched  lesson {miss.id}" in report and "rec/share" not in report


# ----------------------------------------------------------------- playback and stream ----

def test_playback_gives_a_signed_link_to_our_stream(admin_client, db_session, fake_zoom):
    student, lesson, me = _linked_lesson(admin_client, db_session, "DS-R20201")
    r = me.get(f"/api/v1/me/lessons/{lesson.id}/playback")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["src"].startswith("/api/v1/storage/zoom/recording.mp4?token=")
    assert body["duration_s"] == 1200
    expires = datetime.fromisoformat(body["expires_at"].replace("Z", "+00:00"))
    assert expires <= utcnow() + timedelta(hours=6, seconds=5)
    assert "zoom.us" not in r.text


def test_range_requests_through_the_stream(admin_client, db_session, fake_zoom):
    _, lesson, me = _linked_lesson(admin_client, db_session, "DS-R20202")
    src = _src(me, lesson)

    full = me.get(src)
    assert full.status_code == 200 and full.content == VIDEO
    assert (full.headers["accept-ranges"], full.headers["content-length"]) == ("bytes", "1024")
    assert full.headers["cache-control"] == "private, no-store"
    assert "x-amz-secret" not in full.headers and "location" not in full.headers

    for header, start, end in (("bytes=0-99", 0, 99), ("bytes=500-599", 500, 599), ("bytes=-100", 924, 1023), ("bytes=1000-", 1000, 1023)):
        part = me.get(src, headers={"Range": header})
        assert part.status_code == 206, (header, part.text)
        assert part.headers["content-range"] == f"bytes {start}-{end}/1024"
        assert part.content == VIDEO[start:end + 1]
    assert me.get(src, headers={"Range": "bytes=5000-"}).status_code == 416
    assert me.get(src, headers={"Range": "items=0-1"}).status_code == 416
    # One API lookup for all of them: seeking doesn't ask Zoom's API again.
    assert sum("/v2/meetings/" in c for c in fake_zoom.calls) == 1
    assert zoom_stream.slots.total == 0  # every stream gave its slot back


def test_the_token_is_for_one_student_one_lesson_one_login(admin_client, db_session, fake_zoom):
    student, lesson, me = _linked_lesson(admin_client, db_session, "DS-R20203")
    src = _src(me, lesson)
    token = src.split("token=", 1)[1]
    claims = decode_stream_token(token)

    _, _, other_me = _linked_lesson(admin_client, db_session, "DS-R20204")
    assert other_me.get(src).status_code == 403  # another student's browser

    wrong_lesson = create_stream_token(user_id=student.id, lesson_id=lesson.id + 999, family_id=claims["fam"], expires=utcnow() + timedelta(hours=1))
    assert me.get(f"/api/v1/storage/zoom/recording.mp4?token={wrong_lesson}").status_code == 404

    tampered = token[:-4] + ("AAAA" if not token.endswith("AAAA") else "BBBB")
    assert me.get(f"/api/v1/storage/zoom/recording.mp4?token={tampered}").status_code == 401

    expired = create_stream_token(user_id=student.id, lesson_id=lesson.id, family_id=claims["fam"], expires=utcnow() - timedelta(seconds=1))
    assert me.get(f"/api/v1/storage/zoom/recording.mp4?token={expired}").json()["error"]["code"] == "STREAM_TOKEN_INVALID"

    access = me._client.cookies.get("access_token")
    assert me.get(f"/api/v1/storage/zoom/recording.mp4?token={access}").status_code == 401  # not a stream token
    with pytest.raises(Exception):
        decode_access_token(token)  # and a stream token is no access token

    # Logging out ends the login: its links stop working.
    db_session.query(AuthSession).filter_by(user_id=student.id).update({"revoked_at": utcnow()})
    db_session.commit()
    assert me.get(src).status_code == 401


def test_no_access_no_playback(admin_client, db_session, fake_zoom):
    _, lesson, _ = _linked_lesson(admin_client, db_session, "DS-R20205")
    from tests.test_groups import _make_student
    from tests.test_groups_p1 import _login

    _make_student(db_session, "DS-R20206")
    outsider = _login("DS-R20206")
    assert outsider.get(f"/api/v1/me/lessons/{lesson.id}/playback").status_code == 404


def test_stream_caps(admin_client, db_session, fake_zoom, monkeypatch):
    student, lesson, me = _linked_lesson(admin_client, db_session, "DS-R20207")
    src = _src(me, lesson)
    zoom_stream.slots.acquire(student.id)
    zoom_stream.slots.acquire(student.id)
    r = me.get(src, headers={"Range": "bytes=0-9"})
    assert (r.status_code, r.json()["error"]["code"]) == (429, "STREAM_LIMIT")
    assert admin_client.get("/api/v1/health").json()["streams_active"] == 2
    zoom_stream.slots.release(student.id)
    assert me.get(src, headers={"Range": "bytes=0-9"}).status_code == 206

    monkeypatch.setattr(settings, "zoom_stream_max_total", 1)  # the one left open fills the server
    assert me.get(src, headers={"Range": "bytes=0-9"}).status_code == 429


def test_the_browser_leaving_closes_zoom_s_connection():
    class Upstream:
        closed = False

        async def aiter_raw(self, size):
            for _ in range(100):
                yield b"x" * size

        async def aclose(self):
            Upstream.closed = True

    zoom_stream.slots.clear()
    assert zoom_stream.slots.acquire(7)

    async def watch_a_bit():
        body = zoom_stream.relay(Upstream(), 7)
        assert len(await body.__anext__()) == zoom_stream.CHUNK
        await body.aclose()  # what Starlette does when the client disconnects

    anyio.run(watch_a_bit)
    assert Upstream.closed and zoom_stream.slots.of(7) == 0 and zoom_stream.slots.total == 0


def test_a_recording_deleted_from_zoom(admin_client, db_session, fake_zoom):
    _, lesson, me = _linked_lesson(admin_client, db_session, "DS-R20208", meeting=UUID_B, file_id="only")
    src = _src(me, lesson)
    del fake_zoom.meetings[UUID_B]
    r = me.get(src, headers={"Range": "bytes=0-9"})
    assert (r.status_code, r.json()["error"]["message"]) == (410, "التسجيل ده مش متاح دلوقتي. كلّم د. سعاد.")
    db_session.expire_all()
    assert db_session.get(Lesson, lesson.id).zoom_missing_at is not None

    detail = me.get(f"/api/v1/me/lessons/{lesson.id}").json()
    assert detail["recording"] == {"kind": "stream", "embed_url": None, "open_url": None, "expires_at": None, "missing": True}
    assert me.get(f"/api/v1/me/lessons/{lesson.id}/playback").status_code == 410
    course_id = detail["course_id"]
    video = admin_client.get(f"/api/v1/admin/courses/{course_id}").json()["sections"][0]["lessons"][0]["video"]
    assert video["missing"] is True  # «التسجيل اتمسح من Zoom»


def test_token_issuing_is_rate_limited(admin_client, db_session, fake_zoom):
    _, lesson, me = _linked_lesson(admin_client, db_session, "DS-R20209")
    rate_limiter.clear()
    codes = [me.get(f"/api/v1/me/lessons/{lesson.id}/playback").status_code for _ in range(31)]
    assert codes[:30] == [200] * 30 and codes[30] == 429


def test_watching_a_stream_completes_the_lesson(admin_client, db_session, fake_zoom):
    """The stream itself proves nothing; completion still comes from the heartbeat."""
    student, lesson, me = _linked_lesson(admin_client, db_session, "DS-R20210")
    me.get(_src(me, lesson))
    assert db_session.query(LessonWatch).filter_by(user_id=student.id).count() == 0  # heartbeat: test_lesson_watch_r2.py
