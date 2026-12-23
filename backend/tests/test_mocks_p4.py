"""P4 part 1 (SPEC §6.2): mock exams from a template — the real exam's images, the 50-letter key, a
lesson tag per question by ranges, "احفظ في البنك", the 50-question rule, scaled score from settings,
permissions and migration 0019."""

from app.models.bank import BankQuestion
from app.models.courses import CourseStage, CourseTrack
from app.models.exams import ExamQuestion
from tests.images import FAKE_PNG
from tests.test_appearance import _assistant_client, _authed, _student_client
from tests.test_attempt_report_p3 import _take
from tests.test_bank_p2 import _course
from tests.test_student_exams import _create_exam_via_api, _enroll, _make_student

API = "/api/v1/admin/exams"
KEY = ("ABCD" * 13)[:50]


def _setup(db):
    _, lessons = _course(db, "EST Basics", ["Solving Equations", "Inequalities", "Functions"])
    adv, _ = _course(db, "EST Advanced", ["Mock review"], stage=CourseStage.advanced)
    return adv, lessons


def _create(client, adv, **over):
    return client.post(f"{API}/mock", json={"template": "est1_math", "source_label": "EST يناير 2025", "course_id": adv.id, **over})


def _fill(client, exam_id, n, start=0):
    body = None
    for first in range(start, start + n, 10):
        files = [("files", (f"q{i + 1}.png", FAKE_PNG, "image/png")) for i in range(first, min(start + n, first + 10))]
        r = client.post(f"{API}/{exam_id}/question-images", files=files)
        assert r.status_code == 201, r.text
        body = r.json()
    return body


def _key(client, exam_id, key=KEY, publish=False):
    return client.post(f"{API}/{exam_id}/answer-key", json={"answers": key, "publish": publish})


def _tag(client, exam_id, *ranges):
    return client.put(f"{API}/{exam_id}/lessons", json={"ranges": [{"from_position": a, "to_position": b, "lesson_id": lid} for a, b, lid in ranges]})


def test_create_mock_from_template_and_settings(admin_client, db_session):
    adv, _ = _setup(db_session)
    r = _create(admin_client, adv)
    assert r.status_code == 201, r.text
    exam = r.json()
    assert (exam["kind"], exam["title"], exam["duration_minutes"], exam["is_published"], exam["question_count"]) == (
        "mock", "EST يناير 2025", 70, False, 0,
    )
    assert exam["blueprint"] == {"template": "est1_math", "questions": 50, "source_label": "EST يناير 2025"}

    # Duration comes from settings (SPEC §6.2 est_mock_minutes) unless she sets one.
    assert admin_client.put("/api/v1/admin/settings", json={"est_mock_minutes": 90}).status_code == 200
    assert _create(admin_client, adv).json()["duration_minutes"] == 90
    assert _create(admin_client, adv, duration_minutes=120, title="Dec EST Camp Mock").json()["title"] == "Dec EST Camp Mock"

    basics = _course(db_session, "EST Basics 2", ["L"])[0]
    sat_adv = _course(db_session, "SAT Advanced", ["L"], track=CourseTrack.sat, stage=CourseStage.advanced)[0]
    for course, code in ((basics, "MOCK_COURSE_INVALID"), (sat_adv, "MOCK_COURSE_INVALID")):
        r = _create(admin_client, course)
        assert r.status_code == 422 and r.json()["error"]["code"] == code
    r = _create(admin_client, adv, template="sat_math")
    assert r.status_code == 422 and r.json()["error"]["code"] == "MOCK_TEMPLATE_LATER"
    assert _create(admin_client, adv, source_label="x").status_code == 422


def test_fifty_images_key_tags_and_publish(admin_client, db_session, fake_s3):
    adv, (eq, ineq, fn) = _setup(db_session)
    exam_id = _create(admin_client, adv).json()["id"]

    # Fewer than 50 can't be published.
    _fill(admin_client, exam_id, 48)
    r = _key(admin_client, exam_id, KEY[:48], publish=True)
    assert r.status_code == 409 and r.json()["error"]["code"] == "MOCK_COUNT_MISMATCH"
    _fill(admin_client, exam_id, 2, start=48)
    # No 51st question.
    r = admin_client.post(f"{API}/{exam_id}/question-images", files=[("files", ("q51.png", FAKE_PNG, "image/png"))])
    assert r.status_code == 422 and r.json()["error"]["code"] == "MOCK_FULL"
    text_q = {
        "question_type": "text_mcq", "prompt_text": "2 + 2 = ?", "choices": [{"label": l, "text": l} for l in "ABCD"],
        "correct_label": "A", "topic": "General", "difficulty": "easy", "points": 1,
    }
    r = admin_client.post(f"{API}/{exam_id}/questions", json=text_q)
    assert r.status_code == 422 and r.json()["error"]["code"] == "MOCK_FULL"

    assert _key(admin_client, exam_id).status_code == 200
    r = _tag(admin_client, exam_id, (1, 20, eq.id), (21, 50, ineq.id), (45, 49, fn.id), (50, 50, None))
    assert r.status_code == 200, r.text
    qs = sorted(r.json()["questions"], key=lambda q: q["position"])
    assert [q["lesson_id"] for q in qs] == [eq.id] * 20 + [ineq.id] * 24 + [fn.id] * 5 + [None]
    assert (qs[0]["topic"], qs[30]["topic"], qs[46]["topic"], qs[49]["topic"]) == ("Solving Equations", "Inequalities", "Functions", "General")

    bad = [
        ((1, 51, eq.id), "RANGE_OUT_OF_EXAM"),
        ((1, 2, 999999), "LESSON_NOT_FOUND"),
    ]
    for rng, code in bad:
        r = _tag(admin_client, exam_id, rng)
        assert r.json()["error"]["code"] == code, r.text
    assert _tag(admin_client, exam_id, (5, 2, eq.id)).status_code == 422
    other_adv_lesson = _course(db_session, "EST Advanced 2", ["Mock only"], stage=CourseStage.advanced)[1][0]
    r = _tag(admin_client, exam_id, (1, 2, other_adv_lesson.id))
    assert r.status_code == 422 and r.json()["error"]["code"] == "BUILDER_LESSON_INVALID"

    assert admin_client.post(f"{API}/{exam_id}/publish").status_code == 200
    # Tags can still change once published (they only feed reports).
    assert _tag(admin_client, exam_id, (50, 50, fn.id)).status_code == 200
    # Lesson tags are mock-only.
    basic = _create_exam_via_api(admin_client, adv.id)
    r = _tag(admin_client, basic["id"], (1, 1, eq.id))
    assert r.status_code == 409 and r.json()["error"]["code"] == "NOT_A_MOCK"


def test_save_to_bank(admin_client, db_session, fake_s3):
    adv, (eq, ineq, _) = _setup(db_session)
    exam_id = _create(admin_client, adv).json()["id"]
    _fill(admin_client, exam_id, 50)
    r = admin_client.post(f"{API}/{exam_id}/save-to-bank")
    assert r.status_code == 409 and r.json()["error"]["code"] == "MOCK_KEY_MISSING"

    _key(admin_client, exam_id)
    _tag(admin_client, exam_id, (1, 30, eq.id), (31, 48, ineq.id))
    r = admin_client.post(f"{API}/{exam_id}/save-to-bank")
    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["saved"], out["already_in_bank"], out["without_lesson"]) == (48, 0, [49, 50])
    assert all(q["bank_question_id"] for q in out["exam"]["questions"] if q["position"] <= 48)

    bank = admin_client.get(f"/api/v1/admin/bank/questions?lesson_id={ineq.id}").json()["items"]
    assert len(bank) == 18
    assert {(q["source_kind"], q["source_label"]) for q in bank} == {("real_exam", "EST يناير 2025")}
    assert sorted(q["source_number"] for q in bank) == list(range(31, 49))
    # Same image file as the mock's question; the right answer copied.
    q31 = db_session.query(ExamQuestion).filter_by(exam_id=exam_id, position=31).one()
    bq = db_session.get(BankQuestion, q31.bank_question_id)
    assert bq.image_file_id == q31.image_file_id and bq.lesson_id == ineq.id
    assert [c.label.value for c in bq.choices if c.is_correct] == [KEY[30]]

    # Saving again only adds what is new.
    _tag(admin_client, exam_id, (49, 50, eq.id))
    again = admin_client.post(f"{API}/{exam_id}/save-to-bank").json()
    assert (again["saved"], again["already_in_bank"], again["without_lesson"]) == (2, 48, [])


def test_scaled_score_from_settings_and_mistakes(admin_client, db_session, fake_s3):
    adv, (eq, _, _) = _setup(db_session)
    exam_id = _create(admin_client, adv).json()["id"]
    _fill(admin_client, exam_id, 50)
    _key(admin_client, exam_id)
    _tag(admin_client, exam_id, (1, 50, eq.id))
    admin_client.post(f"{API}/{exam_id}/save-to-bank")
    assert admin_client.post(f"{API}/{exam_id}/publish").status_code == 200

    user = _make_student(db_session, "DS-090301")
    _enroll(db_session, user, adv)
    student = _authed("DS-090301", "Whatever123!")
    # PHASE-R R6: a mock's paper gets the Mock edge.
    assert [c["kind"] for c in student.get("/api/v1/me/exams").json() if c["id"] == exam_id] == ["mock"]
    attempt_id = _take(student, exam_id, {pos: KEY[pos - 1] for pos in range(1, 31)})  # 30 right, 20 skipped
    report = lambda: student.get(f"/api/v1/me/attempts/{attempt_id}/report").json()  # noqa: E731
    rep = report()
    assert (rep["exam_kind"], rep["correct"], rep["scaled_score"], rep["scaled_base"], rep["scaled_per_correct"]) == ("mock", 30, 600, 300, 10)

    assert admin_client.put("/api/v1/admin/settings", json={"scaled_base": 200, "scaled_per_correct": 12}).status_code == 200
    assert report()["scaled_score"] == 560
    admin_client.put("/api/v1/admin/settings", json={"scaled_per_correct": 20})
    assert report()["scaled_score"] == 800  # capped
    for bad in ({"scaled_base": 800}, {"scaled_per_correct": 0}, {"est_mock_minutes": 5}):
        assert admin_client.put("/api/v1/admin/settings", json=bad).status_code == 422, bad

    # Mock questions saved to the bank feed «أخطائي».
    assert student.get("/api/v1/me/mistakes").json()["open_count"] == 20


def test_mock_permissions(admin_client, db_session, fake_s3):
    adv, (eq, _, _) = _setup(db_session)
    exam_id = _create(admin_client, adv).json()["id"]
    student = _student_client(db_session)
    assert _create(student, adv).status_code == 403
    assert _tag(student, exam_id, (1, 1, eq.id)).status_code == 403
    assert student.post(f"{API}/{exam_id}/save-to-bank").status_code == 403
    assistant = _assistant_client(db_session)
    assert _create(assistant, adv).status_code == 201
    # Settings stay the primary admin's.
    assert assistant.put("/api/v1/admin/settings", json={"scaled_base": 250}).status_code == 403


def test_migration_0019_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    query = text("SELECT column_name FROM information_schema.columns WHERE table_name = 'academy_settings'")
    alembic_command.downgrade(cfg, "0018")
    try:
        with engine.connect() as conn:
            assert not {"est_mock_minutes", "scaled_base", "scaled_per_correct"} & set(conn.execute(query).scalars())
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        assert {"est_mock_minutes", "scaled_base", "scaled_per_correct"} <= set(conn.execute(query).scalars())
        row = conn.execute(text("SELECT est_mock_minutes, scaled_base, scaled_per_correct FROM academy_settings LIMIT 1")).one()
        assert tuple(row) == (70, 300, 10)
