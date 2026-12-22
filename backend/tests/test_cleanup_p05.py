"""P0.5 cleanup, slice A (docs/dr-soad/DECISIONS.md "P0.5 — Cleanup inventory"): reading passages,
the paper answer-sheet mode, automatic points, the student calendar and the /design page are gone.

Covers migrations 0009/0010 (the dropped structures are absent at head, a downgrade to 0008
recreates them, and upgrading again converts old-shape data), the answer key no longer creating
questions, and the student flows that used to award points.
"""

from datetime import timedelta

from alembic import command as alembic_command
from sqlalchemy import text
from starlette.testclient import TestClient

from app.core.time import utcnow
from app.main import app as fastapi_app
from app.models.courses import Lesson, Section
from app.models.exams import Exam, ExamQuestion, QuestionType
from app.models.live import LiveSession
from tests.test_student_exams import (
    _add_text_question,
    _create_exam_via_api,
    _enroll,
    _make_course,
    _make_student,
    _publish,
)

from tests.images import FAKE_PNG  # noqa: E402 — real image bytes (uploads are re-encoded)
from tests.helpers import complete_lesson  # noqa: E402

REMOVED_TABLES = {"exam_passages", "point_ledger"}
REMOVED_COLUMNS = {
    ("exam_questions", "passage_id"),
    ("exams", "exam_mode"),
    ("academy_settings", "point_values"),
    ("student_profiles", "total_points"),
}
REMOVED_TYPES = {"exam_mode", "point_source"}
REMOVED_ENUM_LABELS = {("question_type", "bubble"), ("file_purpose", "passage_image")}
REMOVED_FUNCTIONS = {"queue_file_deletion_exam_passages_image_file_id"}


def _schema(conn):
    tables = set(conn.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).scalars())
    columns = {tuple(r) for r in conn.execute(text("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'"))}
    types = set(conn.execute(text("SELECT typname FROM pg_type")).scalars())
    labels = {tuple(r) for r in conn.execute(text("SELECT t.typname, e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid"))}
    functions = set(conn.execute(text("SELECT proname FROM pg_proc")).scalars())
    return tables, columns, types, labels, functions


def _assert_removed(conn):
    tables, columns, types, labels, functions = _schema(conn)
    assert not REMOVED_TABLES & tables
    assert not REMOVED_COLUMNS & columns
    assert not REMOVED_TYPES & types
    assert not REMOVED_ENUM_LABELS & labels
    assert not REMOVED_FUNCTIONS & functions
    # What stays is still there.
    assert {("question_type", "image_mcq"), ("question_type", "text_mcq"), ("file_purpose", "question_image")} <= labels


def _student_client(code):
    from tests.conftest import AuthedClient

    # A TestClient of its own, so the student's cookies never replace the admin's.
    student_client = TestClient(fastapi_app)
    response = student_client.post("/api/v1/auth/login", json={"identifier": code, "password": "Whatever123!"})
    assert response.status_code == 200, response.text
    return AuthedClient(student_client)


# --------------------------------------------------------------------------------- migrations ----

def test_head_has_none_of_the_removed_structures(db_session, engine):
    with engine.connect() as conn:
        _assert_removed(conn)


def test_downgrade_to_0008_recreates_them_and_upgrade_converts_old_data(db_session, engine):
    from tests.conftest import _alembic_config

    # Rows the old-shape data below hangs off, made while the models still match the database.
    course = _make_course(db_session)
    exam = Exam(academy_id=course.academy_id, course_id=course.id, title="Old paper exam")
    db_session.add(exam)
    db_session.flush()
    question = ExamQuestion(exam_id=exam.id, question_type=QuestionType.text_mcq, position=1, prompt_text="سؤال 1")
    db_session.add(question)
    db_session.commit()
    student = _make_student(db_session, code="DS-950001")
    ids = {"academy": course.academy_id, "course": course.id, "exam": exam.id, "question": question.id, "user": student.id, "file": "0f0f0f0f-0000-4000-8000-000000000001"}
    db_session.close()

    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0008")
    try:
        with engine.begin() as conn:
            tables, columns, types, labels, functions = _schema(conn)
            assert REMOVED_TABLES <= tables
            assert REMOVED_COLUMNS <= columns
            assert REMOVED_TYPES <= types
            assert REMOVED_ENUM_LABELS <= labels
            assert REMOVED_FUNCTIONS <= functions
            assert conn.execute(text("SELECT exam_mode::text FROM exams WHERE id = :exam"), ids).scalar_one() == "full"
            assert conn.execute(text("SELECT point_values ->> 'exam_100' FROM academy_settings")).scalar_one() == "20"

            # Old-shape data, as a database that used the removed features would hold it.
            conn.execute(text("UPDATE exams SET exam_mode = 'answer_sheet' WHERE id = :exam"), ids)
            conn.execute(text(
                "INSERT INTO files (id, academy_id, bucket, storage_key, purpose, content_type, size_bytes, original_name) "
                "VALUES (:file, :academy, 'drsoad-files', 'passage_image/1/old.png', 'passage_image', 'image/png', 10, 'p.png')"
            ), ids)
            passage_id = conn.execute(text(
                "INSERT INTO exam_passages (exam_id, title, body_text, image_file_id) VALUES (:exam, 'P', 'text', :file) RETURNING id"
            ), ids).scalar_one()
            conn.execute(text("UPDATE exam_questions SET question_type = 'bubble', passage_id = :p WHERE id = :question"), {**ids, "p": passage_id})
            conn.execute(text(
                "INSERT INTO point_ledger (user_id, course_id, event_key, source_type, points) VALUES (:user, :course, 'lesson:1', 'lesson', 3)"
            ), ids)
            conn.execute(text("UPDATE student_profiles SET total_points = 3 WHERE user_id = :user"), ids)
    finally:
        # Always back to head, or the next test's drop_all() trips over the recreated tables.
        alembic_command.upgrade(cfg, "head")

    with engine.connect() as conn:
        _assert_removed(conn)
        # The bubble question survives as a text question (same lettered choices), minus its passage.
        assert conn.execute(text("SELECT question_type::text FROM exam_questions WHERE id = :question"), ids).scalar_one() == "text_mcq"
        assert conn.execute(text("SELECT count(*) FROM exams WHERE id = :exam"), ids).scalar_one() == 1
        # The passage image is queued once for the R2 cleanup job, and its files row is gone.
        assert conn.execute(text("SELECT storage_key FROM pending_file_deletions WHERE file_id = :file"), ids).scalars().all() == ["passage_image/1/old.png"]
        assert conn.execute(text("SELECT count(*) FROM files WHERE id = :file"), ids).scalar_one() == 0


# --------------------------------------------------------------------------------- answer key ----

def test_answer_key_on_an_exam_without_questions_is_refused(admin_client, db_session):
    course = _make_course(db_session)
    exam = _create_exam_via_api(admin_client, course.id)

    response = admin_client.post(f"/api/v1/admin/exams/{exam['id']}/answer-key", json={"answers": "BCAD"})
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "EXAM_HAS_NO_QUESTIONS"
    assert error["message"] == "ضيفي الأسئلة الأول وبعدين مفتاح الإجابة"

    detail = admin_client.get(f"/api/v1/admin/exams/{exam['id']}").json()
    assert detail["question_count"] == 0  # nothing was created
    assert detail["is_published"] is False


def test_exams_have_no_mode_or_passages(admin_client, db_session):
    course = _make_course(db_session)
    # An old client still sending exam_mode is not rejected; the field is simply ignored.
    exam = _create_exam_via_api(admin_client, course.id, exam_mode="answer_sheet")
    assert not {"exam_mode", "passages"} & set(exam)
    question = _add_text_question(admin_client, exam["id"])
    assert "passage_id" not in question

    row = admin_client.get("/api/v1/admin/exams").json()["items"][0]
    assert "exam_mode" not in row
    assert admin_client.post(f"/api/v1/admin/exams/{exam['id']}/passages", json={"title": "P"}).status_code == 404
    assert admin_client.patch("/api/v1/admin/passages/1", json={"title": "P"}).status_code == 404
    upload = admin_client.post("/api/v1/admin/files", files={"file": ("p.png", FAKE_PNG, "image/png")}, data={"purpose": "passage_image"})
    assert upload.status_code == 422


# ----------------------------------------------------------------------------- no more points ----

def test_the_old_point_flows_stay_gone_and_r3_awards_through_events(admin_client, db_session):
    """P0.5 removed Talent's points (point_ledger, course ranks, points on results). R3 (SPEC §16
    D10) brought automatic points back through point_events only; this keeps the old ones out."""
    course = _make_course(db_session)
    section = Section(course_id=course.id, title="Sec", position=1)
    db_session.add(section)
    db_session.flush()
    lesson = Lesson(section_id=section.id, title="L1", duration_minutes=10, position=1)
    db_session.add(lesson)
    session = LiveSession(
        academy_id=course.academy_id, course_id=course.id, title="Live", join_url="https://zoom.us/j/1",
        starts_at=utcnow() - timedelta(minutes=1), ends_at=utcnow() + timedelta(hours=1),
    )
    db_session.add(session)
    db_session.commit()
    exam = _create_exam_via_api(admin_client, course.id)
    question = _add_text_question(admin_client, exam["id"], correct="A")
    _publish(admin_client, exam["id"])

    student = _make_student(db_session, code="DS-950002")
    _enroll(db_session, student, course)
    # In a group, so the P1 points card exists.
    group = admin_client.post("/api/v1/admin/groups", json={"name": "No auto points", "track": course.track.value, "stage": course.stage.value}).json()
    assert admin_client.post(f"/api/v1/admin/groups/{group['id']}/members", json={"student_ids": [student.id]}).status_code == 200
    student_client = _student_client(student.student_code)

    complete_lesson(db_session, student.id, lesson.id)
    db_session.commit()

    joined = student_client.post(f"/api/v1/me/live-sessions/{session.id}/join")
    assert joined.status_code == 200, joined.text
    assert joined.json() == {"join_url": "https://zoom.us/j/1", "attendance_status": "present"}

    attempt_id = student_client.post(f"/api/v1/me/exams/{exam['id']}/start").json()["attempt_id"]
    choice_a = next(c for c in question["choices"] if c["label"] == "A")
    submitted = student_client.post(
        f"/api/v1/me/attempts/{attempt_id}/submit",
        json={"client_seq": 1, "answers": [{"question_id": question["id"], "choice_id": choice_a["id"]}]},
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["percentage"] == 100
    assert "points_awarded" not in submitted.json()

    dashboard = student_client.get("/api/v1/me/dashboard").json()
    assert "course_ranks" not in dashboard
    # R3: 20 for joining on time + 50 for a 100 % first quiz. The lesson finished outside the
    # heartbeat (written straight to lesson_watch) pays nothing.
    assert dashboard["points"]["points"] == 70
    assert db_session.execute(text("SELECT count(*) FROM point_events")).scalar() == 2
    assert db_session.execute(text("SELECT to_regclass('point_ledger')")).scalar() is None
    assert dashboard["attendance"]["present"] == 1
    assert all("points_awarded" not in r for r in dashboard["recent_results"])

    admin_dashboard = admin_client.get("/api/v1/admin/dashboard").json()
    assert "total_points_awarded" not in admin_dashboard
    report_row = admin_client.get("/api/v1/admin/reports/students").json()["items"][0]
    assert "total_points" not in report_row
    student_row = admin_client.get("/api/v1/admin/students").json()["items"][0]
    assert "total_points" not in student_row
    assert "point_values" not in admin_client.get("/api/v1/admin/settings").json()


def test_points_and_calendar_endpoints_are_gone(admin_client, db_session):
    course = _make_course(db_session)
    student = _make_student(db_session, code="DS-950003")
    _enroll(db_session, student, course)
    student_client = _student_client(student.student_code)

    assert student_client.get("/api/v1/me/points").status_code == 404
    assert student_client.get(f"/api/v1/me/leaderboard?course_id={course.id}").status_code == 404
    now = utcnow()
    assert student_client.get("/api/v1/me/calendar", params={"from": now.isoformat(), "to": (now + timedelta(days=7)).isoformat()}).status_code == 404
    assert admin_client.get(f"/api/v1/admin/leaderboard?course_id={course.id}").status_code == 404
    assert admin_client.get(f"/api/v1/admin/students/{student.id}/points").status_code == 404


def test_bulk_question_images_then_answer_key_still_work(admin_client, db_session, fake_s3):
    """Owner requirement: only the answer-sheet MODE went away. The bulk image upload + answer-key
    preview/apply flow stays, because the question bank (P2) and mock exams (P4) reuse it."""
    from app.services.answer_key import parse_answer_key

    assert parse_answer_key("ABDCA").letters == ["A", "B", "D", "C", "A"]
    assert parse_answer_key("1-A 2-B 3-D 4-C 5-A").letters == ["A", "B", "D", "C", "A"]
    assert not parse_answer_key("ABXCA").ok

    course = _make_course(db_session)
    exam = _create_exam_via_api(admin_client, course.id)
    files = [("files", (f"q{i}.png", FAKE_PNG, "image/png")) for i in range(1, 6)]
    response = admin_client.post(
        f"/api/v1/admin/exams/{exam['id']}/question-images",
        files=files, data={"topic": "Linear Equations", "difficulty": "medium", "points": "1"},
    )
    assert response.status_code == 201, response.text
    assert len(response.json()["questions"]) == 5

    preview = admin_client.post(f"/api/v1/admin/exams/{exam['id']}/answer-key/preview", json={"answers": "ABDCA"})
    assert preview.status_code == 200, preview.text
    assert preview.json()["count"] == 5 and preview.json()["question_count"] == 5
    assert preview.json()["errors"] == []

    wrong_length = admin_client.post(f"/api/v1/admin/exams/{exam['id']}/answer-key", json={"answers": "ABDC", "publish": True})
    assert wrong_length.status_code == 422, wrong_length.text
    assert wrong_length.json()["error"]["code"] == "ANSWER_KEY_COUNT_MISMATCH"

    applied = admin_client.post(f"/api/v1/admin/exams/{exam['id']}/answer-key", json={"answers": "ABDCA", "publish": True})
    assert applied.status_code == 200, applied.text
    body = applied.json()
    assert body["is_published"] is True
    questions = sorted(body["questions"], key=lambda q: q["position"])
    correct = [next(c["label"] for c in q["choices"] if c["is_correct"]) for q in questions]
    assert correct == ["A", "B", "D", "C", "A"]
    assert all(q["question_type"] == "image_mcq" for q in questions)
