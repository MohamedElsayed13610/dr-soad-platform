"""P3 part 3 (SPEC §6.3, design Exam): the reference sheet set in settings and the exam screen's
header data on the attempt payload (title, kind, stage, reference sheet), signed with the questions."""

from app.models.files import PendingFileDeletion
from tests.images import FAKE_PNG
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _enroll, _login_student, _make_course, _make_student, _publish
from tests.test_query_counts import count_queries

SETTINGS = "/api/v1/admin/settings"


def _image(admin_client, purpose="question_image"):
    r = admin_client.post("/api/v1/admin/files", files={"file": ("sheet.png", FAKE_PNG, "image/png")}, data={"purpose": purpose})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_reference_sheet_in_settings(admin_client, db_session, fake_s3):
    assert admin_client.get(SETTINGS).json()["reference_sheet_url"] is None
    sheet = _image(admin_client)
    r = admin_client.put(SETTINGS, json={"reference_sheet_file_id": sheet})
    assert r.status_code == 200, r.text
    assert r.json()["reference_sheet_url"]
    # Other settings saves keep it.
    assert admin_client.put(SETTINGS, json={"late_threshold_minutes": 15}).json()["reference_sheet_url"]
    logo = _image(admin_client, "logo")
    assert admin_client.put(SETTINGS, json={"reference_sheet_file_id": logo}).json()["error"]["code"] == "FILE_WRONG_PURPOSE"
    assert admin_client.put(SETTINGS, json={"reference_sheet_file_id": "00000000-0000-0000-0000-000000000000"}).status_code == 404
    removed = admin_client.put(SETTINGS, json={"reference_sheet_file_id": None})
    assert removed.json()["reference_sheet_url"] is None
    assert db_session.query(PendingFileDeletion).filter_by(file_id=sheet).count() == 1


def _running_attempt(admin_client, client, db_session):
    course = _make_course(db_session, "EST I Math — Basics")
    exam = _create_exam_via_api(admin_client, course.id, title="Quiz · Linear Equations")
    _add_text_question(admin_client, exam["id"])
    _add_text_question(admin_client, exam["id"], correct="B")
    _publish(admin_client, exam["id"])
    student = _make_student(db_session)
    _enroll(db_session, student, course)
    student_client = _login_student(client, student.student_code)
    attempt = student_client.post(f"/api/v1/me/exams/{exam['id']}/start").json()
    return student_client, attempt


def test_attempt_payload_carries_the_header(admin_client, client, db_session, fake_s3):
    admin_client.put(SETTINGS, json={"reference_sheet_file_id": _image(admin_client)})
    student_client, attempt = _running_attempt(admin_client, client, db_session)
    assert (attempt["exam_title"], attempt["exam_kind"], attempt["course_stage"]) == ("Quiz · Linear Equations", "basic", "basics")
    assert attempt["reference_sheet_url"]
    again = student_client.get(f"/api/v1/me/attempts/{attempt['attempt_id']}").json()
    assert again["reference_sheet_url"] and again["exam_title"] == "Quiz · Linear Equations"
    # Choices still never say which one is right.
    assert all(set(c) == {"id", "label", "text"} for q in again["questions"] for c in q["choices"])


def test_finished_attempt_shows_no_sheet_and_no_questions(admin_client, client, db_session, fake_s3):
    admin_client.put(SETTINGS, json={"reference_sheet_file_id": _image(admin_client)})
    student_client, attempt = _running_attempt(admin_client, client, db_session)
    submit = student_client.post(f"/api/v1/me/attempts/{attempt['attempt_id']}/submit", json={"client_seq": 1, "answers": []})
    assert submit.status_code == 200, submit.text
    closed = student_client.get(f"/api/v1/me/attempts/{attempt['attempt_id']}").json()
    assert closed["questions"] == [] and closed["reference_sheet_url"] is None


def test_header_adds_no_queries(admin_client, client, db_session, engine, fake_s3):
    from app.models.academy import AcademySettings

    sheet = _image(admin_client)  # before the student signs in on the shared test client
    student_client, attempt = _running_attempt(admin_client, client, db_session)

    def measure():
        with count_queries(engine) as statements:
            assert student_client.get(f"/api/v1/me/attempts/{attempt['attempt_id']}").status_code == 200
        return len(statements)

    without = measure()
    row = db_session.query(AcademySettings).one()
    row.reference_sheet_file_id = sheet
    db_session.commit()
    assert measure() == without  # signed together with the question images


def test_migration_0017_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0016")
    try:
        with engine.connect() as conn:
            cols = {r[0] for r in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'academy_settings'"))}
            assert "reference_sheet_file_id" not in cols
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        triggers = set(conn.execute(text("SELECT tgname FROM pg_trigger WHERE tgrelid = 'academy_settings'::regclass")).scalars())
        assert "trg_qfd_academy_settings_reference_sheet_file_id" in triggers
