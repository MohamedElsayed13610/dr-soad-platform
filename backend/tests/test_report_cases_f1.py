"""Foundation 1.1 (2026-12-25): the attempt report for all correct, all wrong, all skipped and a mix,
on a quiz and on a mock. Every count adds up: the hero, the per-lesson rows and the questions."""

import pytest

from tests.test_appearance import _authed
from tests.test_attempt_report_p3 import _basic_exam, _student, _take
from tests.test_mocks_p4 import API, KEY, _create, _fill, _key, _setup, _tag
from tests.test_student_exams import _enroll, _make_student

QUIZ_KEY = "BBBBDD"  # _basic_exam: four Solving Equations questions (B), two Inequalities (D)
WRONG = {"A": "B", "B": "C", "C": "D", "D": "A"}


def _picks(key, case):
    n = len(key)
    if case == "all_correct":
        return {p: key[p - 1] for p in range(1, n + 1)}
    if case == "all_wrong":
        return {p: WRONG[key[p - 1]] for p in range(1, n + 1)}
    if case == "all_skipped":
        return {}
    # mixed: the first half right, then wrong, every fourth question left empty
    return {p: (key[p - 1] if p <= n // 2 else WRONG[key[p - 1]]) for p in range(1, n + 1) if p % 4}


def _expected(key, case):
    picks = _picks(key, case)
    correct = sum(1 for p, label in picks.items() if label == key[p - 1])
    return correct, len(picks) - correct, len(key) - len(picks)


def _check(rep, key, case):
    correct, wrong, skipped = _expected(key, case)
    n = len(key)
    assert (rep["correct"], rep["wrong"], rep["skipped"], rep["total"]) == (correct, wrong, skipped, n), case
    assert rep["percentage"] == round(100 * correct / n)
    assert [q["result"] for q in rep["questions"]].count("correct") == correct
    assert [q["result"] for q in rep["questions"]].count("wrong") == wrong
    assert [q["result"] for q in rep["questions"]].count("skipped") == skipped
    assert all(q["selected_choice_id"] is None for q in rep["questions"] if q["result"] == "skipped")
    for field in ("correct", "wrong", "skipped", "total"):
        assert sum(lesson[field] for lesson in rep["lessons"]) == rep[field], (case, field)
    for lesson in rep["lessons"]:
        assert lesson["percentage"] == round(100 * lesson["correct"] / lesson["total"])
    return correct


CASES = ("all_correct", "all_wrong", "all_skipped", "mixed")


def test_quiz_report_cases(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    for i, case in enumerate(CASES):
        student = _student(db_session, course, f"DS-09120{i}")
        attempt_id = _take(student, exam["id"], _picks(QUIZ_KEY, case))
        r = student.get(f"/api/v1/me/attempts/{attempt_id}/report")
        assert r.status_code == 200, (case, r.text)
        rep = r.json()
        correct = _check(rep, QUIZ_KEY, case)
        assert rep["scaled_score"] is None and rep["score_points"] == correct
        assert admin_client.get(f"/api/v1/admin/attempts/{attempt_id}/report").json()["questions"] == rep["questions"]


@pytest.mark.parametrize("case", CASES)
def test_mock_report_cases(admin_client, db_session, fake_s3, case):
    adv, (eq, ineq, _) = _setup(db_session)
    exam_id = _create(admin_client, adv).json()["id"]
    _fill(admin_client, exam_id, 50)
    _key(admin_client, exam_id)
    _tag(admin_client, exam_id, (1, 30, eq.id), (31, 50, ineq.id))
    assert admin_client.post(f"{API}/{exam_id}/publish").status_code == 200
    _enroll(db_session, _make_student(db_session, "DS-091301"), adv)
    student = _authed("DS-091301", "Whatever123!")

    attempt_id = _take(student, exam_id, _picks(KEY, case))
    r = student.get(f"/api/v1/me/attempts/{attempt_id}/report")
    assert r.status_code == 200, r.text
    rep = r.json()
    correct = _check(rep, KEY, case)
    assert rep["exam_kind"] == "mock"
    assert rep["scaled_score"] == min(rep["scaled_max"], rep["scaled_base"] + correct * rep["scaled_per_correct"])
    assert [lesson["name"] for lesson in rep["lessons"]] and len(rep["questions"]) == 50
