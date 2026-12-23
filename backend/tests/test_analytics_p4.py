"""P4 part 2 (SPEC §13 «تحليلاتي»): per-stage analytics from the student's own attempts, lesson
progress, attendance and group points; scaled mock scores from settings; isolation and query count."""

from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.time import utcnow
from app.main import app
from app.models.courses import Lesson, Section
from tests.test_appearance import _authed
from tests.test_attempt_report_p3 import _basic_exam, _student, _take
from tests.test_mocks_p4 import KEY, _create, _fill, _key, _setup, _tag
from tests.test_query_counts import count_queries
from tests.test_student_exams import _enroll, _make_student
from tests.helpers import complete_lesson

ME = "/api/v1/me/analytics"


def test_basics_stage(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course, "DS-090401")
    # Q1–Q4 Solving Equations: right, right, wrong, skipped. Q5–Q6 Inequalities: right, wrong.
    _take(student, exam["id"], {1: "B", 2: "B", 3: "A", 5: "D", 6: "A"})
    user_id = student.get("/api/v1/auth/me").json()["id"]
    first_lesson = db_session.scalar(select(Lesson).join(Section).where(Section.course_id == course.id).order_by(Lesson.position))
    complete_lesson(db_session, user_id, first_lesson.id)
    db_session.commit()

    r = student.get(ME)
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["stage"], body["current_stage"], body["track"], body["stages"]) == ("basics", "basics", "est", ["basics"])
    assert body["advanced"] is None
    b = body["basics"]
    assert (b["quizzes_total"], b["quizzes_done"], b["avg_points"], b["avg_total"], b["avg_percentage"]) == (1, 1, 3.0, 6.0, 50)
    assert (b["lessons_total"], b["lessons_done"]) == (2, 1)
    assert [(s["title"], s["done"], s["total"]) for s in b["sections"]] == [("Unit 1", 1, 2)]
    assert [(p["title"], p["value"]) for p in body["trend"]] == [(exam["title"], 50)]
    assert {(lesson["title"], lesson["correct"], lesson["total"], lesson["percentage"]) for lesson in body["lessons"]} == {
        ("Solving Equations", 2, 4, 50), ("Inequalities", 1, 2, 50),
    }
    assert len(body["weeks"]) == 8 and body["weeks"][-1]["answered"] == 5 and sum(w["answered"] for w in body["weeks"]) == 5
    assert body["attendance"] == {"rate": None, "total": 0, "absent": 0, "late": 0}
    # Access only through a group now (SPEC §16 D2): her group's points card. R3: the 50 % first
    # quiz attempt paid round(50 % × 50) = 25.
    assert body["points"]["points"] == 25

    # The other stage is empty until she has an advanced course.
    adv = student.get(ME, params={"stage": "advanced"}).json()
    assert adv["stage"] == "advanced" and adv["advanced"]["mocks_total"] == 0 and adv["trend"] == [] and adv["basics"] is None
    assert student.get(ME, params={"stage": "expert"}).status_code == 422


def test_advanced_stage_scaled_scores_and_points(admin_client, db_session, fake_s3):
    adv, (eq, ineq, _) = _setup(db_session)
    taken = _create(admin_client, adv).json()["id"]
    _fill(admin_client, taken, 50)
    assert _key(admin_client, taken, publish=True).status_code == 200
    assert _tag(admin_client, taken, (1, 20, eq.id), (21, 50, ineq.id)).status_code == 200
    later = _create(admin_client, adv, source_label="EST مارس 2025").json()["id"]
    _fill(admin_client, later, 50)
    assert _key(admin_client, later, publish=True).status_code == 200
    starts = (utcnow() + timedelta(days=3)).replace(microsecond=0)
    assert admin_client.patch(f"/api/v1/admin/exams/{later}", json={"starts_at": starts.isoformat()}).status_code == 200

    user = _make_student(db_session, "DS-090402")
    basics_course = eq.section.course
    _enroll(db_session, user, basics_course)
    group = admin_client.post("/api/v1/admin/groups", json={"name": "EST أدفانسد", "track": adv.track.value, "stage": adv.stage.value}).json()
    assert admin_client.post(f"/api/v1/admin/groups/{group['id']}/members", json={"student_ids": [user.id]}).status_code == 200
    assert admin_client.put(f"/api/v1/admin/groups/{group['id']}/points/{user.id}", json={"points": 120}).status_code == 200
    student = _authed("DS-090402", "Whatever123!")

    _take(student, taken, {pos: KEY[pos - 1] for pos in range(1, 31)})  # Q1–Q30 right: 20 eq + 10 ineq; Q31–Q50 skipped

    body = student.get(ME).json()
    assert (body["stage"], body["current_stage"], body["stages"]) == ("advanced", "advanced", ["basics", "advanced"])
    a = body["advanced"]
    assert (a["mocks_total"], a["mocks_done"], a["avg_scaled"], a["best_scaled"], a["best_title"], a["scaled_max"]) == (
        2, 1, 600, 600, "EST يناير 2025", 800,
    )
    assert a["next_mock_at"] is not None
    assert [(m["title"], m["scaled"]) for m in a["mocks"]] == [("EST يناير 2025", 600), ("EST مارس 2025", None)]
    assert [p["value"] for p in body["trend"]] == [600]
    assert [(lesson["title"], lesson["percentage"]) for lesson in body["lessons"]] == [("Solving Equations", 100), ("Inequalities", 33)]
    # 120 by hand + R3's first mock attempt at 60 % of 100 = 60.
    assert body["points"] == {"group_name": "EST أدفانسد", "points": 180, "rank": 1, "of": 1}
    assert body["weeks"][-1]["answered"] == 30

    # The admin's student profile shows the same scaled score (was a percentage until P4).
    overview = admin_client.get(f"/api/v1/admin/students/{user.id}/overview").json()
    advanced = next(s for s in overview["stages"] if s["stage"] == "advanced")
    assert (advanced["average_scaled"], advanced["mocks"]) == (600, 1)
    assert [(e["exam_title"], e["scaled"]) for e in overview["exams"]] == [("EST يناير 2025", 600)]

    # Scaled score follows the settings (SPEC §6.2).
    assert admin_client.put("/api/v1/admin/settings", json={"scaled_base": 200, "scaled_per_correct": 20}).status_code == 200
    assert student.get(ME).json()["advanced"]["best_scaled"] == 800  # 200 + 30×20 = 800, capped at 800

    # Basics stays readable after the move (SPEC §3).
    basics = student.get(ME, params={"stage": "basics"}).json()
    assert basics["stage"] == "basics" and basics["current_stage"] == "advanced" and basics["basics"]["lessons_total"] == 3


def test_only_her_own_numbers_and_roles(admin_client, db_session, engine):
    course, exam = _basic_exam(admin_client, db_session)
    first = _student(db_session, course, "DS-090403")
    _take(first, exam["id"], {1: "B", 2: "B"})
    second = _student(db_session, course, "DS-090404")
    body = second.get(ME).json()
    assert body["basics"]["quizzes_done"] == 0 and body["trend"] == [] and body["lessons"] == []
    assert sum(w["answered"] for w in body["weeks"]) == 0

    assert TestClient(app).get(ME).status_code == 401  # no session (admin_client shares `client`'s cookies)
    assert admin_client.get(ME).status_code == 403

    # A fixed number of queries, whatever the number of exams.
    with count_queries(engine) as statements:
        assert first.get(ME).status_code == 200
    assert len(statements) <= 16, "\n".join(statements)


def test_expired_subscription_sees_nothing(admin_client, db_session):
    from app.models.identity import SubscriptionStatus

    course, exam = _basic_exam(admin_client, db_session)
    user = _make_student(db_session, "DS-090405", subscription=SubscriptionStatus.expired)
    _enroll(db_session, user, course)
    r = _authed("DS-090405", "Whatever123!").get(ME)
    # Same as the home screen: the page opens, but no course, exam or result data comes back.
    assert r.status_code == 200
    body = r.json()
    assert (body["stages"], body["trend"], body["lessons"], body["basics"]["quizzes_total"], body["basics"]["lessons_total"]) == ([], [], [], 0, 0)


def test_trend_points_carry_the_group_average(admin_client, db_session):
    """PHASE-R R5.5: the chart's dashed line is the group's average, best attempt per member."""
    from app.models.groups import GroupMembership

    course, exam = _basic_exam(admin_client, db_session)
    me = _student(db_session, course, "DS-090451")
    _take(me, exam["id"], {1: "B", 2: "B", 3: "A", 5: "D", 6: "A"})  # 50 %
    my_id = me.get("/api/v1/auth/me").json()["id"]
    group_id = db_session.scalar(select(GroupMembership.group_id).where(GroupMembership.user_id == my_id))
    mate_user = _make_student(db_session, "DS-090452")
    db_session.add(GroupMembership(group_id=group_id, user_id=mate_user.id))
    db_session.commit()
    mate = _authed("DS-090452", "Whatever123!")
    _take(mate, exam["id"], {})  # 0 %
    outsider = _student(db_session, course, "DS-090453")  # another group: not counted
    _take(outsider, exam["id"], {1: "B", 2: "B", 5: "D"})

    trend = me.get(ME).json()["trend"]
    assert [(p["value"], p["group_avg"]) for p in trend] == [(50, 25)]
    assert [(p["value"], p["group_avg"]) for p in mate.get(ME).json()["trend"]] == [(0, 25)]
