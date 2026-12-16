"""P2 (SPEC §5, design Admin-Bank): the question bank — lessons with counts, one-by-one questions,
images + one answer key, Excel import, archive-on-delete, permissions, migration 0015."""

import io

from openpyxl import Workbook, load_workbook

from app.core.search import normalize_search_text
from app.db.scope import get_default_academy_id
from app.models.bank import BankQuestion
from app.models.courses import Course, CourseStage, CourseTrack, Lesson, Section
from app.models.exams import Exam, ExamQuestion, QuestionType
from tests.images import FAKE_PNG
from tests.test_appearance import _assistant_client, _student_client
from tests.test_query_counts import count_queries

API = "/api/v1/admin/bank"


def _course(db, title, lessons, *, track=CourseTrack.est, stage=CourseStage.basics):
    course = Course(academy_id=get_default_academy_id(db), title=title, title_search=normalize_search_text(title), track=track, stage=stage)
    db.add(course)
    db.flush()
    section = Section(course_id=course.id, title="Unit 1", position=1)
    db.add(section)
    db.flush()
    made = []
    for i, name in enumerate(lessons):
        lesson = Lesson(section_id=section.id, title=name, position=i)
        db.add(lesson)
        made.append(lesson)
    db.commit()
    return course, made


def _text_q(lesson_id, **over):
    body = {
        "lesson_id": lesson_id, "prompt_text": "Find the slope of the line through (1, 2) and (4, 11).", "difficulty": "easy",
        "choices": [{"label": "A", "text": "1"}, {"label": "B", "text": "2"}, {"label": "C", "text": "3"}, {"label": "D", "text": "4"}],
        "correct_label": "C",
    }
    body.update(over)
    return body


def _upload(admin_client, n=1):
    ids = []
    for i in range(n):
        r = admin_client.post("/api/v1/admin/files", files={"file": (f"q{i}.png", FAKE_PNG, "image/png")}, data={"purpose": "question_image"})
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])
    return ids


def test_lessons_list_basics_courses_of_the_track_with_counts(admin_client, db_session):
    _, (eq, ineq) = _course(db_session, "EST I Basics", ["Solving Equations", "Inequalities"])
    _course(db_session, "EST Advanced", ["Mock review"], stage=CourseStage.advanced)
    _, (ratios,) = _course(db_session, "SAT Basics", ["Ratios"], track=CourseTrack.sat)
    for _ in range(2):
        assert admin_client.post(f"{API}/questions", json=_text_q(eq.id)).status_code == 201
    assert admin_client.post(f"{API}/questions", json=_text_q(ratios.id)).status_code == 201

    est = admin_client.get(f"{API}/lessons?track=est").json()
    assert [c["title"] for c in est["courses"]] == ["EST I Basics"]
    assert [(x["id"], x["title"], x["count"]) for x in est["courses"][0]["lessons"]] == [(eq.id, "Solving Equations", 2), (ineq.id, "Inequalities", 0)]
    assert est["courses"][0]["lessons"][0]["by_difficulty"] == {"easy": 2, "medium": 0, "hard": 0}
    sat = admin_client.get(f"{API}/lessons?track=sat").json()
    assert [(x["id"], x["title"], x["count"]) for x in sat["courses"][0]["lessons"]] == [(ratios.id, "Ratios", 1)]


def test_create_text_question_and_its_rules(admin_client, db_session):
    _, (lesson,) = _course(db_session, "EST Basics", ["Equation of Line"])
    _, (adv,) = _course(db_session, "EST Adv", ["Adv lesson"], stage=CourseStage.advanced)
    r = admin_client.post(f"{API}/questions", json=_text_q(lesson.id, source_kind="real_exam", source_label="EST يناير 2025", source_number=12, explanation_text="m = 9/3"))
    assert r.status_code == 201, r.text
    q = r.json()
    assert (q["track"], q["lesson_title"], q["correct_label"], q["source_label"], q["source_number"], q["used_in_exams"]) == ("est", "Equation of Line", "C", "EST يناير 2025", 12, 0)
    assert [(c["label"], c["text"], c["is_correct"]) for c in q["choices"]] == [("A", "1", False), ("B", "2", False), ("C", "3", True), ("D", "4", False)]

    assert admin_client.post(f"{API}/questions", json=_text_q(adv.id)).json()["error"]["code"] == "BANK_LESSON_NOT_BASICS"
    assert admin_client.post(f"{API}/questions", json=_text_q(999999)).status_code == 404
    assert admin_client.post(f"{API}/questions", json=_text_q(lesson.id, prompt_text="  ")).status_code == 422
    missing = _text_q(lesson.id, choices=[{"label": "A", "text": "1"}, {"label": "B", "text": "2"}])
    assert admin_client.post(f"{API}/questions", json=missing).json()["error"]["code"] == "BANK_CHOICES_REQUIRED"
    assert admin_client.post(f"{API}/questions", json=_text_q(lesson.id, correct_label="E")).status_code == 422


def test_image_question_needs_no_choice_text(admin_client, db_session, fake_s3):
    _, (lesson,) = _course(db_session, "EST Basics", ["Powers"])
    (file_id,) = _upload(admin_client)
    r = admin_client.post(f"{API}/questions", json={"lesson_id": lesson.id, "image_file_id": file_id, "correct_label": "B"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["image_url"] and body["correct_label"] == "B" and [c["text"] for c in body["choices"]] == ["", "", "", ""]
    from app.models.files import PendingFileDeletion

    assert admin_client.delete(f"{API}/questions/{body['id']}").json() == {"archived": False}
    assert db_session.query(PendingFileDeletion).filter_by(file_id=file_id).count() == 1  # the image goes too
    logo = admin_client.post("/api/v1/admin/files", files={"file": ("l.png", FAKE_PNG, "image/png")}, data={"purpose": "logo"}).json()["id"]
    assert admin_client.post(f"{API}/questions", json={"lesson_id": lesson.id, "image_file_id": logo, "correct_label": "A"}).json()["error"]["code"] == "FILE_INVALID"


def test_list_filters(admin_client, db_session):
    _, (a, b) = _course(db_session, "EST Basics", ["L1", "L2"])
    admin_client.post(f"{API}/questions", json=_text_q(a.id, difficulty="easy"))
    admin_client.post(f"{API}/questions", json=_text_q(a.id, difficulty="hard", source_kind="real_exam", source_label="EST يونيو 2025"))
    admin_client.post(f"{API}/questions", json=_text_q(b.id, difficulty="hard"))

    def ids(qs):
        return admin_client.get(f"{API}/questions?{qs}").json()

    assert ids(f"lesson_id={a.id}")["total"] == 2
    assert ids(f"lesson_id={a.id}&difficulty=hard")["total"] == 1
    assert ids("source=real_exam")["items"][0]["source_label"] == "EST يونيو 2025"
    assert ids("track=est&difficulty=hard")["total"] == 2
    assert ids("track=sat")["total"] == 0


def test_patch_answer_only_keeps_choice_texts_and_moving_lesson_moves_track(admin_client, db_session):
    _, (est_lesson,) = _course(db_session, "EST Basics", ["L"])
    _, (sat_lesson,) = _course(db_session, "SAT Basics", ["S"], track=CourseTrack.sat)
    q = admin_client.post(f"{API}/questions", json=_text_q(est_lesson.id)).json()
    r = admin_client.patch(f"{API}/questions/{q['id']}", json={"correct_label": "A"})
    assert r.status_code == 200, r.text
    assert [c["text"] for c in r.json()["choices"]] == ["1", "2", "3", "4"] and r.json()["correct_label"] == "A"
    moved = admin_client.patch(f"{API}/questions/{q['id']}", json={"lesson_id": sat_lesson.id, "difficulty": "hard"}).json()
    assert (moved["track"], moved["lesson_id"], moved["difficulty"], moved["prompt_text"]) == ("sat", sat_lesson.id, "hard", q["prompt_text"])
    assert admin_client.patch(f"{API}/questions/{q['id']}", json={"choices": [{"label": "A", "text": "x"}]}).json()["error"]["code"] == "BANK_CHOICES_REQUIRED"


def test_delete_unused_removes_used_archives(admin_client, db_session):
    course, (lesson,) = _course(db_session, "EST Basics", ["L"])
    unused = admin_client.post(f"{API}/questions", json=_text_q(lesson.id)).json()
    used = admin_client.post(f"{API}/questions", json=_text_q(lesson.id)).json()
    exam = Exam(academy_id=get_default_academy_id(db_session), course_id=course.id, title="Quiz")
    db_session.add(exam)
    db_session.flush()
    db_session.add(ExamQuestion(exam_id=exam.id, question_type=QuestionType.text_mcq, prompt_text="copy", bank_question_id=used["id"]))
    db_session.commit()

    listed = {q["id"]: q["used_in_exams"] for q in admin_client.get(f"{API}/questions?lesson_id={lesson.id}").json()["items"]}
    assert listed == {unused["id"]: 0, used["id"]: 1}
    assert admin_client.delete(f"{API}/questions/{unused['id']}").json() == {"archived": False}
    assert admin_client.delete(f"{API}/questions/{used['id']}").json() == {"archived": True}
    assert admin_client.get(f"{API}/questions?lesson_id={lesson.id}").json()["total"] == 0
    assert db_session.get(BankQuestion, used["id"]) is not None and db_session.get(BankQuestion, unused["id"]) is None
    assert admin_client.get(f"{API}/lessons").json()["courses"][0]["lessons"][0]["count"] == 0
    assert admin_client.patch(f"{API}/questions/{used['id']}", json={"difficulty": "hard"}).status_code == 404


def test_deleted_lesson_leaves_its_questions_without_a_lesson(admin_client, db_session):
    _, (lesson,) = _course(db_session, "EST Basics", ["Gone"])
    admin_client.post(f"{API}/questions", json=_text_q(lesson.id))
    db_session.delete(db_session.get(Lesson, lesson.id))
    db_session.commit()
    assert admin_client.get(f"{API}/lessons").json()["no_lesson_count"] == 1
    items = admin_client.get(f"{API}/questions?no_lesson=true").json()["items"]
    assert len(items) == 1 and items[0]["lesson_id"] is None


def test_bulk_images_with_answer_key(admin_client, db_session, fake_s3):
    _, (lesson,) = _course(db_session, "EST Basics", ["Percentages"])
    files = _upload(admin_client, 3)
    body = {"lesson_id": lesson.id, "difficulty": "medium", "file_ids": files, "answer_key": "1-A 2-B 3-D"}
    r = admin_client.post(f"{API}/questions/bulk-images", json=body)
    assert r.status_code == 201, r.text
    assert r.json() == {"created": 3}
    items = admin_client.get(f"{API}/questions?lesson_id={lesson.id}").json()["items"]
    assert sorted((q["image_file_id"], q["correct_label"]) for q in items) == sorted(zip(files, "ABD"))

    more = _upload(admin_client, 2)
    def err(**over):
        return admin_client.post(f"{API}/questions/bulk-images", json={**body, "file_ids": more, **over}).json()["error"]["code"]
    assert err(answer_key="ABC") == "ANSWER_KEY_COUNT_MISMATCH"
    assert err(answer_key="AE") == "ANSWER_KEY_INVALID"
    assert err(file_ids=[more[0], more[0]], answer_key="AB") == "BANK_DUPLICATE_IMAGES"
    assert err(file_ids=[more[0], "00000000-0000-0000-0000-000000000000"], answer_key="AB") == "FILE_INVALID"
    assert admin_client.get(f"{API}/questions?lesson_id={lesson.id}").json()["total"] == 3  # nothing half-added


def _sheet(template: bytes, rows):
    wb = load_workbook(io.BytesIO(template))
    ws = wb.active
    ws.delete_rows(2, ws.max_row)
    for row in rows:
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_excel_template_preview_and_commit(admin_client, db_session):
    _, (eq, ratios) = _course(db_session, "EST Basics", ["Solving Equations", "Ratios"])
    template = admin_client.get(f"{API}/import/template.xlsx")
    assert template.status_code == 200 and template.headers["content-type"].startswith("application/vnd.openxmlformats")
    content = _sheet(template.content, [
        ["2x = 6, x = ?", "1", "2", "3", "4", "c", "", "easy", "Divide by 2."],
        ["Ratio 2:4 = ?", "1:2", "2:1", "1:3", "3:1", "A", "ratios", "سهل", ""],
        ["Bad answer", "1", "2", "3", "4", "E", "", "", ""],
        ["Missing D", "1", "2", "3", "", "A", "", "", ""],
        ["Unknown lesson", "1", "2", "3", "4", "A", "Calculus", "", ""],
    ])
    files = {"file": ("bank.xlsx", content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
    preview = admin_client.post(f"{API}/import/preview", files=files, data={"track": "est", "default_lesson_id": str(eq.id)})
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert (body["valid"], body["invalid"]) == (2, 3)
    assert [r["lesson_id"] for r in body["rows"][:2]] == [eq.id, ratios.id]
    assert [bool(r["errors"]) for r in body["rows"]] == [False, False, True, True, True]

    commit = admin_client.post(f"{API}/import/commit", json={"track": "est", "default_lesson_id": eq.id, "rows": [r["data"] for r in body["rows"]]})
    assert commit.status_code == 200, commit.text
    assert commit.json()["created"] == 2 and [f["row"] for f in commit.json()["failed"]] == [4, 5, 6]
    first = admin_client.get(f"{API}/questions?lesson_id={eq.id}").json()["items"][0]
    assert (first["correct_label"], first["difficulty"], first["explanation_text"]) == ("C", "easy", "Divide by 2.")


def test_excel_rejects_bad_files(admin_client, db_session):
    def code(content, name="x.xlsx"):
        return admin_client.post(f"{API}/import/preview", files={"file": (name, content, "application/octet-stream")}, data={"track": "est"}).json()["error"]["code"]

    assert code(b"not a zip") == "IMPORT_FILE_INVALID"
    wb = Workbook()
    wb.active.append(["random", "header"])
    buf = io.BytesIO()
    wb.save(buf)
    assert code(buf.getvalue()) == "IMPORT_FILE_INVALID"


def test_bank_permissions(admin_client, db_session):
    _, (lesson,) = _course(db_session, "EST Basics", ["L"])
    q = admin_client.post(f"{API}/questions", json=_text_q(lesson.id)).json()
    student = _student_client(db_session)
    for method, path in [("get", "/lessons"), ("get", "/questions"), ("post", "/questions"), ("patch", f"/questions/{q['id']}"), ("delete", f"/questions/{q['id']}"), ("get", "/import/template.xlsx")]:
        kwargs = {"json": _text_q(lesson.id)} if method in ("post", "patch") else {}
        assert getattr(student, method)(API + path, **kwargs).status_code == 403, path
    assistant = _assistant_client(db_session)  # SPEC §12: assistants manage the bank
    assert assistant.get(f"{API}/questions").status_code == 200
    assert assistant.post(f"{API}/questions", json=_text_q(lesson.id)).status_code == 201


def test_list_query_count_does_not_grow(admin_client, db_session, engine):
    _, (lesson,) = _course(db_session, "EST Basics", ["L"])

    def measure():
        with count_queries(engine) as statements:
            assert admin_client.get(f"{API}/questions?lesson_id={lesson.id}").status_code == 200
        return len(statements)

    admin_client.post(f"{API}/questions", json=_text_q(lesson.id))
    one = measure()
    for _ in range(6):
        admin_client.post(f"{API}/questions", json=_text_q(lesson.id))
    assert measure() == one


def test_migration_0015_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0014")
    try:
        with engine.connect() as conn:
            assert conn.execute(text("SELECT to_regclass('bank_questions')")).scalar() is None
            cols = {r[0] for r in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'exam_questions'"))}
            assert "bank_question_id" not in cols
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        assert conn.execute(text("SELECT to_regclass('bank_choices')")).scalar() == "bank_choices"
        triggers = set(conn.execute(text("SELECT tgname FROM pg_trigger WHERE tgrelid = 'bank_questions'::regclass")).scalars())
        assert {"trg_qfd_bank_questions_image_file_id", "trg_qfd_bank_questions_explanation_image_file_id"} <= triggers
