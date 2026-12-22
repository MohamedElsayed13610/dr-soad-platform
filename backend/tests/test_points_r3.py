"""R3 (SPEC §16 D10): automatic points -- live attendance (on time / late / absent), the first full
watch of a lesson, the first attempt of a quiz or mock, the teacher's manual changes as events,
points following group moves, the «النقط» settings, «نقطي جت منين», and the unique index under a race."""

import threading
from datetime import timedelta
from types import SimpleNamespace

import pytest

from sqlalchemy.orm import sessionmaker

from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.jobs.attendance_finalize import _run as run_finalize
from app.jobs.auto_submit import _run as run_auto_submit
from app.models.academy import AcademySettings
from app.models.exams import ExamAttempt, ExamKind
from app.models.groups import GroupMembership, GroupPoints, PointEvent, PointKind
from app.services import lesson_watch as lw
from app.services import points as points_svc
from tests.test_appearance import _assistant_client
from tests.test_attempt_report_p3 import _take
from tests.test_attendance_p5 import _session
from tests.test_groups import _make_student as _plain_student
from tests.test_groups_p1 import _add, _group, _login
from tests.test_lesson_watch_r2 import T0, _course_row, _lesson, _ping, _stage_student
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _enroll, _make_course, _make_student, _publish


@pytest.fixture
def clock(monkeypatch):
    """Server time for the watch service, moved by the test (as in test_lesson_watch_r2)."""
    state = SimpleNamespace(now=T0)
    monkeypatch.setattr(lw, "utcnow", lambda: state.now)
    return state


def _events(db, user, kind=None):
    db.expire_all()
    q = db.query(PointEvent).filter_by(user_id=user.id)
    if kind is not None:
        q = q.filter_by(kind=kind)
    return q.order_by(PointEvent.id).all()


def _total(db, user):
    db.expire_all()
    group_id = db.query(GroupMembership.group_id).filter_by(user_id=user.id).scalar()
    return db.query(GroupPoints.points).filter_by(group_id=group_id, user_id=user.id).scalar() or 0


def _settings(db, **values):
    row = db.get(AcademySettings, get_default_academy_id(db))
    for name, value in values.items():
        setattr(row, name, value)
    db.commit()


def _attend(admin_client, session, student, status):
    r = admin_client.put(f"/api/v1/admin/live-sessions/{session.id}/attendance/{student.id}", json={"status": status})
    assert r.status_code == 200, r.text


# -------------------------------------------------------------------------- live sessions ----

def test_on_time_and_late_joins_award_once_each(admin_client, db_session):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R30001")
    course = _course_row(db_session, own)
    on_time = _session(db_session, course, starts_min=-2, ends_min=60, title="Session A")
    late = _session(db_session, course, starts_min=-25, ends_min=60, title="Session B")

    assert me.post(f"/api/v1/me/live-sessions/{on_time.id}/join").json()["attendance_status"] == "present"
    assert me.post(f"/api/v1/me/live-sessions/{late.id}/join").json()["attendance_status"] == "late"
    # Joining again (another tab, a reload) awards nothing more.
    me.post(f"/api/v1/me/live-sessions/{on_time.id}/join")
    me.post(f"/api/v1/me/live-sessions/{late.id}/join")

    assert sorted((e.ref_id, e.points) for e in _events(db_session, student)) == sorted([(on_time.id, 20), (late.id, 10)])
    assert _total(db_session, student) == 30
    history = me.get("/api/v1/me/points/history").json()
    assert [(h["label"], h["title"], h["points"]) for h in history] == [("حضرت متأخر", "Session B", 10), ("حضرت الحصة", "Session A", 20)]


def test_the_teachers_attendance_change_moves_the_points(admin_client, db_session):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R30002")
    session = _session(db_session, _course_row(db_session, own), starts_min=-2, ends_min=60)
    me.post(f"/api/v1/me/live-sessions/{session.id}/join")
    assert _total(db_session, student) == 20

    _attend(admin_client, session, student, "absent")  # present → absent takes them back
    assert (_total(db_session, student), _events(db_session, student)) == (0, [])
    _attend(admin_client, session, student, "late")
    assert [e.points for e in _events(db_session, student)] == [10] and _total(db_session, student) == 10
    _attend(admin_client, session, student, "present")
    assert [e.points for e in _events(db_session, student)] == [20] and _total(db_session, student) == 20
    _attend(admin_client, session, student, "excused")
    assert _total(db_session, student) == 0
    _attend(admin_client, session, student, "present")
    _attend(admin_client, session, student, "unmarked")
    assert (_total(db_session, student), _events(db_session, student)) == (0, [])


def test_absence_costs_points_only_when_set(admin_client, db_session):
    student, own, _, _me = _stage_student(admin_client, db_session, "DS-R30003")
    course = _course_row(db_session, own)
    first = _session(db_session, course, starts_min=-120, ends_min=-60, title="Missed 1")
    run_finalize(db_session)  # absent is worth 0 by default: marked absent, no event
    assert _events(db_session, student) == [] and _total(db_session, student) == 0

    _settings(db_session, points_live_absent=-5)
    second = _session(db_session, course, starts_min=-120, ends_min=-60, title="Missed 2")
    run_finalize(db_session)
    assert [(e.ref_id, e.points) for e in _events(db_session, student)] == [(second.id, -5)]
    assert _total(db_session, student) == -5
    _attend(admin_client, second, student, "excused")  # excused: the deduction goes
    assert _events(db_session, student) == [] and first.id != second.id


# --------------------------------------------------------------------------------- lessons ----

def test_the_first_full_watch_awards_once_with_the_burst_numbers(admin_client, db_session, clock):
    student, own, basics, me = _stage_student(admin_client, db_session, "DS-R30004", stage="advanced")
    lesson = _lesson(db_session, _course_row(db_session, own), "Linear Equations")
    review = _lesson(db_session, _course_row(db_session, basics), "Old basics")
    db_session.commit()
    assert me.get("/api/v1/me/lessons").json()["lesson_points"] == 20

    awarded = []
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=t)
        body = _ping(me, lesson, t).json()
        awarded.append(body["points_awarded"])
        if body["completed_now"]:
            assert (body["points_total"], body["sticker"]) == (20, None)
    assert awarded.count(20) == 1 and sum(awarded) == 20
    # Watching it again from the start earns nothing.
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=700 + t)
        assert _ping(me, lesson, t).json()["points_awarded"] == 0
    # A review lesson (the other stage's course) is never tracked, so it never pays.
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=1400 + t)
        assert _ping(me, review, t).json()["points_awarded"] == 0

    events = _events(db_session, student)
    assert [(e.kind, e.ref_id, e.points) for e in events] == [(PointKind.lesson_first_watch, lesson.id, 20)]
    assert _total(db_session, student) == 20
    assert me.get("/api/v1/me/points/history").json()[0]["label"] == "شفت الدرس"
    # The notebook's stamp shows what it paid, not today's setting.
    _settings(db_session, points_lesson_watch=35)
    body = me.get("/api/v1/me/lessons").json()
    assert ([c["paid"] for c in body["lessons"]], body["lesson_points"]) == ([20], 35)
    assert [c["paid"] for c in body["review"]] == [0]


def test_a_lesson_finished_before_r3_shows_no_paid_stamp(admin_client, db_session):
    from tests.helpers import complete_lesson

    student, own, _, me = _stage_student(admin_client, db_session, "DS-R30016")
    lesson = _lesson(db_session, _course_row(db_session, own), "Old lesson")
    complete_lesson(db_session, student.id, lesson.id)  # watched before points existed: no event
    db_session.commit()
    card = me.get("/api/v1/me/lessons").json()["lessons"][0]
    assert (card["state"], card["paid"]) == ("done", 0)
    assert me.get(f"/api/v1/me/lessons/{lesson.id}").json()["paid"] == 0


def test_a_source_set_to_zero_is_off(admin_client, db_session, clock):
    _settings(db_session, points_lesson_watch=0)
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R30005")
    lesson = _lesson(db_session, _course_row(db_session, own), "Quadratics")
    db_session.commit()
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=t)
        body = _ping(me, lesson, t).json()
    assert body["completed"] is True and body["points_awarded"] == 0
    assert _events(db_session, student) == [] and me.get("/api/v1/me/lessons").json()["lesson_points"] == 0


def test_a_sticker_crossed_by_a_watch_is_named(admin_client, db_session, clock):
    student, own, _, me = _stage_student(admin_client, db_session, "DS-R30006")
    group_id = db_session.query(GroupMembership.group_id).filter_by(user_id=student.id).scalar()
    assert admin_client.put(f"/api/v1/admin/groups/{group_id}/points/{student.id}", json={"points": 90}).status_code == 200
    _settings(db_session, sticker_thresholds=[100, 200, 300, 400, 500])
    lesson = _lesson(db_session, _course_row(db_session, own), "Functions")
    db_session.commit()
    for t in range(0, 601, 10):
        clock.now = T0 + timedelta(seconds=t)
        body = _ping(me, lesson, t).json()
        if body["completed_now"]:
            break
    assert (body["points_awarded"], body["points_total"]) == (20, 110)
    assert body["sticker"] == "برافو"  # 90 → 110 crosses the first threshold (100)


# ----------------------------------------------------------------------------------- exams ----

def _quiz(admin_client, db, code, **exam):
    course = _make_course(db)
    created = _create_exam_via_api(admin_client, course.id, max_attempts=3, **exam)
    _add_text_question(admin_client, created["id"], correct="A")
    _add_text_question(admin_client, created["id"], correct="A")
    _publish(admin_client, created["id"])
    student = _make_student(db, code)
    _enroll(db, student, course)
    return created, student, _login(code)


def test_only_the_first_attempt_of_a_quiz_pays(admin_client, db_session):
    exam, student, me = _quiz(admin_client, db_session, "DS-R30007")
    _take(me, exam["id"], {1: "A"})  # 50 % of a 50-point quiz
    _take(me, exam["id"], {1: "A", 2: "A"})  # 100 % on the second try: nothing more
    _take(me, exam["id"], {1: "A", 2: "A"})

    events = _events(db_session, student)
    assert [(e.kind, e.ref_id, e.points) for e in events] == [(PointKind.exam_first_attempt, exam["id"], 25)]
    assert _total(db_session, student) == 25
    assert me.get("/api/v1/me/points/history").json()[0]["label"] == "حليت الكويز"


def test_a_first_attempt_that_scored_nothing_still_uses_up_the_award(admin_client, db_session):
    exam, student, me = _quiz(admin_client, db_session, "DS-R30008")
    _take(me, exam["id"], {})  # submitted blank: 0 %
    _take(me, exam["id"], {1: "A", 2: "A"})
    assert _events(db_session, student) == [] and _total(db_session, student) == 0


def test_a_timed_out_first_attempt_counts(admin_client, db_session):
    exam, student, me = _quiz(admin_client, db_session, "DS-R30009", duration_minutes=1)
    started = me.post(f"/api/v1/me/exams/{exam['id']}/start").json()
    first = next(q for q in started["questions"] if q["position"] == 1)
    choice = next(c["id"] for c in first["choices"] if c["label"] == "A")
    r = me.put(f"/api/v1/me/attempts/{started['attempt_id']}/answers", json={"client_seq": 1, "answers": [{"question_id": first["id"], "choice_id": choice}]})
    assert r.status_code == 200, r.text
    db_session.get(ExamAttempt, started["attempt_id"]).expires_at = utcnow() - timedelta(minutes=5)
    db_session.commit()

    assert "expired=1" in run_auto_submit(db_session)
    assert [e.points for e in _events(db_session, student)] == [25]
    _take(me, exam["id"], {1: "A", 2: "A"})
    assert _total(db_session, student) == 25


def test_point_values_per_kind():
    values = points_svc.PointValues()
    assert values.for_exam(ExamKind.basic, 73) == 37  # 36.5 rounds up
    assert values.for_exam(ExamKind.mock, 73) == 73
    assert values.for_exam(ExamKind.mock, 140) == 100
    assert values.for_exam(ExamKind.practice, 100) == 0 and values.for_exam(ExamKind.challenge, 100) == 0
    assert [values.for_attendance(s) for s in ("present", "late", "absent", "excused", None)] == [20, 10, 0, 0, 0]


# ------------------------------------------------------------------- manual + group moves ----

def test_the_pencil_is_stored_as_the_change_and_who_made_it(admin_client, db_session, admin_user):
    student, *_ = _stage_student(admin_client, db_session, "DS-R30010")
    group_id = db_session.query(GroupMembership.group_id).filter_by(user_id=student.id).scalar()
    for value in (100, 90, 90):
        assert admin_client.put(f"/api/v1/admin/groups/{group_id}/points/{student.id}", json={"points": value}).status_code == 200

    events = _events(db_session, student)
    assert [(e.kind, e.points, e.created_by) for e in events] == [(PointKind.manual_adjust, 100, admin_user.id), (PointKind.manual_adjust, -10, admin_user.id)]
    assert _total(db_session, student) == 90
    history = admin_client.get(f"/api/v1/admin/students/{student.id}/points/history").json()
    assert [(h["label"], h["points"]) for h in history] == [("خصم من د. سعاد", -10), ("زيادة من د. سعاد", 100)]


def test_points_follow_the_student_to_a_new_group(admin_client, db_session):
    g1, g2 = _group(admin_client, "G one"), _group(admin_client, "G two")
    student = _plain_student(db_session, "DS-R30011")
    _add(admin_client, g1["id"], student)
    session = _session(db_session, _course_row(db_session, g1["course_id"]), starts_min=-2, ends_min=60)
    _login("DS-R30011").post(f"/api/v1/me/live-sessions/{session.id}/join")
    assert _total(db_session, student) == 20

    _add(admin_client, g2["id"], student)  # moves her, points included
    assert _total(db_session, student) == 20
    assert {e.group_id for e in _events(db_session, student)} == {g2["id"]}
    _attend(admin_client, session, student, "late")  # a later change lands in the group she is in now
    assert _total(db_session, student) == 10
    assert db_session.query(GroupPoints).filter_by(group_id=g1["id"], user_id=student.id).count() == 0


def test_a_student_with_no_group_earns_nothing(db_session):
    student = _plain_student(db_session, "DS-R30012")
    lesson_id = 1
    got = points_svc.award_once(
        db_session, academy_id=student.academy_id, user_id=student.id, kind=PointKind.lesson_first_watch,
        ref_type=points_svc.REF_LESSON, ref_id=lesson_id, points=20,
    )
    assert got == 0 and _events(db_session, student) == []


# ------------------------------------------------------------------------- settings + list ----

def test_point_settings_are_validated_and_primary_admin_only(admin_client, db_session):
    for bad in ({"points_live_on_time": -1}, {"points_live_absent": 5}, {"points_quiz_max": 1001}, {"points_lesson_watch": "x"}):
        assert admin_client.put("/api/v1/admin/settings", json=bad).status_code == 422, bad
    r = admin_client.put("/api/v1/admin/settings", json={"points_live_on_time": 30, "points_live_absent": -5, "points_mock_max": 0})
    assert r.status_code == 200, r.text
    got = admin_client.get("/api/v1/admin/settings").json()
    assert {k: got[k] for k in points_svc_keys()} == {
        "points_live_on_time": 30, "points_live_late": 10, "points_live_absent": -5, "points_lesson_watch": 20,
        "points_quiz_max": 50, "points_mock_max": 0,
    }
    assistant = _assistant_client(db_session)
    assert assistant.put("/api/v1/admin/settings", json={"points_live_on_time": 99}).status_code == 403


def points_svc_keys():
    from app.services.settings_svc import POINT_SETTINGS

    return POINT_SETTINGS


def test_the_history_is_own_only_newest_first_and_capped(admin_client, db_session):
    student, *_ = _stage_student(admin_client, db_session, "DS-R30013")
    other, *_ = _stage_student(admin_client, db_session, "DS-R30014")
    group_id = db_session.query(GroupMembership.group_id).filter_by(user_id=student.id).scalar()
    for value in range(1, 26):
        admin_client.put(f"/api/v1/admin/groups/{group_id}/points/{student.id}", json={"points": value * 10})

    me = _login("DS-R30014")
    assert me.get("/api/v1/me/points/history").json() == []
    assert me.get(f"/api/v1/admin/students/{student.id}/points/history").status_code == 403
    rows = admin_client.get(f"/api/v1/admin/students/{student.id}/points/history").json()
    assert len(rows) == 20 and rows[0]["id"] > rows[-1]["id"]
    assert admin_client.get("/api/v1/admin/students/999999/points/history").status_code == 404
    assert other.id != student.id


# ---------------------------------------------------------------------------- concurrency ----

def test_two_requests_racing_for_the_same_award_pay_once(admin_client, db_session):
    student, own, _, _me = _stage_student(admin_client, db_session, "DS-R30015")
    lesson = _lesson(db_session, _course_row(db_session, own), "Race")
    db_session.commit()
    Maker = sessionmaker(bind=db_session.get_bind(), expire_on_commit=False)
    first, second = Maker(), Maker()
    args = dict(academy_id=student.academy_id, user_id=student.id, kind=PointKind.lesson_first_watch, ref_type=points_svc.REF_LESSON, ref_id=lesson.id, points=20)
    result = {}

    def racer():
        result["second"] = points_svc.award_once(second, **args)
        second.commit()

    try:
        assert points_svc.award_once(first, **args) == 20  # written, not committed yet
        thread = threading.Thread(target=racer)
        thread.start()
        thread.join(timeout=1.0)
        assert thread.is_alive()  # the second insert waits on the unique index
        first.commit()
        thread.join(timeout=15)
        assert not thread.is_alive()
    finally:
        first.close()
        second.close()

    assert result["second"] == 0
    assert len(_events(db_session, student)) == 1 and _total(db_session, student) == 20


def test_migration_0024_round_trip(db_session, engine):
    from alembic import command
    from sqlalchemy import inspect

    from tests.conftest import _alembic_config

    db_session.close()
    command.downgrade(_alembic_config(), "0023")
    try:
        assert "point_events" not in inspect(engine).get_table_names()
        assert "points_live_on_time" not in {c["name"] for c in inspect(engine).get_columns("academy_settings")}
    finally:
        command.upgrade(_alembic_config(), "head")
    assert "point_events" in inspect(engine).get_table_names()
    assert {c["name"] for c in inspect(engine).get_columns("academy_settings")} >= set(points_svc_keys())
