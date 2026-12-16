"""P3 part 1 (SPEC §6.1, design Admin-Builder): the Basics exam builder — percentages per lesson
(largest remainder), random draw copied from the bank, group freshness, difficulty split, swapping
one question, redraw, locks, permissions, shared images and the cleanup job, migration 0016."""

from datetime import timedelta

from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.bank import BankChoice, BankQuestion
from app.models.courses import CourseStage, CourseTrack
from app.models.exams import ChoiceLabel, Difficulty, Exam, ExamAttempt, ExamKind, ExamQuestion
from app.models.files import File, PendingFileDeletion
from app.services.exam_builder import largest_remainder
from tests.test_appearance import _assistant_client, _student_client
from tests.test_bank_p2 import _course, _upload
from tests.test_groups import _make_student
from tests.test_groups_p1 import _group
from tests.test_query_counts import count_queries

API = "/api/v1/admin/exams"


def _bank(db, lesson, n, *, difficulty=Difficulty.medium, image_file_id=None, track=CourseTrack.est, correct="B"):
    made = []
    for i in range(n):
        q = BankQuestion(
            academy_id=get_default_academy_id(db), lesson_id=lesson.id, track=track, prompt_text=f"{lesson.title} Q{i + 1}",
            difficulty=difficulty, explanation_text=f"why {i + 1}", image_file_id=image_file_id,
        )
        q.choices = [BankChoice(label=ChoiceLabel(label), text=f"{label}{i}", is_correct=label == correct) for label in "ABCD"]
        db.add(q)
        made.append(q)
    db.commit()
    return made


def _blueprint(total, *rows, difficulty=None):
    return {"total": total, "lessons": [{"lesson_id": lesson.id, "percent": pct} for lesson, pct in rows], "difficulty": difficulty}


def _build(client, course, blueprint, **over):
    body = {"title": "Quiz · Linear Equations", "course_id": course.id, "duration_minutes": 30, "blueprint": blueprint, **over}
    return client.post(f"{API}/basic", json=body)


def test_largest_remainder_matches_the_design():
    assert largest_remainder(20, [50, 30, 20]) == [10, 6, 4]
    assert largest_remainder(7, [60, 40]) == [4, 3]
    assert largest_remainder(10, [33, 33, 34]) == [3, 3, 4]
    assert largest_remainder(5, [50, 50]) == [3, 2]  # ties go to the earlier lesson
    assert largest_remainder(3, [0, 100]) == [0, 3]


def test_build_draws_and_copies_from_the_bank(admin_client, db_session):
    course, (eq, ineq) = _course(db_session, "EST Basics", ["Solving Equations", "Inequalities"])
    _bank(db_session, eq, 6)
    _bank(db_session, ineq, 5, difficulty=Difficulty.hard, correct="D")
    r = _build(admin_client, course, _blueprint(7, (eq, 60), (ineq, 40)))
    assert r.status_code == 201, r.text
    exam = r.json()
    assert (exam["kind"], exam["is_published"], exam["question_count"], exam["duration_minutes"]) == ("basic", False, 7, 30)
    assert exam["blueprint"]["total"] == 7 and exam["blueprint"]["lessons"][0] == {"lesson_id": eq.id, "percent": 60}
    qs = exam["questions"]
    assert [q["lesson_id"] for q in qs] == [eq.id] * 4 + [ineq.id] * 3  # lessons in her order
    assert [q["position"] for q in qs] == list(range(1, 8))
    assert len({q["bank_question_id"] for q in qs}) == 7
    hard = qs[-1]
    assert (hard["topic"], hard["difficulty"], hard["question_type"]) == ("Inequalities", "hard", "text_mcq")
    assert hard["explanation_text"].startswith("why ") and [c["is_correct"] for c in hard["choices"]] == [False, False, False, True]
    # Publishing works as for any exam: every copied question has exactly one right answer.
    assert admin_client.post(f"{API}/{exam['id']}/publish").status_code == 200
    # The bank shows the usage.
    used = admin_client.get(f"/api/v1/admin/bank/questions?lesson_id={ineq.id}").json()["items"]
    assert sum(q["used_in_exams"] for q in used) == 3
    row = admin_client.get(API).json()["items"][0]
    assert (row["kind"], row["question_count"]) == ("basic", 7)


def test_build_rules(admin_client, db_session):
    course, (eq, ineq) = _course(db_session, "EST Basics", ["Equations", "Inequalities"])
    _, (adv,) = _course(db_session, "EST Advanced", ["Mock lesson"], stage=CourseStage.advanced)
    _, (ratios,) = _course(db_session, "SAT Basics", ["Ratios"], track=CourseTrack.sat)
    _bank(db_session, eq, 2)
    _bank(db_session, ineq, 10)

    short = _build(admin_client, course, _blueprint(10, (eq, 50), (ineq, 50)))
    assert short.status_code == 422
    body = short.json()["error"]
    assert body["code"] == "BUILDER_NOT_ENOUGH_QUESTIONS"
    assert body["details"]["lessons"] == [{"lesson_id": eq.id, "title": "Equations", "needed": 5, "available": 2}]
    assert admin_client.get(API).json()["total"] == 0  # nothing half-saved

    assert _build(admin_client, course, _blueprint(10, (eq, 50), (ineq, 40))).status_code == 422  # sum 90
    assert _build(admin_client, course, _blueprint(4, (ineq, 50), (ineq, 50))).status_code == 422  # same lesson twice
    assert _build(admin_client, course, _blueprint(4, (adv, 100))).json()["error"]["code"] == "BUILDER_LESSON_INVALID"
    assert _build(admin_client, course, _blueprint(4, (ratios, 100))).json()["error"]["code"] == "BUILDER_LESSON_INVALID"
    bad_split = _blueprint(4, (ineq, 100), difficulty={"easy": 50, "medium": 30, "hard": 10})
    assert _build(admin_client, course, bad_split).status_code == 422
    # A lesson at 0% is just left out.
    ok = _build(admin_client, course, _blueprint(4, (eq, 0), (ineq, 100))).json()
    assert {q["lesson_id"] for q in ok["questions"]} == {ineq.id}


def test_difficulty_split_with_top_up(admin_client, db_session):
    course, (lesson,) = _course(db_session, "EST Basics", ["Equations"])
    _bank(db_session, lesson, 4, difficulty=Difficulty.easy)
    _bank(db_session, lesson, 4, difficulty=Difficulty.medium)
    _bank(db_session, lesson, 4, difficulty=Difficulty.hard)
    exam = _build(admin_client, course, _blueprint(10, (lesson, 100), difficulty={"easy": 30, "medium": 50, "hard": 20})).json()
    levels = [q["difficulty"] for q in exam["questions"]]
    assert len(levels) == 10 and levels.count("medium") == 4  # wanted 5, the bank has 4
    assert levels.count("easy") >= 3 and levels.count("hard") >= 2
    assert levels == sorted(levels, key=["easy", "medium", "hard"].index)  # easy → hard inside the lesson


def test_group_gets_fresh_questions_first(admin_client, db_session):
    course, (lesson,) = _course(db_session, "EST Basics", ["Equations"])
    _bank(db_session, lesson, 6)
    group = _group(admin_client, "EST Sat 2pm", course_id=course.id)
    first = _build(admin_client, course, _blueprint(3, (lesson, 100)), group_id=group["id"]).json()
    second = _build(admin_client, course, _blueprint(3, (lesson, 100)), group_id=group["id"]).json()
    ids = lambda exam: {q["bank_question_id"] for q in exam["questions"]}  # noqa: E731
    assert ids(first).isdisjoint(ids(second))
    # When every question was seen already, it still builds (repeats are allowed, fresh ones go first).
    assert len(ids(_build(admin_client, course, _blueprint(3, (lesson, 100)), group_id=group["id"]).json())) == 3


def test_replace_one_question(admin_client, db_session):
    course, (lesson, other) = _course(db_session, "EST Basics", ["Equations", "Other"])
    _bank(db_session, lesson, 5)
    _bank(db_session, other, 3)
    exam = _build(admin_client, course, _blueprint(5, (lesson, 40), (other, 60))).json()
    target = exam["questions"][0]
    before = {q["bank_question_id"] for q in exam["questions"]}
    r = admin_client.post(f"{API}/{exam['id']}/questions/{target['id']}/replace")
    assert r.status_code == 200, r.text
    swapped = r.json()["questions"][0]
    assert (swapped["id"], swapped["position"], swapped["lesson_id"]) == (target["id"], 1, lesson.id)
    assert swapped["bank_question_id"] not in before and swapped["prompt_text"] != target["prompt_text"]
    assert sum(c["is_correct"] for c in swapped["choices"]) == 1
    # "Other" has exactly the 3 questions the exam uses: nothing to swap in.
    last = r.json()["questions"][-1]
    assert admin_client.post(f"{API}/{exam['id']}/questions/{last['id']}/replace").json()["error"]["code"] == "BUILDER_NO_REPLACEMENT"


def test_redraw_and_locks(admin_client, db_session):
    course, (lesson,) = _course(db_session, "EST Basics", ["Equations"])
    _bank(db_session, lesson, 8)
    exam = _build(admin_client, course, _blueprint(4, (lesson, 100))).json()
    again = admin_client.put(f"{API}/{exam['id']}/blueprint", json=_blueprint(6, (lesson, 100)))
    assert again.status_code == 200, again.text
    assert again.json()["question_count"] == 6 and again.json()["blueprint"]["total"] == 6
    assert db_session.query(ExamQuestion).filter_by(exam_id=exam["id"]).count() == 6

    student = _make_student(db_session, "DS-000901")
    db_session.add(ExamAttempt(exam_id=exam["id"], user_id=student.id, expires_at=utcnow() + timedelta(minutes=30)))
    db_session.commit()
    first = again.json()["questions"][0]
    assert admin_client.post(f"{API}/{exam['id']}/questions/{first['id']}/replace").json()["error"]["code"] == "EXAM_LOCKED"
    assert admin_client.put(f"{API}/{exam['id']}/blueprint", json=_blueprint(4, (lesson, 100))).json()["error"]["code"] == "EXAM_LOCKED"

    manual = admin_client.post(API, json={"title": "Hand made", "course_id": course.id}).json()
    assert admin_client.put(f"{API}/{manual['id']}/blueprint", json=_blueprint(4, (lesson, 100))).json()["error"]["code"] == "BUILDER_NOT_BASIC"


def test_practice_exams_stay_out_of_admin_lists(admin_client, db_session):
    course, _ = _course(db_session, "EST Basics", ["L"])
    db_session.add(Exam(academy_id=get_default_academy_id(db_session), course_id=course.id, title="My practice", kind=ExamKind.practice))
    db_session.commit()
    assert admin_client.get(API).json()["total"] == 0


def test_builder_permissions(admin_client, db_session):
    course, (lesson,) = _course(db_session, "EST Basics", ["Equations"])
    _bank(db_session, lesson, 4)
    student = _student_client(db_session)
    assert _build(student, course, _blueprint(2, (lesson, 100))).status_code == 403
    exam = _build(admin_client, course, _blueprint(2, (lesson, 100))).json()
    q = exam["questions"][0]["id"]
    assert student.post(f"{API}/{exam['id']}/questions/{q}/replace").status_code == 403
    assert student.put(f"{API}/{exam['id']}/blueprint", json=_blueprint(2, (lesson, 100))).status_code == 403
    assistant = _assistant_client(db_session)
    assert _build(assistant, course, _blueprint(2, (lesson, 100))).status_code == 201


def test_build_query_count_does_not_grow_with_questions(admin_client, db_session, engine):
    course, (a, b) = _course(db_session, "EST Basics", ["A", "B"])
    _bank(db_session, a, 12)
    _bank(db_session, b, 12)

    def measure(total):
        with count_queries(engine) as statements:
            assert _build(admin_client, course, _blueprint(total, (a, 50), (b, 50))).status_code == 201
        return len(statements)

    assert measure(4) == measure(20)


def test_shared_image_survives_exam_delete_until_the_bank_lets_go(admin_client, db_session, fake_s3):
    from app.jobs import file_cleanup

    course, (lesson,) = _course(db_session, "EST Basics", ["Powers"])
    (file_id,) = _upload(admin_client)
    (bq,) = _bank(db_session, lesson, 1, image_file_id=file_id)
    exam = _build(admin_client, course, _blueprint(1, (lesson, 100))).json()
    assert exam["questions"][0]["question_type"] == "image_mcq" and exam["questions"][0]["image_url"]
    assert admin_client.delete(f"{API}/{exam['id']}").status_code == 204
    assert db_session.query(PendingFileDeletion).filter_by(file_id=file_id).count() == 1

    result = file_cleanup._run(db_session)
    assert "kept=1" in result
    assert db_session.get(File, file_id) is not None and len(fake_s3.objects) == 1
    assert db_session.query(PendingFileDeletion).filter_by(file_id=file_id).count() == 0

    assert admin_client.delete(f"/api/v1/admin/bank/questions/{bq.id}").json() == {"archived": False}
    assert "deleted=1" in file_cleanup._run(db_session)
    db_session.expire_all()
    assert db_session.get(File, file_id) is None and fake_s3.objects == {}


def test_migration_0016_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0015")
    try:
        with engine.connect() as conn:
            exam_cols = {r[0] for r in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'exams'"))}
            q_cols = {r[0] for r in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'exam_questions'"))}
            assert not {"kind", "blueprint"} & exam_cols
            assert not {"lesson_id", "explanation_text", "explanation_image_file_id"} & q_cols
            assert "bank_question_id" in q_cols
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        triggers = set(conn.execute(text("SELECT tgname FROM pg_trigger WHERE tgrelid = 'exam_questions'::regclass")).scalars())
        assert "trg_qfd_exam_questions_explanation_image_file_id" in triggers
        assert conn.execute(text("SELECT column_default FROM information_schema.columns WHERE table_name = 'exams' AND column_name = 'kind'")).scalar().startswith("'basic'")
