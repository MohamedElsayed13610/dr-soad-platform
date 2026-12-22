"""R1 (docs/dr-soad/SPEC.md §16 D1-D5, D15; brief PHASE-R.md R1): stage on the group, review lessons
for Advanced groups, no direct enrolment, moving students to a new group with their points, forms
that pick a track + stage, student address."""

from datetime import timedelta

import pytest

from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.audit import AuditLog
from app.models.courses import Course, CourseStage, CourseTrack
from app.models.groups import Enrollment, GroupCourseEnrollment, GroupMembership, GroupPoints, StudentGroup
from app.services.access import accessible_course_ids
from tests.test_groups import _make_student
from tests.test_groups_p1 import _add, _course, _login, _points

GROUPS = "/api/v1/admin/groups"


def _stage_group(admin_client, name, track, stage, schedule="الخميس، 6:00 م"):
    r = admin_client.post(GROUPS, json={"name": name, "track": track, "stage": stage, "schedule_text": schedule})
    assert r.status_code == 201, r.text
    return r.json()


@pytest.mark.parametrize("track", ["est", "sat"])
@pytest.mark.parametrize("stage", ["basics", "advanced"])
def test_a_group_is_created_with_a_track_and_stage(admin_client, db_session, track, stage):
    first = _stage_group(admin_client, "AA", track, stage)
    second = _stage_group(admin_client, "BB", track, stage)
    assert (first["track"], first["stage"]) == (track, stage)
    assert first["course_id"] == second["course_id"]  # the stage's course is made once and shared
    review = [c for c in first["courses"] if c["is_review"]]
    assert len(review) == (1 if stage == "advanced" else 0)
    if review:
        course = db_session.get(Course, review[0]["id"])
        assert (course.track.value, course.stage) == (track, CourseStage.basics)
    audit = db_session.query(AuditLog).filter_by(action="group.create", entity_id=str(first["id"])).one()
    assert audit.summary["stage"] == stage


def test_a_group_makes_its_stage_visible(admin_client, db_session):
    hidden = _course(db_session, "EST draft", track=CourseTrack.est)
    hidden.is_published = False
    db_session.commit()
    group = _stage_group(admin_client, "AA", "est", "advanced")
    db_session.expire_all()
    assert db_session.get(Course, hidden.id).is_published  # the Basics review course too
    assert db_session.get(Course, group["course_id"]).is_published


def test_track_and_stage_are_required_and_go_together(admin_client):
    assert admin_client.post(GROUPS, json={"name": "None"}).status_code == 422
    assert admin_client.post(GROUPS, json={"name": "Half", "track": "est"}).status_code == 422
    assert admin_client.post(GROUPS, json={"name": "Bad", "track": "act", "stage": "basics"}).status_code == 422


def test_two_courses_for_one_stage_are_never_guessed_between(admin_client, db_session):
    _course(db_session, "SAT one", track=CourseTrack.sat)
    _course(db_session, "SAT two", track=CourseTrack.sat)
    r = admin_client.post(GROUPS, json={"name": "SAT", "track": "sat", "stage": "basics"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "STAGE_DUPLICATED"
    assert len(r.json()["error"]["details"]["courses"]) == 2
    assert db_session.query(Course).filter_by(track=CourseTrack.sat).count() == 2
    assert db_session.query(StudentGroup).filter_by(name="SAT").count() == 0
    stages = {(s["track"], s["stage"]): s for s in admin_client.get(f"{GROUPS}/stages").json()}
    assert stages[("sat", "basics")]["course_id"] is None and len(stages[("sat", "basics")]["duplicated"]) == 2


def test_the_four_stages_are_listed_in_order(admin_client, db_session):
    _course(db_session, "EST basics", lessons=3)
    rows = admin_client.get(f"{GROUPS}/stages").json()
    assert [(r["track"], r["stage"], r["label"]) for r in rows] == [
        ("est", "basics", "EST · بيزكس"), ("est", "advanced", "EST · أدفانسد"),
        ("sat", "basics", "SAT · بيزكس"), ("sat", "advanced", "SAT · أدفانسد"),
    ]
    assert rows[0]["lessons_count"] == 3 and all(r["course_id"] for r in rows)
    assert admin_client.get(f"{GROUPS}/stages").json() == rows  # idempotent: nothing new is made
    assert db_session.query(Course).count() == 4


def test_changing_the_stage_replaces_the_grants_and_keeps_the_rest(admin_client, db_session):
    group = _stage_group(admin_client, "EST", "est", "advanced")
    r = admin_client.patch(f"{GROUPS}/{group['id']}", json={"name": "EST", "track": "est", "stage": "basics"})
    assert r.status_code == 200, r.text
    assert r.json()["stage"] == "basics" and r.json()["schedule_text"] == "الخميس، 6:00 م"
    rows = db_session.query(GroupCourseEnrollment).filter_by(group_id=group["id"]).all()
    assert [(row.course_id, row.is_review) for row in rows] == [(r.json()["course_id"], False)]
    # Renaming alone keeps the stage.
    renamed = admin_client.patch(f"{GROUPS}/{group['id']}", json={"name": "EST 2"}).json()
    assert (renamed["name"], renamed["stage"]) == ("EST 2", "basics")


def test_promote_and_course_assignment_are_gone(admin_client):
    group = _stage_group(admin_client, "GG", "est", "basics")
    assert admin_client.post(f"{GROUPS}/{group['id']}/promote", json={}).status_code in (404, 405)
    assert admin_client.put(f"{GROUPS}/{group['id']}/courses/{group['course_id']}", json={}).status_code in (404, 405)


def test_access_comes_only_through_the_group(admin_client, db_session):
    group = _stage_group(admin_client, "EST", "est", "basics")
    course = db_session.get(Course, group["course_id"])
    student = _make_student(db_session, "DS-200020")
    db_session.add(Enrollment(user_id=student.id, course_id=course.id))  # an old direct row
    db_session.commit()
    assert accessible_course_ids(db_session, student.id) == set()
    _add(admin_client, group["id"], student)
    assert accessible_course_ids(db_session, student.id) == {course.id}


def test_move_students_to_a_new_advanced_group_with_their_points(admin_client, db_session):
    old = _stage_group(admin_client, "EST basics", "est", "basics")
    s1, s2, stays = (_make_student(db_session, f"DS-20000{i}") for i in (1, 2, 3))
    _add(admin_client, old["id"], s1, s2, stays)
    _points(admin_client, old["id"], s1, 340)
    r = admin_client.post(f"{GROUPS}/move-students", json={
        "student_ids": [s1.id, s2.id],
        "target": {"new_group": {"name": "EST الخميس", "track": "est", "stage": "advanced", "schedule_text": "الخميس"}},
    })
    assert r.status_code == 200, r.text
    new = r.json()["group"]
    assert (r.json()["moved"], new["stage"], new["members_count"]) == (2, "advanced", 2)
    db_session.expire_all()
    assert {m.user_id: m.group_id for m in db_session.query(GroupMembership)} == {s1.id: new["id"], s2.id: new["id"], stays.id: old["id"]}
    assert [(p.group_id, p.points) for p in db_session.query(GroupPoints).filter_by(user_id=s1.id)] == [(new["id"], 340)]
    # Advanced students keep the Basics lessons as review (D5).
    assert accessible_course_ids(db_session, s1.id) == {new["course_id"], old["course_id"]}
    assert db_session.query(AuditLog).filter_by(action="group.move_students").one().summary["moved"] == 2


def test_move_students_to_an_existing_group(admin_client, db_session):
    a, b = _stage_group(admin_client, "AA", "est", "basics"), _stage_group(admin_client, "BB", "sat", "basics")
    student = _make_student(db_session, "DS-200010")
    _add(admin_client, a["id"], student)
    r = admin_client.post(f"{GROUPS}/move-students", json={"student_ids": [student.id], "target": {"group_id": b["id"]}})
    assert r.status_code == 200 and r.json()["moved"] == 1
    db_session.expire_all()
    assert db_session.query(GroupMembership).filter_by(user_id=student.id).one().group_id == b["id"]


def test_a_wrong_student_moves_nobody_and_creates_nothing(admin_client, db_session):
    a = _stage_group(admin_client, "AA", "est", "basics")
    student = _make_student(db_session, "DS-200011")
    _add(admin_client, a["id"], student)
    target = {"new_group": {"name": "New", "track": "est", "stage": "advanced"}}
    r = admin_client.post(f"{GROUPS}/move-students", json={"student_ids": [student.id, 999999], "target": target})
    assert r.status_code == 404 and r.json()["error"]["code"] == "STUDENT_NOT_FOUND"
    db_session.expire_all()
    assert db_session.query(StudentGroup).filter_by(academy_id=get_default_academy_id(db_session), name="New").count() == 0
    assert db_session.query(GroupMembership).filter_by(user_id=student.id).one().group_id == a["id"]
    both = {"group_id": a["id"], **target}
    assert admin_client.post(f"{GROUPS}/move-students", json={"student_ids": [student.id], "target": both}).status_code == 422
    assert admin_client.post(f"{GROUPS}/move-students", json={"student_ids": [student.id], "target": {"group_id": 999999}}).status_code == 404


def test_students_cannot_move_students(admin_client, db_session):
    group = _stage_group(admin_client, "AA", "est", "basics")
    student = _make_student(db_session, "DS-200012")
    r = _login("DS-200012").post(f"{GROUPS}/move-students", json={"student_ids": [student.id], "target": {"group_id": group["id"]}})
    assert r.status_code == 403


def test_exams_and_sessions_pick_a_stage_or_a_group(admin_client, db_session):
    group = _stage_group(admin_client, "SAT A", "sat", "advanced")
    by_stage = admin_client.post("/api/v1/admin/exams", json={"title": "Quiz", "track": "sat", "stage": "basics"})
    assert by_stage.status_code == 201, by_stage.text
    sat_basics = next(c["id"] for c in group["courses"] if c["is_review"])
    assert by_stage.json()["course_id"] == sat_basics
    by_group = admin_client.post("/api/v1/admin/exams", json={"title": "Group quiz", "group_id": group["id"]})
    assert by_group.status_code == 201 and by_group.json()["course_id"] == group["course_id"]
    assert admin_client.post("/api/v1/admin/exams", json={"title": "Nothing"}).json()["error"]["code"] == "STAGE_REQUIRED"
    assert admin_client.post("/api/v1/admin/exams", json={"title": "Half", "track": "sat"}).json()["error"]["code"] == "STAGE_INCOMPLETE"
    now = utcnow()
    live = admin_client.post("/api/v1/admin/live-sessions", json={
        "title": "حصة", "group_id": group["id"], "join_url": "https://meet.example/x",
        "starts_at": (now + timedelta(days=1)).isoformat(), "ends_at": (now + timedelta(days=1, hours=1)).isoformat(),
    })
    assert live.status_code == 201, live.text
    assert live.json()["course_id"] == group["course_id"]


def test_address_round_trip(admin_client):
    r = admin_client.post("/api/v1/admin/students", json={"full_name": "سارة محمود", "address": " مصر الجديدة، القاهرة "})
    assert r.status_code == 201, r.text
    student = r.json()["student"]
    assert student["address"] == "مصر الجديدة، القاهرة"
    listed = admin_client.get("/api/v1/admin/students").json()["items"]
    assert [s["address"] for s in listed if s["id"] == student["id"]] == ["مصر الجديدة، القاهرة"]
    url = f"/api/v1/admin/students/{student['id']}"
    assert admin_client.patch(url, json={"full_name": "سارة م"}).json()["address"] == "مصر الجديدة، القاهرة"
    assert admin_client.patch(url, json={"address": ""}).json()["address"] == ""
    assert admin_client.patch(url, json={"address": "x" * 201}).status_code == 422


def test_check_lists_direct_enrolments_without_a_group(admin_client, db_session):
    from app.cli.check_direct_enrolments import students_without_group

    course = _course(db_session, "Old course")
    alone, grouped = _make_student(db_session, "DS-200030"), _make_student(db_session, "DS-200031")
    group = _stage_group(admin_client, "GG", "est", "basics")
    _add(admin_client, group["id"], grouped)
    db_session.add_all([Enrollment(user_id=alone.id, course_id=course.id), Enrollment(user_id=grouped.id, course_id=course.id)])
    db_session.commit()
    assert students_without_group(db_session) == [(alone.id, "DS-200030", alone.full_name)]
