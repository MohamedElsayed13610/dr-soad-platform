"""P1 part 1 (docs/dr-soad/SPEC.md §3, §4): group course and lanes, manual per-group points with a
weekly trend, promote, moving with points, one group per student, the student's points card and
stickers."""

from datetime import timedelta

from fastapi.testclient import TestClient

from app.core.search import normalize_search_text
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.main import app as fastapi_app
from app.models.audit import AuditLog
from app.models.courses import Course, CourseStage, CourseTrack, Lesson, LessonProgress, Section
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.groups import GroupCourseEnrollment, GroupMembership, GroupPoints
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from tests.test_appearance import _assistant_client
from tests.test_groups import _make_student
from tests.test_query_counts import count_queries


def _course(db, title, *, track=CourseTrack.est, stage=CourseStage.basics, lessons=0):
    course = Course(
        academy_id=get_default_academy_id(db), title=title, title_search=normalize_search_text(title),
        track=track, stage=stage, is_published=True,
    )
    db.add(course)
    db.flush()
    if lessons:
        section = Section(course_id=course.id, title="Unit 1", position=1)
        db.add(section)
        db.flush()
        for i in range(lessons):
            db.add(Lesson(section_id=section.id, title=f"Lesson {i}", position=i))
    db.commit()
    return course


def _group(admin_client, name, course_id=None, schedule=""):
    r = admin_client.post("/api/v1/admin/groups", json={"name": name, "course_id": course_id, "schedule_text": schedule})
    assert r.status_code == 201, r.text
    return r.json()


def _add(admin_client, group_id, *students):
    r = admin_client.post(f"/api/v1/admin/groups/{group_id}/members", json={"student_ids": [s.id for s in students]})
    assert r.status_code == 200, r.text
    return r.json()["added"]


def _points(admin_client, group_id, student, points):
    return admin_client.put(f"/api/v1/admin/groups/{group_id}/points/{student.id}", json={"points": points})


def _login(code):
    from tests.conftest import AuthedClient

    c = TestClient(fastapi_app)
    r = c.post("/api/v1/auth/login", json={"identifier": code, "password": "Whatever123!"})
    assert r.status_code == 200, r.text
    return AuthedClient(c)


def test_group_has_a_current_course_and_schedule(admin_client, db_session):
    basics = _course(db_session, "EST Basics")
    group = _group(admin_client, "EST بيزكس · السبت", basics.id, "السبت والثلاثاء · 5:00 م")
    assert (group["course_id"], group["course_title"], group["track"], group["stage"]) == (basics.id, "EST Basics", "est", "basics")
    assert group["schedule_text"] == "السبت والثلاثاء · 5:00 م"
    # Members get the course through the group grant.
    assert db_session.query(GroupCourseEnrollment).filter_by(group_id=group["id"], course_id=basics.id).count() == 1


def test_board_puts_groups_in_lanes_with_progress_attendance_and_average(admin_client, db_session):
    basics = _course(db_session, "EST Basics", lessons=4)
    advanced = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    b = _group(admin_client, "Basics A", basics.id)
    _group(admin_client, "Advanced A", advanced.id)
    _group(admin_client, "No course yet")
    s1, s2 = _make_student(db_session, "DS-100001"), _make_student(db_session, "DS-100002")
    _add(admin_client, b["id"], s1, s2)

    lessons = db_session.query(Lesson).join(Section).filter(Section.course_id == basics.id).all()
    for lesson in lessons[:4]:  # s1 finished all 4, s2 none -> 2 per student, 50%
        db_session.add(LessonProgress(user_id=s1.id, lesson_id=lesson.id, completed=True, completed_at=utcnow()))
    now = utcnow()
    session = LiveSession(
        academy_id=get_default_academy_id(db_session), course_id=basics.id, title="Live", join_url="https://meet.example/x",
        starts_at=now - timedelta(hours=2), ends_at=now - timedelta(hours=1),
    )
    db_session.add(session)
    db_session.flush()
    db_session.add_all([
        AttendanceRecord(live_session_id=session.id, user_id=s1.id, status=AttendanceStatus.present),
        AttendanceRecord(live_session_id=session.id, user_id=s2.id, status=AttendanceStatus.absent),
    ])
    exam = Exam(academy_id=get_default_academy_id(db_session), course_id=basics.id, title="Quiz 1", is_published=True)
    db_session.add(exam)
    db_session.flush()
    for student, pct in ((s1, 80), (s2, 60)):
        db_session.add(ExamAttempt(exam_id=exam.id, user_id=student.id, status=AttemptStatus.submitted, expires_at=now, percentage=pct))
    db_session.commit()

    board = admin_client.get("/api/v1/admin/groups/board").json()
    assert [g["name"] for g in board["basics"]] == ["Basics A"]
    assert [g["name"] for g in board["advanced"]] == ["Advanced A"]
    assert [g["name"] for g in board["no_course"]] == ["No course yet"]
    card = board["basics"][0]
    assert (card["members_count"], card["progress_done"], card["progress_total"], card["progress_percent"]) == (2, 2, 4, 50)
    assert card["attendance_percent"] == 50
    assert card["average_percent"] == 70.0
    assert board["advanced"][0]["members_count"] == 0 and board["advanced"][0]["attendance_percent"] is None


def test_points_are_manual_audited_and_ranked_with_a_weekly_trend(admin_client, db_session):
    course = _course(db_session, "EST Basics")
    g = _group(admin_client, "Basics A", course.id)
    a, b, c = (_make_student(db_session, f"DS-10010{i}") for i in range(3))
    _add(admin_client, g["id"], a, b, c)

    before = admin_client.get(f"/api/v1/admin/groups/{g['id']}/standings").json()["members"]
    assert {m["points"] for m in before} == {0} and {m["rank"] for m in before} == {1}
    assert {m["trend"] for m in before} == {0}  # nothing changed this week

    r = _points(admin_client, g["id"], a, 300)
    assert r.status_code == 200, r.text
    rows = {m["student_id"]: m for m in r.json()["members"]}
    assert rows[a.id]["rank"] == 1 and rows[a.id]["points"] == 300
    assert rows[b.id]["rank"] == 2 and rows[b.id]["trend"] == -1  # was tied first when the week started

    r = _points(admin_client, g["id"], b, 500)
    rows = {m["student_id"]: m for m in r.json()["members"]}
    assert [m["student_id"] for m in r.json()["members"]][:2] == [b.id, a.id]
    assert rows[b.id]["trend"] == 0 and rows[a.id]["trend"] == -1

    audit = db_session.query(AuditLog).filter_by(action="points.set").order_by(AuditLog.id).all()
    assert [(e.summary["from"], e.summary["to"]) for e in audit] == [(0, 300), (0, 500)]

    assert _points(admin_client, g["id"], a, -5).status_code == 422
    outsider = _make_student(db_session, "DS-100199")
    assert _points(admin_client, g["id"], outsider, 10).status_code == 404


def test_assistants_can_edit_points_and_students_cannot(admin_client, db_session):
    g = _group(admin_client, "Basics A", _course(db_session, "C").id)
    s = _make_student(db_session, "DS-100201")
    _add(admin_client, g["id"], s)
    assistant = _assistant_client(db_session)
    assert _points(assistant, g["id"], s, 40).status_code == 200
    student = _login("DS-100201")
    assert _points(student, g["id"], s, 9999).status_code == 403
    assert student.get(f"/api/v1/admin/groups/{g['id']}/standings").status_code == 403
    assert student.get("/api/v1/admin/groups/board").status_code == 403


def test_a_student_is_in_one_group_and_moves_with_their_points(admin_client, db_session):
    course = _course(db_session, "C")
    g1, g2 = _group(admin_client, "G1", course.id), _group(admin_client, "G2", course.id)
    s = _make_student(db_session, "DS-100301")
    _add(admin_client, g1["id"], s)
    _points(admin_client, g1["id"], s, 150)

    # Adding to another group moves the student there, points included.
    assert _add(admin_client, g2["id"], s) == 1
    assert db_session.query(GroupMembership).filter_by(user_id=s.id).one().group_id == g2["id"]
    assert db_session.query(GroupPoints).filter_by(user_id=s.id).one().group_id == g2["id"]
    standings = admin_client.get(f"/api/v1/admin/groups/{g2['id']}/standings").json()["members"]
    assert [(m["student_id"], m["points"]) for m in standings] == [(s.id, 150)]

    # The explicit move does the same and returns the source group's standings.
    r = admin_client.post(f"/api/v1/admin/groups/{g2['id']}/members/{s.id}/move", json={"to_group_id": g1["id"]})
    assert r.status_code == 200, r.text
    assert r.json()["members"] == []
    assert db_session.query(GroupPoints).filter_by(user_id=s.id).one().group_id == g1["id"]
    assert db_session.query(AuditLog).filter_by(action="group.move_member").count() == 1


def test_a_new_student_can_only_join_one_group(admin_client, db_session):
    course = _course(db_session, "C")
    g1, g2 = _group(admin_client, "G1", course.id), _group(admin_client, "G2", course.id)
    payload = {"full_name": "طالب جديد", "password": "Whatever123!", "grade_level": "G11", "group_ids": [g1["id"], g2["id"]]}
    r = admin_client.post("/api/v1/admin/students", json=payload)
    assert r.status_code == 422 and r.json()["error"]["code"] == "ONE_GROUP_ONLY"


def test_promote_moves_the_group_to_the_advanced_course_of_its_track(admin_client, db_session):
    basics = _course(db_session, "EST Basics")
    est_adv = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    sat_adv = _course(db_session, "SAT Advanced", track=CourseTrack.sat, stage=CourseStage.advanced)
    g = _group(admin_client, "EST A", basics.id)
    s = _make_student(db_session, "DS-100401")
    _add(admin_client, g["id"], s)
    _points(admin_client, g["id"], s, 900)

    assert admin_client.post(f"/api/v1/admin/groups/{g['id']}/promote", json={"target_course_id": sat_adv.id}).status_code == 422
    r = admin_client.post(f"/api/v1/admin/groups/{g['id']}/promote", json={})
    assert r.status_code == 200, r.text
    assert (r.json()["course_id"], r.json()["stage"]) == (est_adv.id, "advanced")
    grants = {e.course_id for e in db_session.query(GroupCourseEnrollment).filter_by(group_id=g["id"])}
    assert grants == {basics.id, est_adv.id}  # basics stays visible
    assert db_session.query(GroupPoints).filter_by(user_id=s.id).one().points == 900
    again = admin_client.post(f"/api/v1/admin/groups/{g['id']}/promote", json={})
    assert again.status_code == 409 and again.json()["error"]["code"] == "GROUP_ALREADY_ADVANCED"


def test_promote_needs_a_course_and_a_clear_target(admin_client, db_session):
    no_course = _group(admin_client, "Empty")
    assert admin_client.post(f"/api/v1/admin/groups/{no_course['id']}/promote", json={}).json()["error"]["code"] == "GROUP_HAS_NO_COURSE"
    basics = _course(db_session, "SAT Basics", track=CourseTrack.sat)
    g = _group(admin_client, "SAT A", basics.id)
    assert admin_client.post(f"/api/v1/admin/groups/{g['id']}/promote", json={}).json()["error"]["code"] == "NO_ADVANCED_COURSE"
    _course(db_session, "SAT Advanced 1", track=CourseTrack.sat, stage=CourseStage.advanced)
    _course(db_session, "SAT Advanced 2", track=CourseTrack.sat, stage=CourseStage.advanced)
    r = admin_client.post(f"/api/v1/admin/groups/{g['id']}/promote", json={})
    assert r.status_code == 409 and r.json()["error"]["code"] == "PROMOTE_TARGET_REQUIRED"
    assert len(r.json()["error"]["details"]["candidates"]) == 2


def test_student_home_shows_own_group_points_stickers_and_board(admin_client, db_session):
    course = _course(db_session, "EST Basics")
    mine, other = _group(admin_client, "EST بيزكس · السبت", course.id), _group(admin_client, "Other", course.id)
    me = _make_student(db_session, "DS-100501")
    mates = [_make_student(db_session, f"DS-10051{i}") for i in range(3)]
    stranger = _make_student(db_session, "DS-100599")
    _add(admin_client, mine["id"], me, *mates)
    _add(admin_client, other["id"], stranger)
    for student, pts in zip(mates, (1610, 1475, 1330)):
        _points(admin_client, mine["id"], student, pts)
    _points(admin_client, mine["id"], me, 1240)
    _points(admin_client, other["id"], stranger, 5000)

    card = _login("DS-100501").get("/api/v1/me/dashboard").json()["points"]
    assert (card["group_name"], card["points"], card["rank"], card["of"]) == ("EST بيزكس · السبت", 1240, 4, 4)
    assert [s["unlocked"] for s in card["stickers"]] == [True, True, True, False, False]
    assert card["next_sticker"] == {"name": "خد قلبي", "points_needed": 260, "progress_percent": 48}
    assert [row["is_me"] for row in card["board"]] == [False, False, False, True]
    assert "DS-100599" not in str(card) and all(row["points"] != 5000 for row in card["board"])


def test_sticker_thresholds_are_set_in_settings(admin_client, db_session):
    bad = admin_client.put("/api/v1/admin/settings", json={"sticker_thresholds": [250, 200, 1000, 1500, 2000]})
    assert bad.status_code == 422
    ok = admin_client.put("/api/v1/admin/settings", json={"sticker_thresholds": [100, 200, 300, 400, 500]})
    assert ok.status_code == 200 and ok.json()["sticker_thresholds"] == [100, 200, 300, 400, 500]
    assert _assistant_client(db_session).put("/api/v1/admin/settings", json={"sticker_thresholds": [1, 2, 3, 4, 5]}).status_code == 403

    g = _group(admin_client, "Group S", _course(db_session, "C").id)
    s = _make_student(db_session, "DS-100601")
    _add(admin_client, g["id"], s)
    _points(admin_client, g["id"], s, 250)
    card = _login("DS-100601").get("/api/v1/me/dashboard").json()["points"]
    assert [x["unlocked"] for x in card["stickers"]] == [True, True, False, False, False]


def test_board_and_standings_queries_do_not_grow(admin_client, db_session, engine):
    course = _course(db_session, "C", lessons=2)

    def measure(path):
        with count_queries(engine) as statements:
            assert admin_client.get(path).status_code == 200
        return len(statements)

    g = _group(admin_client, "G0", course.id)
    _add(admin_client, g["id"], _make_student(db_session, "DS-100700"))
    board_one, standings_one = measure("/api/v1/admin/groups/board"), measure(f"/api/v1/admin/groups/{g['id']}/standings")
    for i in range(1, 6):
        extra = _group(admin_client, f"G{i}", course.id)
        _add(admin_client, extra["id"], _make_student(db_session, f"DS-10071{i}"))
    _add(admin_client, g["id"], *[_make_student(db_session, f"DS-10072{i}") for i in range(5)])
    board_many, standings_many = measure("/api/v1/admin/groups/board"), measure(f"/api/v1/admin/groups/{g['id']}/standings")
    print(f"\n[query-count] groups board: {board_one} -> {board_many}; standings: {standings_one} -> {standings_many}")
    assert board_one == board_many and standings_one == standings_many


def test_migration_0013_round_trip_backfills_course_and_keeps_one_group_per_student(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    academy_id = get_default_academy_id(db_session)
    first, second = _course(db_session, "First"), _course(db_session, "Second")
    s = _make_student(db_session, "DS-100801")
    db_session.close()

    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0012")
    try:
        with engine.begin() as conn:
            cols = {r[0] for r in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'student_groups'"))}
            assert not {"course_id", "schedule_text"} & cols
            assert conn.execute(text("SELECT to_regclass('group_points')")).scalar() is None
            # Old shape: a group with two course grants, and a student in two groups.
            g1 = conn.execute(text("INSERT INTO student_groups (academy_id, name, name_search, description, created_at, updated_at) VALUES (:a, 'Old 1', 'old 1', '', now(), now()) RETURNING id"), {"a": academy_id}).scalar()
            g2 = conn.execute(text("INSERT INTO student_groups (academy_id, name, name_search, description, created_at, updated_at) VALUES (:a, 'Old 2', 'old 2', '', now(), now()) RETURNING id"), {"a": academy_id}).scalar()
            for course in (first.id, second.id):
                conn.execute(text("INSERT INTO group_course_enrollments (group_id, course_id) VALUES (:g, :c)"), {"g": g1, "c": course})
            conn.execute(text("INSERT INTO group_memberships (group_id, user_id, created_at) VALUES (:g, :u, now() - interval '1 day')"), {"g": g1, "u": s.id})
            conn.execute(text("INSERT INTO group_memberships (group_id, user_id, created_at) VALUES (:g, :u, now())"), {"g": g2, "u": s.id})
    finally:
        alembic_command.upgrade(cfg, "head")

    with engine.connect() as conn:
        assert conn.execute(text("SELECT course_id FROM student_groups WHERE id = :g"), {"g": g1}).scalar() == second.id
        assert conn.execute(text("SELECT group_id FROM group_memberships WHERE user_id = :u"), {"u": s.id}).scalars().all() == [g2]
        assert conn.execute(text("SELECT sticker_thresholds FROM academy_settings")).scalar() == [250, 500, 1000, 1500, 2000]


def test_patch_keeps_fields_the_client_left_out(admin_client, db_session):
    course = _course(db_session, "Kept")
    g = _group(admin_client, "Patch me", course.id, "السبت · 5:00 م")
    assert admin_client.patch(f"/api/v1/admin/groups/{g['id']}", json={"name": "Patch me", "description": "وصف"}).status_code == 200
    renamed = admin_client.patch(f"/api/v1/admin/groups/{g['id']}", json={"name": "Patched", "schedule_text": "الأحد · 7:00 م", "course_id": None})
    assert renamed.status_code == 200, renamed.text
    body = renamed.json()
    assert (body["name"], body["description"], body["schedule_text"], body["course_id"]) == ("Patched", "وصف", "الأحد · 7:00 م", course.id)


def test_points_card_names_the_current_course_and_counts_solved_mocks(admin_client, db_session):
    basics = _course(db_session, "EST Basics")
    advanced = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    g = _group(admin_client, "EST أدفانسد", advanced.id)
    me = _make_student(db_session, "DS-100901")
    _add(admin_client, g["id"], me)
    academy_id = get_default_academy_id(db_session)
    now = utcnow()
    mocks = [Exam(academy_id=academy_id, course_id=advanced.id, title=f"Mock {i}", is_published=True) for i in range(3)]
    hidden = Exam(academy_id=academy_id, course_id=advanced.id, title="Draft", is_published=False)
    other = Exam(academy_id=academy_id, course_id=basics.id, title="Basics quiz", is_published=True)
    db_session.add_all([*mocks, hidden, other])
    db_session.flush()
    db_session.add_all([
        ExamAttempt(exam_id=mocks[0].id, user_id=me.id, status=AttemptStatus.submitted, expires_at=now, percentage=70),
        ExamAttempt(exam_id=mocks[0].id, user_id=me.id, status=AttemptStatus.expired, expires_at=now, percentage=50),
        ExamAttempt(exam_id=mocks[1].id, user_id=me.id, status=AttemptStatus.in_progress, expires_at=now),
        ExamAttempt(exam_id=other.id, user_id=me.id, status=AttemptStatus.submitted, expires_at=now, percentage=90),
    ])
    db_session.commit()

    card = _login("DS-100901").get("/api/v1/me/dashboard").json()["points"]
    assert (card["stage"], card["course_id"], card["course_title"]) == ("advanced", advanced.id, "EST Advanced")
    # Mock 0 solved twice counts once; the in-progress mock, the draft and the Basics quiz don't.
    assert (card["exams_done"], card["exams_total"]) == (1, 3)
