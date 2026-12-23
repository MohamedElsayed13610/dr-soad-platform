"""P3 part 4 (SPEC §6.4, design Result): the attempt report for the student and for the admin."""

from tests.test_appearance import _assistant_client, _authed
from tests.test_bank_p2 import _course
from tests.test_exam_builder_p3 import _bank, _blueprint, _build
from tests.test_query_counts import count_queries
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _enroll, _make_student, _publish


def _basic_exam(admin_client, db):
    """6 questions: Solving Equations ×4 (correct B), Inequalities ×2 (correct D)."""
    course, (eq, ineq) = _course(db, "EST Basics", ["Solving Equations", "Inequalities"])
    _bank(db, eq, 4)
    _bank(db, ineq, 2, correct="D")
    exam = _build(admin_client, course, _blueprint(6, (eq, 67), (ineq, 33))).json()
    _publish(admin_client, exam["id"])
    return course, exam


def _student(db, course, code="DS-090101"):
    user = _make_student(db, code)
    _enroll(db, user, course)
    return _authed(code, "Whatever123!")


def _take(student, exam_id, picks):
    """picks: position (1-based) -> label; other questions are skipped."""
    attempt = student.post(f"/api/v1/me/exams/{exam_id}/start").json()
    by_pos = {q["position"]: q for q in attempt["questions"]}
    answers = [
        {"question_id": by_pos[pos]["id"], "choice_id": next(c["id"] for c in by_pos[pos]["choices"] if c["label"] == label)}
        for pos, label in picks.items()
    ]
    r = student.post(f"/api/v1/me/attempts/{attempt['attempt_id']}/submit", json={"client_seq": 1, "answers": answers})
    assert r.status_code == 200, r.text
    return attempt["attempt_id"]


def test_report_after_submit(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    # Q1–Q4 Solving Equations: right, right, wrong, skipped. Q5–Q6 Inequalities: right, wrong.
    attempt_id = _take(student, exam["id"], {1: "B", 2: "B", 3: "A", 5: "D", 6: "C"})

    r = student.get(f"/api/v1/me/attempts/{attempt_id}/report")
    assert r.status_code == 200, r.text
    rep = r.json()
    assert (rep["correct"], rep["wrong"], rep["skipped"], rep["total"]) == (3, 2, 1, 6)
    assert (rep["percentage"], rep["score_points"], rep["total_points"]) == (50, 3, 6)
    assert (rep["exam_kind"], rep["course_stage"], rep["scaled_score"]) == ("basic", "basics", None)
    assert rep["mistakes_added"] == 3 and rep["exam_average"] == 50
    assert [(l["name"], l["correct"], l["wrong"], l["skipped"], l["total"], l["percentage"]) for l in rep["lessons"]] == [
        ("Solving Equations", 2, 1, 1, 4, 50), ("Inequalities", 1, 1, 0, 2, 50),
    ]
    q3 = rep["questions"][2]
    assert q3["result"] == "wrong" and q3["lesson_name"] == "Solving Equations"
    labels = {c["id"]: c["label"] for c in q3["choices"]}
    assert labels[q3["correct_choice_id"]] == "B" and labels[q3["selected_choice_id"]] == "A"
    assert q3["explanation_text"].startswith("why")
    assert rep["questions"][3]["result"] == "skipped" and rep["questions"][3]["selected_choice_id"] is None

    # The exam page links to it.
    assert student.get(f"/api/v1/me/exams/{exam['id']}").json()["latest"]["attempt_id"] == attempt_id

    # Admin sees the same report; assistants too.
    admin = admin_client.get(f"/api/v1/admin/attempts/{attempt_id}/report").json()
    assert admin["questions"] == rep["questions"] and admin["student_name"] == "طالب اختبار"
    assert _assistant_client(db_session).get(f"/api/v1/admin/attempts/{attempt_id}/report").status_code == 200


def test_report_rules(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course)
    running = student.post(f"/api/v1/me/exams/{exam['id']}/start").json()["attempt_id"]
    # No answers before submitting.
    early = student.get(f"/api/v1/me/attempts/{running}/report")
    assert early.status_code == 409 and early.json()["error"]["code"] == "REPORT_NOT_READY"
    assert admin_client.get(f"/api/v1/admin/attempts/{running}/report").status_code == 409

    other = _student(db_session, course, "DS-090102")
    assert other.get(f"/api/v1/me/attempts/{running}/report").status_code == 404
    assert other.get(f"/api/v1/admin/attempts/{running}/report").status_code == 403
    assert admin_client.get("/api/v1/admin/attempts/999999/report").status_code == 404


def test_hand_made_exam_groups_by_topic(admin_client, db_session):
    course, _ = _course(db_session, "EST Basics", ["L1"])
    exam = _create_exam_via_api(admin_client, course.id)
    _add_text_question(admin_client, exam["id"])  # topic "Arithmetic", correct A
    _add_text_question(admin_client, exam["id"], correct="B")
    _publish(admin_client, exam["id"])
    student = _student(db_session, course)
    attempt_id = _take(student, exam["id"], {1: "A", 2: "A"})
    rep = student.get(f"/api/v1/me/attempts/{attempt_id}/report").json()
    assert [(l["key"], l["name"], l["total"], l["percentage"]) for l in rep["lessons"]] == [("t:Arithmetic", "Arithmetic", 2, 50)]
    assert rep["mistakes_added"] == 0  # not from the bank, nothing for «أخطائي»


def test_report_queries_do_not_grow_with_questions(admin_client, db_session, engine):
    course, (small_l, big_l) = _course(db_session, "EST Basics", ["Small", "Big"])
    _bank(db_session, small_l, 2)
    _bank(db_session, big_l, 12)
    small = _build(admin_client, course, _blueprint(2, (small_l, 100))).json()
    big = _build(admin_client, course, _blueprint(12, (big_l, 100))).json()
    for exam in (small, big):
        _publish(admin_client, exam["id"])
    student = _student(db_session, course)
    ids = [_take(student, small["id"], {1: "B"}), _take(student, big["id"], {1: "B", 2: "A"})]

    def measure(attempt_id):
        with count_queries(engine) as statements:
            assert student.get(f"/api/v1/me/attempts/{attempt_id}/report").status_code == 200
        return len(statements)

    assert measure(ids[0]) == measure(ids[1])


def test_report_hero_time_rank_group_average_and_difficulty(admin_client, db_session):
    """PHASE-R R6 (design v2 Exams `report`): time used, rank and average in her group on this exam
    (each member's best), and each question's difficulty for «بالصعوبة»."""
    from sqlalchemy import select

    from app.models.groups import GroupMembership

    course, exam = _basic_exam(admin_client, db_session)
    me = _student(db_session, course, "DS-090461")
    attempt_id = _take(me, exam["id"], {1: "B", 2: "B", 3: "A", 5: "D", 6: "A"})  # 50 %
    my_id = me.get("/api/v1/auth/me").json()["id"]
    group_id = db_session.scalar(select(GroupMembership.group_id).where(GroupMembership.user_id == my_id))
    for code in ("DS-090462", "DS-090463"):
        db_session.add(GroupMembership(group_id=group_id, user_id=_make_student(db_session, code).id))
    db_session.commit()
    _take(_authed("DS-090462", "Whatever123!"), exam["id"], {1: "B", 2: "B", 5: "D", 4: "B", 3: "B", 6: "B"})
    _take(_authed("DS-090463", "Whatever123!"), exam["id"], {})  # 0 %
    outsider = _student(db_session, course, "DS-090464")  # another group: not counted
    _take(outsider, exam["id"], {1: "B", 2: "B", 3: "B", 4: "B", 5: "D", 6: "B"})

    r = me.get(f"/api/v1/me/attempts/{attempt_id}/report").json()
    mate = _best_of(db_session, "DS-090462", exam["id"])
    assert (r["group_size"], r["group_average"]) == (3, round((50 + mate + 0) / 3))
    assert r["group_rank"] == (2 if mate > 50 else 1)
    assert r["duration_minutes"] > 0 and 0 <= r["time_used_s"] <= r["duration_minutes"] * 60
    assert {q["difficulty"] for q in r["questions"]} <= {"easy", "medium", "hard"} and len(r["questions"]) == 6


def _best_of(db_session, code, exam_id):
    from sqlalchemy import func, select

    from app.models.exams import ExamAttempt
    from app.models.identity import User

    user_id = db_session.scalar(select(User.id).where(User.student_code == code))
    return db_session.scalar(select(func.max(ExamAttempt.percentage)).where(ExamAttempt.user_id == user_id, ExamAttempt.exam_id == exam_id))
