"""R2 (docs/dr-soad/PHASE-R.md; SPEC §16 D5-D7): server-side watch tracking, the «الدروس» notebooks,
review lessons, untracked videos. Zoom streaming: test_zoom_r2.py."""

import importlib.util
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import text

from app.core.rate_limit import rate_limiter
from app.core.time import utcnow
from app.models.courses import CourseStage, CourseTrack, Lesson, LessonProgress, LessonWatch, Section, WatchCompletion
from app.services import lesson_watch as lw
from tests.test_groups import _make_student
from tests.test_groups_p1 import _add, _course, _login

YOUTUBE = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
ZOOM = "https://us02web.zoom.us/rec/share/abcDEF123"
DRIVE = "https://drive.google.com/file/d/1AbCdEfGhIjK/view"
T0 = utcnow().replace(microsecond=0)


def _watch(**kw) -> LessonWatch:
    return LessonWatch(**{"max_position_s": 0.0, "watched_s": 0.0, "last_position_s": 0.0, **kw})


def _play(watch, pings, *, duration=600.0, admin_minutes=10):
    """pings: (seconds after T0, position). Returns the pings that completed the lesson."""
    return [
        at for at, pos in pings
        if lw.apply_ping(watch, position_s=pos, reported_duration_s=duration, admin_minutes=admin_minutes, now=T0 + timedelta(seconds=at))
    ]


# ------------------------------------------------------------------------ credit maths ----

def test_normal_play_is_credited_and_completes_at_90_percent():
    w = _watch()
    done = _play(w, [(t, t) for t in range(0, 601, 10)])
    assert done == [540]  # 90 % of 600 s, on the ping that reached it
    assert w.first_completed_at == T0 + timedelta(seconds=540)
    assert w.completion == WatchCompletion.watched
    assert w.watched_s == pytest.approx(600) and w.max_position_s == pytest.approx(600)


def test_a_pause_banks_nothing():
    w = _watch()
    _play(w, [(0, 0), (10, 10), (20, 20)])
    # Paused for ten minutes, then a forged jump on resume: the gap counts as 30 s at most.
    _play(w, [(620, 400)])
    assert w.max_position_s == pytest.approx(20 + 30 * lw.CREDIT_RATE + lw.CREDIT_GRACE_S)
    # Resumed honestly from where it stopped: credited as usual.
    w2 = _watch()
    _play(w2, [(0, 0), (10, 10), (20, 20), (620, 20), (630, 30)])
    assert w2.watched_s == pytest.approx(30)


def test_replaying_earns_nothing():
    w = _watch()
    _play(w, [(t, t) for t in range(0, 301, 10)])
    before = w.watched_s
    _play(w, [(310 + t, t) for t in range(0, 301, 10)])  # back to 0:00 and watched again
    assert w.watched_s == pytest.approx(before)
    assert w.first_completed_at is None
    assert w.last_position_s == pytest.approx(300)


def test_a_forged_position_earns_only_the_time_budget():
    w = _watch()
    _play(w, [(0, 0), (10, 590)])  # 10 s later "at 9:50"
    assert w.max_position_s == pytest.approx(10 * lw.CREDIT_RATE + lw.CREDIT_GRACE_S)
    assert w.last_position_s == pytest.approx(w.max_position_s)  # resumes where the credit reached
    assert w.first_completed_at is None
    _play(w, [(11, 10_000)])  # past the end: clamped to the duration, still only the budget
    assert w.max_position_s <= 600


def test_two_tabs_share_one_budget():
    w = _watch()
    # Tab A plays from 0, tab B from where A will be; both ping every 10 s, 5 s apart.
    pings = []
    for i in range(30):
        pings.append((i * 10, i * 10))  # A
        pings.append((i * 10 + 5, 300 + i * 10))  # B
    _play(w, sorted(pings))
    # Each ping may credit only what 5 s since the other tab's ping allow; A's pings earn nothing
    # (behind the furthest point) but still use up the window. One tab alone would get 295 s.
    assert w.watched_s == pytest.approx(30 * (5 * lw.CREDIT_RATE + lw.CREDIT_GRACE_S))
    assert w.watched_s < 2 * 295  # nowhere near double


def test_two_times_speed_is_credited_in_full_and_faster_is_capped():
    w = _watch()
    done = _play(w, [(t, 2 * t) for t in range(0, 301, 10)])  # 2×: 20 s of video per 10 s
    assert done == [270] and w.watched_s == pytest.approx(600)
    w3 = _watch()
    _play(w3, [(t, 3 * t) for t in range(0, 101, 10)])  # 3× (forged): capped at 2× + 5 s a ping
    assert w3.watched_s == pytest.approx(10 * (10 * lw.CREDIT_RATE + lw.CREDIT_GRACE_S))


def test_a_forged_short_duration_cannot_make_a_long_lesson_quick():
    w = _watch()
    _play(w, [(t, t) for t in range(0, 61, 10)], duration=30, admin_minutes=20)
    assert w.duration_s == pytest.approx(600)  # half the admin's 20 minutes
    assert w.first_completed_at is None


def test_the_duration_is_fixed_by_the_first_report():
    w = _watch()
    _play(w, [(0, 0)], duration=600, admin_minutes=10)
    _play(w, [(10, 10)], duration=60, admin_minutes=10)
    assert w.duration_s == pytest.approx(600)


def test_an_admin_who_rounded_the_minutes_up_does_not_block_completion():
    w = _watch()
    done = _play(w, [(t, t) for t in range(0, 301, 10)], duration=300, admin_minutes=6)
    assert done == [270]


def test_completion_happens_once():
    w = _watch()
    first = _play(w, [(t, t) for t in range(0, 601, 10)])
    again = _play(w, [(700 + t, t) for t in range(0, 601, 10)])
    assert (first, again) == ([540], [])


# ---------------------------------------------------------------------------- the API ----

def _lesson(db, course, title, url=YOUTUBE, *, minutes=10, position=None, unit="Unit 1"):
    section = db.query(Section).filter_by(course_id=course.id, title=unit).one_or_none()
    if section is None:
        section = Section(course_id=course.id, title=unit, position=0)
        db.add(section)
        db.flush()
    if position is None:  # students of one stage share its course: the next free place
        position = len(db.query(Lesson).filter_by(section_id=section.id).all())
    lesson = Lesson(section_id=section.id, title=title, recording_url=url, duration_minutes=minutes, position=position)
    db.add(lesson)
    db.flush()
    return lesson


def _stage_student(admin_client, db, code, *, stage="basics"):
    """A student in an EST group of `stage`; returns (student, own course, basics course, client)."""
    student = _make_student(db, code)
    group = admin_client.post("/api/v1/admin/groups", json={"name": f"G {code}", "track": "est", "stage": stage}).json()
    _add(admin_client, group["id"], student)
    own = group["course_id"]
    basics = next((c["id"] for c in group["courses"] if c["is_review"]), own)
    return student, own, basics, _login(code)


def _course_row(db, course_id):
    from app.models.courses import Course

    return db.get(Course, course_id)


@pytest.fixture
def clock(monkeypatch):
    """Server time for the watch service, moved by the test."""
    state = SimpleNamespace(now=T0)
    monkeypatch.setattr(lw, "utcnow", lambda: state.now)
    return state


def _ping(client, lesson, position, duration=600.0, *, unlimited=True):
    if unlimited:  # a whole lesson's heartbeats in a second of test time; the limit has its own test
        rate_limiter.clear()
    return client.post(f"/api/v1/me/lessons/{lesson.id}/watch", json={"position_s": position, "duration_s": duration})


def test_heartbeats_complete_a_tracked_lesson(admin_client, db_session, clock):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R20001")
    lesson = _lesson(db_session, _course_row(db_session, own), "Linear Equations")
    db_session.commit()

    completed_now = []
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=t)
        r = _ping(me, lesson, t)
        assert r.status_code == 200, r.text
        completed_now.append(r.json()["completed_now"])
    assert completed_now.count(True) == 1
    body = r.json()
    assert (body["tracked"], body["completed"], body["required_s"]) == (True, True, 540.0)
    row = db_session.query(LessonWatch).filter_by(user_id=student.id, lesson_id=lesson.id).one()
    assert row.completion == WatchCompletion.watched

    detail = me.get(f"/api/v1/me/lessons/{lesson.id}").json()
    assert detail["watch"]["completed"] is True
    card = me.get("/api/v1/me/lessons").json()["lessons"][0]
    assert (card["state"], card["percent"]) == ("done", 100)


def test_a_flood_of_forged_pings_does_not_complete(admin_client, db_session, clock):
    _, own, _, me = _stage_student(admin_client, db_session, "DS-R20002")
    lesson = _lesson(db_session, _course_row(db_session, own), "Quadratics")
    db_session.commit()
    for _ in range(20):  # the same instant
        r = _ping(me, lesson, 599)
    assert r.json()["completed"] is False
    assert r.json()["watched_s"] <= 20 * lw.CREDIT_GRACE_S


def test_an_untracked_video_plays_but_never_completes(admin_client, db_session, clock):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R20003")
    lesson = _lesson(db_session, _course_row(db_session, own), "Drive lesson", DRIVE)
    db_session.commit()
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=t)
        r = _ping(me, lesson, t)
    assert (r.json()["tracked"], r.json()["completed"]) == (False, False)
    assert db_session.query(LessonWatch).filter_by(user_id=student.id).count() == 0
    assert me.get("/api/v1/me/lessons").json()["lessons"][0]["counts"] is False


def test_an_unmatched_zoom_link_opens_but_never_counts(admin_client, db_session, clock):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R20004")
    lesson = _lesson(db_session, _course_row(db_session, own), "Zoom link", ZOOM)
    db_session.commit()

    detail = me.get(f"/api/v1/me/lessons/{lesson.id}").json()
    assert detail["recording"]["kind"] == "zoom" and detail["recording"]["embed_url"] is None
    assert (detail["watch"]["tracked"], detail["watch"]["completed"]) == (False, False)
    r = me.get(f"/api/v1/me/lessons/{lesson.id}/recording", follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"] == ZOOM
    assert _ping(me, lesson, 5).json()["tracked"] is False
    assert db_session.query(LessonWatch).filter_by(user_id=student.id).count() == 0
    assert me.get("/api/v1/me/lessons").json()["lessons"][0]["counts"] is False


def test_a_zoom_recording_is_tracked_against_zoom_s_duration(admin_client, db_session, clock):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R20005")
    lesson = _lesson(db_session, _course_row(db_session, own), "Zoom recording", None, minutes=20)
    lesson.zoom_meeting_uuid, lesson.zoom_file_id, lesson.video_duration_s = "abcd==", "file-1", 300
    db_session.commit()

    detail = me.get(f"/api/v1/me/lessons/{lesson.id}").json()
    assert detail["recording"]["kind"] == "stream" and detail["recording"]["embed_url"] is None
    assert (detail["watch"]["tracked"], detail["watch"]["required_s"]) == (True, 270.0)
    done = []
    for t in range(0, 301, 10):
        clock.now = T0 + timedelta(seconds=t)
        done.append(_ping(me, lesson, t, duration=30).json()["completed_now"])  # the client's 30 s is ignored
    assert done.index(True) == 27  # at 270 s
    assert db_session.query(LessonWatch).filter_by(user_id=student.id).one().duration_s == 300


def test_review_lessons_are_readable_but_not_tracked(admin_client, db_session, clock):
    student, own, basics, me = _stage_student(admin_client, db_session, "DS-R20006", stage="advanced")
    assert own != basics
    advanced_lesson = _lesson(db_session, _course_row(db_session, own), "Advanced 1")
    review_lesson = _lesson(db_session, _course_row(db_session, basics), "Basics 1")
    review_zoom = _lesson(db_session, _course_row(db_session, basics), "Basics 2", ZOOM, position=1)
    db_session.commit()

    detail = me.get(f"/api/v1/me/lessons/{review_lesson.id}")
    assert detail.status_code == 200
    assert (detail.json()["is_review"], detail.json()["watch"]["tracked"]) == (True, False)
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=t)
        assert _ping(me, review_lesson, t).json()["tracked"] is False
    assert me.get(f"/api/v1/me/lessons/{review_zoom.id}/recording", follow_redirects=False).status_code == 302
    assert db_session.query(LessonWatch).filter_by(user_id=student.id).count() == 0

    page = me.get("/api/v1/me/lessons").json()
    assert [c["title"] for c in page["lessons"]] == ["Advanced 1"]
    assert [(c["number"], c["title"], c["counts"]) for c in page["review"]] == [(1, "Basics 1", False), (2, "Basics 2", False)]
    assert page["lessons"][0]["counts"] is True
    assert advanced_lesson.id == page["lessons"][0]["id"]


def test_the_notebook_states(admin_client, db_session, clock):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R20007")
    course = _course_row(db_session, own)
    new, mid, done = (_lesson(db_session, course, t, position=i) for i, t in enumerate(["New", "Mid", "Done"]))
    db_session.commit()
    for t in range(0, 121, 10):
        clock.now = T0 + timedelta(seconds=t)
        _ping(me, mid, t)
    db_session.add(LessonWatch(user_id=student.id, lesson_id=done.id, max_position_s=600, watched_s=600, last_position_s=600,
                               duration_s=600, first_completed_at=utcnow(), completion=WatchCompletion.watched))
    db_session.commit()

    page = me.get("/api/v1/me/lessons").json()
    cards = {c["title"]: c for c in page["lessons"]}
    assert (cards["New"]["state"], cards["New"]["percent"]) == ("new", 0)
    assert (cards["Mid"]["state"], cards["Mid"]["position_s"], cards["Mid"]["percent"]) == ("mid", 120.0, 20)
    assert (cards["Done"]["state"], cards["Done"]["position_s"]) == ("done", 0.0)
    assert (page["seen"], page["total"]) == (1, 3)
    assert new.id == cards["New"]["id"]


def test_no_group_no_lessons_and_no_pings(admin_client, db_session):
    course = _course(db_session, "EST Basics", track=CourseTrack.est, stage=CourseStage.basics)
    lesson = _lesson(db_session, course, "L1")
    _make_student(db_session, "DS-R20008")
    db_session.commit()
    me = _login("DS-R20008")
    assert me.get("/api/v1/me/lessons").json() == {"lessons": [], "review": [], "seen": 0, "total": 0, "lesson_points": 0}
    assert _ping(me, lesson, 5).status_code == 404


def test_the_heartbeat_is_rate_limited(admin_client, db_session):
    _, own, _, me = _stage_student(admin_client, db_session, "DS-R20009")
    lesson = _lesson(db_session, _course_row(db_session, own), "L1")
    db_session.commit()
    rate_limiter.clear()
    codes = [_ping(me, lesson, 1, unlimited=False).status_code for _ in range(32)]
    assert codes[:30] == [200] * 30
    assert codes[-1] == 429


def test_ping_payload_is_validated(admin_client, db_session):
    _, own, _, me = _stage_student(admin_client, db_session, "DS-R20010")
    lesson = _lesson(db_session, _course_row(db_session, own), "L1")
    db_session.commit()
    assert me.post(f"/api/v1/me/lessons/{lesson.id}/watch", json={"position_s": -1}).status_code == 422
    assert me.post(f"/api/v1/me/lessons/{lesson.id}/watch", json={"position_s": 5, "duration_s": 0}).status_code == 422


def test_migration_copies_finished_progress_without_points(admin_client, db_session):
    student, own, _, _ = _stage_student(admin_client, db_session, "DS-R20011")
    course = _course_row(db_session, own)
    finished, started = _lesson(db_session, course, "Finished", minutes=20), _lesson(db_session, course, "Started", position=1)
    at = utcnow() - timedelta(days=3)
    db_session.add_all([
        LessonProgress(user_id=student.id, lesson_id=finished.id, completed=True, completed_at=at),
        LessonProgress(user_id=student.id, lesson_id=started.id, completed=False),
    ])
    db_session.commit()

    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0023_zoom_lessons_watch.py"
    spec = importlib.util.spec_from_file_location("m0023", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.op = SimpleNamespace(execute=lambda sql: db_session.execute(text(sql)))
    module.upgrade()
    module.upgrade()  # idempotent
    db_session.commit()

    rows = db_session.query(LessonWatch).filter_by(user_id=student.id).all()
    assert [(r.lesson_id, r.completion, r.watched_s) for r in rows] == [(finished.id, WatchCompletion.migrated, 1200.0)]
    assert rows[0].first_completed_at == at
