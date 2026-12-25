"""P3 part 5 (SPEC §7, design Student-Mistakes): «أخطائي». Wrong and skipped bank questions from graded
basic exams, review quizzes owned by the student, two right answers in a row to close one, privacy of
those quizzes, and migration 0018."""

from datetime import timedelta

from app.core.time import utcnow
from app.jobs.auto_submit import _run as run_auto_submit
from app.models.bank import BankQuestion
from app.models.exams import AttemptStatus, Exam, ExamAttempt, ExamKind
from app.models.mistakes import StudentMistake
from tests.test_appearance import _authed
from tests.test_attempt_report_p3 import _basic_exam, _student, _take
from tests.test_bank_p2 import _course
from tests.test_exam_builder_p3 import _bank, _blueprint, _build
from tests.test_query_counts import count_queries
from tests.test_student_exams import _enroll, _make_student, _publish

MISTAKES = "/api/v1/me/mistakes"
PRACTICE = f"{MISTAKES}/practice"


def _answer(student, payload, right: bool, correct_by_lesson: dict[str, str]):
    """Answers every question of a started attempt, all right or all wrong, then submits."""
    answers = []
    for q in payload["questions"]:
        want = correct_by_lesson[q["topic"]] if right else ("A" if correct_by_lesson[q["topic"]] != "A" else "C")
        answers.append({"question_id": q["id"], "choice_id": next(c["id"] for c in q["choices"] if c["label"] == want)})
    r = student.post(f"/api/v1/me/attempts/{payload['attempt_id']}/submit", json={"client_seq": 1, "answers": answers})
    assert r.status_code == 200, r.text


def _practice(student, lesson_ids, count=10):
    r = student.post(PRACTICE, json={"lesson_ids": lesson_ids, "count": count})
    assert r.status_code == 201, r.text
    return r.json()


def test_wrong_and_skipped_questions_land_in_mistakes(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    # Q1–Q4 Solving Equations (B): right, right, wrong, skipped. Q5–Q6 Inequalities (D): right, wrong.
    _take(student, exam["id"], {1: "B", 2: "B", 3: "A", 5: "D", 6: "C"})

    r = student.get(MISTAKES)
    assert r.status_code == 200, r.text
    m = r.json()
    assert (m["open_count"], m["resolved_count"], m["resolve_streak"], m["items_capped"]) == (3, 0, 2, False)
    assert [(l["title"], l["open"]) for l in m["lessons"]] == [("Solving Equations", 2), ("Inequalities", 1)]
    picked = sorted((i["source_position"], i["your_label"], i["lesson_title"]) for i in m["items"])
    assert picked == [(3, "A", "Solving Equations"), (4, None, "Solving Equations"), (6, "C", "Inequalities")]
    # Foundation rule 1.3.4: the right answer isn't sent while the question is open.
    assert all("correct_label" not in i for i in m["items"])
    assert {i["source_exam_title"] for i in m["items"]} == {exam["title"]}
    assert all(i["correct_streak"] == 0 and i["prompt_text"] for i in m["items"])


def test_auto_submit_also_records_mistakes(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    attempt_id = student.post(f"/api/v1/me/exams/{exam['id']}/start").json()["attempt_id"]
    attempt = db_session.get(ExamAttempt, attempt_id)
    attempt.expires_at = utcnow() - timedelta(minutes=5)
    db_session.commit()
    assert "expired=1" in run_auto_submit(db_session)
    assert student.get(MISTAKES).json()["open_count"] == 6  # nothing answered: all skipped


def test_review_quiz_closes_a_question_after_two_right_answers(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    _take(student, exam["id"], {1: "B", 2: "B", 3: "A", 5: "D", 6: "C"})
    lessons = {l["title"]: l["lesson_id"] for l in student.get(MISTAKES).json()["lessons"]}
    correct = {"Solving Equations": "B", "Inequalities": "D"}

    # 1st review of Solving Equations: both right → streak 1, still open.
    quiz = _practice(student, [lessons["Solving Equations"]])
    assert (quiz["exam_kind"], len(quiz["questions"]), quiz["status"]) == ("practice", 2, "in_progress")
    assert quiz["exam_title"] == "Solving Equations"
    _answer(student, quiz, right=True, correct_by_lesson=correct)
    m = student.get(MISTAKES).json()
    assert (m["open_count"], m["resolved_count"]) == (3, 0)
    assert sorted(i["correct_streak"] for i in m["items"]) == [0, 1, 1]

    # Her report for a practice quiz works and adds nothing to «أخطائي».
    rep = student.get(f"/api/v1/me/attempts/{quiz['attempt_id']}/report").json()
    assert (rep["exam_kind"], rep["correct"], rep["mistakes_added"]) == ("practice", 2, 0)

    # 2nd review: right again → both closed.
    _answer(student, _practice(student, [lessons["Solving Equations"]]), right=True, correct_by_lesson=correct)
    m = student.get(MISTAKES).json()
    assert (m["open_count"], m["resolved_count"]) == (1, 2)
    assert [l["title"] for l in m["lessons"]] == ["Inequalities"]

    # A wrong answer in review puts the streak back to 0 and keeps the new pick for the card.
    _answer(student, _practice(student, [lessons["Inequalities"]]), right=False, correct_by_lesson=correct)
    (item,) = student.get(MISTAKES).json()["items"]
    assert (item["correct_streak"], item["your_label"]) == (0, "A")

    # Closed questions come back with streak 0 when she misses them again in a real exam.
    exam2 = _build(admin_client, _course_of(db_session, exam), _blueprint(6, *_lesson_rows(db_session, exam))).json()
    _publish(admin_client, exam2["id"])
    _take(student, exam2["id"], {})  # all skipped
    m = student.get(MISTAKES).json()
    assert (m["open_count"], m["resolved_count"]) == (6, 0)
    assert all(i["correct_streak"] == 0 for i in m["items"])


def _course_of(db, exam_json):
    from app.models.courses import Course

    return db.get(Course, exam_json["course_id"])


def _lesson_rows(db, exam_json):
    from app.models.courses import Lesson

    ids = []
    for q in exam_json["questions"]:
        if q["lesson_id"] not in ids:
            ids.append(q["lesson_id"])
    return [(db.get(Lesson, ids[0]), 67), (db.get(Lesson, ids[1]), 33)]


def test_review_quizzes_are_private_and_never_count(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    _take(student, exam["id"], {1: "B", 2: "B", 3: "A", 5: "D", 6: "C"})
    lesson_ids = [l["lesson_id"] for l in student.get(MISTAKES).json()["lessons"]]
    quiz = _practice(student, lesson_ids, count=2)
    assert len(quiz["questions"]) == 2
    practice_id = db_session.get(ExamAttempt, quiz["attempt_id"]).exam_id

    # Leaving the tab is not counted in her own review.
    r = student.post(f"/api/v1/me/attempts/{quiz['attempt_id']}/events", json={"type": "page_hidden", "was_offline": False})
    assert r.status_code == 200 and r.json() == {"violation_count": 0, "locked": False, "message": None}

    # Not listed for her, not open to another student, not visible to the admin's exam screens.
    assert practice_id not in {e["id"] for e in student.get("/api/v1/me/exams").json()}
    other = _make_student(db_session, "DS-090102")
    _enroll(db_session, other, course)
    other_client = _authed("DS-090102", "Whatever123!")
    assert other_client.get(f"/api/v1/me/exams/{practice_id}").status_code == 404
    assert other_client.post(f"/api/v1/me/exams/{practice_id}/start").status_code == 404
    assert other_client.get(f"/api/v1/me/attempts/{quiz['attempt_id']}/report").status_code == 404
    assert other_client.get(MISTAKES).json()["open_count"] == 0
    assert admin_client.get(f"/api/v1/admin/exams/{practice_id}").status_code == 404
    assert practice_id not in {e["id"] for e in admin_client.get("/api/v1/admin/exams").json()["items"]}

    # Graded practice stays out of her home results and the admin dashboard counts.
    _answer(student, quiz, right=True, correct_by_lesson={"Solving Equations": "B", "Inequalities": "D"})
    home = student.get("/api/v1/me/dashboard").json()
    assert [r["exam_title"] for r in home["recent_results"]] == [exam["title"]]

    # Admins and the wrong role get nothing from the student endpoints.
    assert admin_client.get(MISTAKES).status_code == 403
    assert admin_client.post(PRACTICE, json={"lesson_ids": lesson_ids, "count": 2}).status_code == 403


def test_practice_rules(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    # Nothing missed yet → nothing to review.
    r = student.post(PRACTICE, json={"lesson_ids": [1], "count": 5})
    assert r.status_code == 409 and r.json()["error"]["code"] == "PRACTICE_EMPTY"
    for bad in ({"lesson_ids": [], "count": 5}, {"lesson_ids": [1], "count": 0}, {"lesson_ids": [1], "count": 51}, {"lesson_ids": [1, 1], "count": 5}):
        assert student.post(PRACTICE, json=bad).status_code == 422, bad

    _take(student, exam["id"], {})
    lesson_ids = [l["lesson_id"] for l in student.get(MISTAKES).json()["lessons"]]
    # Asking for more than she has gives all of them; the quiz is timed 2 minutes a question (min 10).
    quiz = _practice(student, lesson_ids, count=50)
    assert len(quiz["questions"]) == 6
    practice = db_session.get(Exam, db_session.get(ExamAttempt, quiz["attempt_id"]).exam_id)
    assert (practice.kind, practice.max_attempts, practice.duration_minutes, practice.is_published) == (ExamKind.practice, 1, 12, True)
    assert practice.owner_user_id is not None and practice.group_id is None

    # A retired (archived) bank question leaves «أخطائي».
    bank_id = db_session.query(StudentMistake.bank_question_id).first()[0]
    db_session.get(BankQuestion, bank_id).is_archived = True
    db_session.commit()
    assert student.get(MISTAKES).json()["open_count"] == 5


def test_mistakes_query_count_does_not_grow(admin_client, db_session, engine):
    def queries(code, n_bank):
        course, (eq,) = _course(db_session, f"EST {code}", [f"Lesson {code}"])
        _bank(db_session, eq, n_bank)
        exam = _build(admin_client, course, _blueprint(n_bank, (eq, 100))).json()
        _publish(admin_client, exam["id"])
        user = _make_student(db_session, code)
        _enroll(db_session, user, course)
        student = _authed(code, "Whatever123!")
        _take(student, exam["id"], {})
        with count_queries(engine) as statements:
            assert student.get(MISTAKES).json()["open_count"] == n_bank
        return len(statements)

    assert queries("DS-090201", 2) == queries("DS-090202", 12)


def test_deleting_the_student_removes_her_quizzes_and_mistakes(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    _take(student, exam["id"], {})
    quiz = _practice(student, [l["lesson_id"] for l in student.get(MISTAKES).json()["lessons"]])
    attempt = db_session.get(ExamAttempt, quiz["attempt_id"])
    user_id, practice_id = attempt.user_id, attempt.exam_id
    assert attempt.status == AttemptStatus.in_progress
    db_session.expire_all()
    r = admin_client.delete(f"/api/v1/admin/students/{user_id}")
    assert r.status_code in (200, 204), r.text
    db_session.expire_all()
    assert db_session.get(Exam, practice_id) is None
    assert db_session.query(StudentMistake).filter_by(user_id=user_id).count() == 0


def test_migration_0018_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0017")
    try:
        with engine.connect() as conn:
            assert conn.execute(text("SELECT to_regclass('student_mistakes')")).scalar() is None
            cols = {r[0] for r in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'exams'"))}
            assert "owner_user_id" not in cols
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        assert conn.execute(text("SELECT to_regclass('student_mistakes')")).scalar() == "student_mistakes"
        cons = set(conn.execute(text("SELECT conname FROM pg_constraint WHERE conrelid = 'student_mistakes'::regclass")).scalars())
        assert "uq_student_mistakes_user_question" in cons
