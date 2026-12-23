"""P1 part 4 (SPEC §13): the add-student form's contact fields and the admin student profile
(design Admin-Student) served in one request."""

from datetime import timedelta

from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.courses import CourseStage
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from tests.test_appearance import _assistant_client, _student_client
from tests.test_groups import _make_student
from tests.test_groups_p1 import _add, _course, _group, _points
from tests.test_query_counts import count_queries

CONTACTS = {"phone": "010 2345 6789", "school": "مدرسة النصر", "guardian_name": "أ. خالد سعيد", "guardian_relation": "الأب", "guardian_phone": "012 8765 4321"}


def test_add_student_form_saves_contacts_grade_and_group(admin_client, db_session):
    course = _course(db_session, "EST I Basics")
    g = _group(admin_client, "EST بيزكس · السبت", course)
    r = admin_client.post("/api/v1/admin/students", json={
        "full_name": "يوسف خالد سعيد", "grade_level": "G11", "group_ids": [g["id"]],
        "subscription_status": "active", "subscription_expires_at": (utcnow() + timedelta(days=45)).isoformat(), **CONTACTS,
    })
    assert r.status_code == 201, r.text
    body = r.json()
    student = body["student"]
    assert body["generated_password"] and student["student_code"].startswith("DS-")
    assert {k: student[k] for k in CONTACTS} == CONTACTS
    assert student["grade_level"] == "G11"
    assert [x["id"] for x in student["groups"]] == [g["id"]]


def test_patch_contacts_changes_only_what_was_sent(admin_client, db_session):
    created = admin_client.post("/api/v1/admin/students", json={"full_name": "سلمى حسن", **CONTACTS}).json()["student"]
    r = admin_client.patch(f"/api/v1/admin/students/{created['id']}", json={"school": "  مدرسة الأمل  ", "guardian_relation": "الأم"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["school"], body["guardian_relation"]) == ("مدرسة الأمل", "الأم")
    assert (body["phone"], body["guardian_name"], body["guardian_phone"]) == (CONTACTS["phone"], CONTACTS["guardian_name"], CONTACTS["guardian_phone"])


def test_contact_fields_are_length_capped(admin_client):
    r = admin_client.post("/api/v1/admin/students", json={"full_name": "طالب طويل", "school": "x" * 161})
    assert r.status_code == 422


def _history(db_session):
    """A Basics then Advanced student: group rank 2 of 3, 5 sessions, 3 finished attempts."""
    academy_id = get_default_academy_id(db_session)
    basics = _course(db_session, "EST Basics")
    advanced = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    now = utcnow()
    sessions = []
    for i, course in enumerate([basics, basics, basics, advanced, advanced]):
        starts = now - timedelta(days=10 - i)
        sessions.append(LiveSession(academy_id=academy_id, course_id=course.id, title=f"Live {i}", join_url="https://meet.example/x", starts_at=starts, ends_at=starts + timedelta(hours=2)))
    db_session.add_all(sessions)
    db_session.flush()
    return academy_id, basics, advanced, sessions, now


def test_overview_has_group_rank_attendance_and_results(admin_client, db_session):
    academy_id, basics, advanced, sessions, now = _history(db_session)
    g = _group(admin_client, "EST أدفانسد", advanced, "الجمعة · 7:00 م")
    me, a, b = (_make_student(db_session, f"DS-1011{i}") for i in range(3))
    _add(admin_client, g["id"], me, a, b)
    _points(admin_client, g["id"], a, 2500)
    _points(admin_client, g["id"], me, 1980)
    _points(admin_client, g["id"], b, 100)

    statuses = [AttendanceStatus.present, AttendanceStatus.absent, AttendanceStatus.late, AttendanceStatus.present, AttendanceStatus.late]
    for s, status in zip(sessions, statuses):
        joined = s.starts_at + timedelta(minutes=20) if status == AttendanceStatus.late else s.starts_at
        db_session.add(AttendanceRecord(live_session_id=s.id, user_id=me.id, status=status, joined_at=joined))
    quiz = Exam(academy_id=academy_id, course_id=basics.id, title="Quiz 1", is_published=True)
    mock = Exam(academy_id=academy_id, course_id=advanced.id, title="Mock 1", is_published=True)
    db_session.add_all([quiz, mock])
    db_session.flush()
    db_session.add_all([
        ExamAttempt(exam_id=quiz.id, user_id=me.id, status=AttemptStatus.submitted, expires_at=now, submitted_at=now - timedelta(days=5), percentage=80, score_points=8, total_points=10, passed=True),
        ExamAttempt(exam_id=quiz.id, user_id=me.id, status=AttemptStatus.expired, expires_at=now, submitted_at=now - timedelta(days=4), percentage=60, score_points=6, total_points=10, passed=True),
        ExamAttempt(exam_id=mock.id, user_id=me.id, status=AttemptStatus.submitted, expires_at=now, submitted_at=now - timedelta(days=1), percentage=70, score_points=7, total_points=10, passed=True),
        ExamAttempt(exam_id=mock.id, user_id=me.id, status=AttemptStatus.in_progress, expires_at=now),
        ExamAttempt(exam_id=mock.id, user_id=a.id, status=AttemptStatus.submitted, expires_at=now, submitted_at=now, percentage=10),
    ])
    db_session.commit()

    r = admin_client.get(f"/api/v1/admin/students/{me.id}/overview")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["student"]["id"] == me.id
    assert body["group"] == {"id": g["id"], "name": "EST أدفانسد", "schedule_text": "الجمعة · 7:00 م", "course_id": advanced.id, "course_title": "EST Advanced", "stage": "advanced", "track": "est", "color_key": g["color_key"]}
    assert body["points"] == {"points": 1980, "rank": 2, "of": 3}

    att = body["attendance"]
    assert (att["total"], att["present"], att["late"], att["absent"], att["excused"], att["rate"]) == (5, 2, 2, 1, 0, 80)
    assert att["avg_late_minutes"] == 20
    assert att["by_stage"] == [{"stage": "advanced", "total": 2, "rate": 100}, {"stage": "basics", "total": 3, "rate": 67}]
    assert [c["title"] for c in att["recent"]] == ["Live 0", "Live 1", "Live 2", "Live 3", "Live 4"]  # oldest first
    assert att["recent"][1]["status"] == "absent"

    # "Mock 1" is a plain exam on the advanced course, not a mock (kind), so no scaled score.
    assert body["stages"] == [
        {"stage": "basics", "average": 70, "count": 2, "average_scaled": None, "mocks": 0},
        {"stage": "advanced", "average": 70, "count": 1, "average_scaled": None, "mocks": 0},
    ]
    assert [e["exam_title"] for e in body["exams"]] == ["Mock 1", "Quiz 1", "Quiz 1"]  # newest first, finished only
    assert body["exams"][0] | {"attempt_id": 0, "submitted_at": None} == {
        "attempt_id": 0, "exam_title": "Mock 1", "course_title": "EST Advanced", "stage": "advanced",
        "score_points": 7, "total_points": 10, "percentage": 70, "passed": True, "submitted_at": None, "scaled": None,
        # PHASE-R R6 «كل النتايج»: no questions on this exam; started "now" by the database, so 0 minutes.
        "correct": 0, "wrong": 0, "skipped": 0, "minutes": 0, "duration_minutes": 30, "group_avg": 40,
    }


def test_overview_without_group_or_history(admin_client, db_session):
    s = _make_student(db_session, "DS-101201")
    body = admin_client.get(f"/api/v1/admin/students/{s.id}/overview").json()
    assert (body["group"], body["points"], body["stages"], body["exams"]) == (None, None, [], [])
    assert body["attendance"]["total"] == 0 and body["attendance"]["avg_late_minutes"] is None and body["attendance"]["recent"] == []


def test_overview_shows_only_the_last_34_sessions(admin_client, db_session):
    academy_id = get_default_academy_id(db_session)
    course = _course(db_session, "Long course")
    s = _make_student(db_session, "DS-101301")
    now = utcnow()
    sessions = [LiveSession(academy_id=academy_id, course_id=course.id, title=f"L{i:02d}", join_url="https://meet.example/x", starts_at=now - timedelta(days=40 - i), ends_at=now - timedelta(days=40 - i) + timedelta(hours=1)) for i in range(40)]
    db_session.add_all(sessions)
    db_session.flush()
    db_session.add_all([AttendanceRecord(live_session_id=x.id, user_id=s.id, status=AttendanceStatus.present) for x in sessions])
    db_session.commit()
    att = admin_client.get(f"/api/v1/admin/students/{s.id}/overview").json()["attendance"]
    assert att["total"] == 40
    assert [c["title"] for c in att["recent"]] == [f"L{i:02d}" for i in range(6, 40)]


def test_overview_permissions(admin_client, db_session):
    s = _make_student(db_session, "DS-101401")
    student = _student_client(db_session)
    assert student.get(f"/api/v1/admin/students/{s.id}/overview").status_code == 403
    assistant = _assistant_client(db_session)  # SPEC §12: assistants manage students
    assert assistant.get(f"/api/v1/admin/students/{s.id}/overview").status_code == 200
    assert admin_client.get("/api/v1/admin/students/999999/overview").status_code == 404


def test_overview_query_count_is_flat(admin_client, db_session, engine):
    academy_id, basics, advanced, sessions, now = _history(db_session)
    g = _group(admin_client, "Counted", advanced)
    me = _make_student(db_session, "DS-101501")
    _add(admin_client, g["id"], me)
    db_session.add_all([AttendanceRecord(live_session_id=x.id, user_id=me.id, status=AttendanceStatus.present) for x in sessions])
    db_session.commit()
    with count_queries(engine) as statements:
        assert admin_client.get(f"/api/v1/admin/students/{me.id}/overview").status_code == 200
    # PHASE-R R6 added the file blocks: a fixed handful of grouped queries (test_students_folders_r6 checks that the
    # count does not grow with the history).
    assert len(statements) <= 22, len(statements)


def test_migration_0014_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    s = _make_student(db_session, "DS-101601")
    db_session.close()
    cfg = _alembic_config()
    new_cols = {"phone", "school", "guardian_name", "guardian_relation"}
    alembic_command.downgrade(cfg, "0013")
    try:
        with engine.connect() as conn:
            cols = {r[0] for r in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'student_profiles'"))}
            assert not new_cols & cols and "guardian_phone" in cols
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        row = conn.execute(text("SELECT phone, school, guardian_name, guardian_relation FROM student_profiles WHERE user_id = :u"), {"u": s.id}).one()
        assert tuple(row) == ("", "", "", "")
