"""Foundation 1.3 (the owner's PROMPT, 2026-12-25): the 14 logic rules, each fixed once in shared
code. One test (or more) per rule that the backend decides; rules 5 and 12 are decided in the
frontend and tested in frontend/unit (analytics, report, student-file, group-file)."""

from datetime import timedelta

from app.core.search import normalize_search_text
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.jobs.auto_submit import _run as run_auto_submit
from app.models.courses import Course, CourseStage, CourseTrack, Lesson, LessonWatch, Section, WatchCompletion
from app.models.exams import AttemptStatus, Exam, ExamAttempt, ExamKind, ExamQuestion
from app.models.groups import GroupCourseEnrollment, GroupMembership, StudentGroup
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.models.mistakes import StudentMistake
from app.services.student_exams import VIOLATIONS_LOCK_REASON
from tests.helpers import complete_lesson
from tests.test_appearance import _authed
from tests.test_attempt_report_p3 import _basic_exam, _student, _take
from tests.test_mocks_p4 import API, KEY, _create, _fill, _key, _setup, _tag
from tests.test_student_exams import _enroll, _make_student

ME = "/api/v1/me"
ADMIN = "/api/v1/admin"


def _course(db, title, n_lessons=0, *, stage=CourseStage.basics, track=CourseTrack.est, video=True):
    course = Course(
        academy_id=get_default_academy_id(db), title=title, title_search=normalize_search_text(title),
        track=track, stage=stage, is_published=True,
    )
    db.add(course)
    db.flush()
    section = Section(course_id=course.id, title="Unit 1", position=1)
    db.add(section)
    db.flush()
    lessons = [
        Lesson(section_id=section.id, title=f"Lesson {i + 1}", position=i, recording_url=f"https://videos.example/{title}-{i}.mp4" if video else None)
        for i in range(n_lessons)
    ]
    db.add_all(lessons)
    db.commit()
    return course, lessons


def _group(db, name, course, *, review: Course | None = None):
    """A group on `course`'s stage, with its grant (and `review`'s as review, like an Advanced group)."""
    group = StudentGroup(academy_id=get_default_academy_id(db), name=name, name_search=normalize_search_text(name), course_id=course.id)
    db.add(group)
    db.flush()
    db.add(GroupCourseEnrollment(group_id=group.id, course_id=course.id))
    if review is not None:
        db.add(GroupCourseEnrollment(group_id=group.id, course_id=review.id, is_review=True))
    db.commit()
    return group


def _member(db, group, code):
    student = _make_student(db, code)
    db.add(GroupMembership(group_id=group.id, user_id=student.id))
    db.commit()
    return student


def _handed_in(db, exam, student, pct, *, status=AttemptStatus.submitted):
    now = utcnow()
    attempt = ExamAttempt(exam_id=exam.id, user_id=student.id, status=status, expires_at=now, submitted_at=now, percentage=pct)
    db.add(attempt)
    db.commit()
    return attempt


def _exam(db, course, title, *, kind=ExamKind.basic, group=None, **over):
    exam = Exam(
        academy_id=get_default_academy_id(db), course_id=course.id, group_id=group.id if group else None, title=title,
        kind=kind, is_published=True, **over,
    )
    db.add(exam)
    db.commit()
    return exam


def _board_card(admin_client, group_id):
    board = admin_client.get(f"{ADMIN}/groups/board").json()
    return next(c for lane in board.values() if isinstance(lane, list) for c in lane if c["id"] == group_id)


# ------------------------------------------------------------------------------------- rule 1 ----

def test_rule_01_the_stage_field_decides_never_the_name(admin_client, db_session):
    """A group named «بيزكس» whose stage is Advanced is Advanced everywhere, with the stage as its
    own label; nothing is renamed and nobody is moved."""
    advanced, _ = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    group = _group(db_session, "بيزكس 2", advanced)
    student = _member(db_session, group, "DS-120101")

    card = _board_card(admin_client, group.id)
    assert (card["name"], card["track"], card["stage"]) == ("بيزكس 2", "est", "advanced")
    board = admin_client.get(f"{ADMIN}/groups/board").json()
    assert group.id in [c["id"] for c in board["advanced"]] and group.id not in [c["id"] for c in board["basics"]]

    rows = admin_client.get(f"{ADMIN}/students", params={"search": "DS-120101"}).json()["items"]
    row = next(r for r in rows if r["id"] == student.id)
    assert (row["group_name"], row["group_track"], row["group_stage"]) == ("بيزكس 2", "est", "advanced")
    db_session.refresh(group)
    assert group.name == "بيزكس 2"  # never renamed


# ------------------------------------------------------------------------------------- rule 2 ----

def test_rule_02_mock_counts_include_only_mocks_this_group_can_take(admin_client, db_session):
    advanced, _ = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    g2, g3 = _group(db_session, "G2", advanced), _group(db_session, "G3", advanced)
    student = _member(db_session, g2, "DS-120201")
    _member(db_session, g3, "DS-120202")
    for i in range(3):
        _exam(db_session, advanced, f"Mock {i}", kind=ExamKind.mock)
    _exam(db_session, advanced, "G3 only", kind=ExamKind.mock, group=g3)
    _exam(db_session, advanced, "Practice copy", kind=ExamKind.practice, owner_user_id=student.id)

    points = _authed("DS-120201", "Whatever123!").get(f"{ME}/dashboard").json()["points"]
    assert points["exams_total"] == 3  # not 4: the other group's mock isn't hers
    assert _board_card(admin_client, g2.id)["progress_total"] == 3
    assert _board_card(admin_client, g3.id)["progress_total"] == 4


# ------------------------------------------------------------------------------------- rule 3 ----

def test_rule_03_every_wrong_or_skipped_mock_question_goes_to_mistakes(admin_client, db_session, fake_s3):
    """A mock's questions aren't in the bank; they still go to «أخطائي», the student file counts the
    same number, and a practice quiz built from them can resolve them."""
    from app.cli.backfill_mistakes import backfill

    adv, (eq, ineq, _) = _setup(db_session)
    exam_id = _create(admin_client, adv).json()["id"]
    _fill(admin_client, exam_id, 50)
    _key(admin_client, exam_id)
    _tag(admin_client, exam_id, (1, 30, eq.id), (31, 50, ineq.id))
    assert admin_client.post(f"{API}/{exam_id}/publish").status_code == 200
    student_user = _make_student(db_session, "DS-120301")
    _enroll(db_session, student_user, adv)
    student = _authed("DS-120301", "Whatever123!")

    # 20 right, 20 wrong, 10 skipped.
    wrong = {"A": "B", "B": "C", "C": "D", "D": "A"}
    picks = {p: (KEY[p - 1] if p <= 20 else wrong[KEY[p - 1]]) for p in range(1, 41)}
    _take(student, exam_id, picks)

    m = student.get(f"{ME}/mistakes").json()
    assert m["open_count"] == 30
    assert sum(lesson["open"] for lesson in m["lessons"]) == 30
    assert all("correct_label" not in i for i in m["items"])  # rule 4
    overview = admin_client.get(f"{ADMIN}/students/{student_user.id}/overview").json()
    assert overview["file"]["mistakes_total"] == 30

    # The backfill finds nothing to add for an attempt graded since; on an older attempt's missing
    # rows it reports first, then adds them once.
    assert sum(backfill(db_session, apply=True).values()) == 0
    db_session.query(StudentMistake).filter(StudentMistake.user_id == student_user.id).delete()
    db_session.commit()
    assert sum(backfill(db_session, apply=False).values()) == 30
    assert db_session.query(StudentMistake).filter(StudentMistake.user_id == student_user.id).count() == 0
    assert sum(backfill(db_session, apply=True).values()) == 30
    assert sum(backfill(db_session, apply=True).values()) == 0
    assert student.get(f"{ME}/mistakes").json()["open_count"] == 30

    # A practice quiz copies the exam-only questions and tracks them back.
    quiz = student.post(f"{ME}/mistakes/practice", json={"lesson_ids": [ineq.id], "count": 5})
    assert quiz.status_code == 201, quiz.text
    payload = quiz.json()
    assert payload["exam_kind"] == "practice" and len(payload["questions"]) == 5
    answers = []
    for q in payload["questions"]:
        source = db_session.get(ExamQuestion, db_session.get(ExamQuestion, q["id"]).source_question_id)
        right = KEY[source.position - 1]
        answers.append({"question_id": q["id"], "choice_id": next(c["id"] for c in q["choices"] if c["label"] == right)})
    r = student.post(f"{ME}/attempts/{payload['attempt_id']}/submit", json={"client_seq": 1, "answers": answers})
    assert r.status_code == 200, r.text
    db_session.expire_all()
    streaks = [m.correct_streak for m in db_session.query(StudentMistake).filter(StudentMistake.user_id == student_user.id)]
    assert sorted(streaks).count(1) == 5 and len(streaks) == 30


# ------------------------------------------------------------------------------------- rule 6 ----

def test_rule_06_basics_done_only_when_every_basics_lesson_is_watched(db_session):
    basics, lessons = _course(db_session, "EST Basics", 3)
    advanced, _ = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    group = _group(db_session, "Adv", advanced, review=basics)
    student = _member(db_session, group, "DS-120601")
    client = _authed("DS-120601", "Whatever123!")

    complete_lesson(db_session, student.id, lessons[0].id)
    complete_lesson(db_session, student.id, lessons[1].id)
    db_session.commit()
    points = client.get(f"{ME}/dashboard").json()["points"]
    assert (points["stage"], points["basics_done"], points["basics_total"]) == ("advanced", 2, 3)

    complete_lesson(db_session, student.id, lessons[2].id)
    db_session.commit()
    points = client.get(f"{ME}/dashboard").json()["points"]
    assert (points["basics_done"], points["basics_total"]) == (3, 3)


# ------------------------------------------------------------------------------------- rule 7 ----

def test_rule_07_a_lesson_without_video_is_never_watched_complete_or_paid(db_session):
    course, (with_video, without) = _course(db_session, "EST Basics", 2)
    without.recording_url = None
    db_session.commit()
    student = _make_student(db_session, "DS-120701")
    _enroll(db_session, student, course)
    # An old finished row on the lesson that has no video (the demo data has one).
    for lesson in (with_video, without):
        db_session.add(LessonWatch(
            user_id=student.id, lesson_id=lesson.id, max_position_s=600.0, watched_s=600.0, last_position_s=600.0,
            duration_s=600.0, first_completed_at=utcnow(), completion=WatchCompletion.watched,
        ))
    db_session.commit()
    client = _authed("DS-120701", "Whatever123!")

    page = client.get(f"{ME}/lessons").json()
    cards = {c["id"]: c for c in page["lessons"]}
    assert (cards[with_video.id]["state"], cards[with_video.id]["has_video"]) == ("done", True)
    assert (cards[without.id]["state"], cards[without.id]["percent"], cards[without.id]["has_video"]) == ("new", 0, False)
    assert (page["seen"], page["total"]) == (1, 2)
    dash = client.get(f"{ME}/dashboard").json()
    assert dash["courses"][0]["completed_count"] == 1
    assert dash["next_lesson"] is None  # the only unwatched lesson has no video to watch


# ------------------------------------------------------------------------------------- rule 8 ----

def test_rule_08_a_locked_attempt_says_why_has_no_continue_and_ends_with_its_time(admin_client, db_session):
    course, exam = _basic_exam(admin_client, db_session)
    student = _student(db_session, course, "DS-120801")
    attempt_id = student.post(f"{ME}/exams/{exam['id']}/start").json()["attempt_id"]
    attempt = db_session.get(ExamAttempt, attempt_id)
    attempt.status, attempt.lock_reason = AttemptStatus.locked, VIOLATIONS_LOCK_REASON
    db_session.commit()

    card = next(c for c in student.get(f"{ME}/exams").json() if c["id"] == exam["id"])
    assert (card["status"], card["open_attempt_status"]) == ("locked", "locked")
    assert "خرجت من صفحة الامتحان" in card["lock_reason"]
    needs = admin_client.get(f"{ADMIN}/dashboard").json()["needs"]
    locked = next(n for n in needs if n["code"] == "attempts_locked")
    assert locked["count"] == 1 and locked["href"] == f"/admin/exams/{exam['id']}?tab=attempts&status=locked"

    # Before its time ends the job leaves it for the admin to unlock; after, it hands it in.
    assert "expired=0" in run_auto_submit(db_session)
    attempt = db_session.get(ExamAttempt, attempt_id)
    attempt.expires_at = utcnow() - timedelta(minutes=5)
    db_session.commit()
    assert "expired=1" in run_auto_submit(db_session)
    db_session.expire_all()
    attempt = db_session.get(ExamAttempt, attempt_id)
    assert attempt.status == AttemptStatus.expired and attempt.submitted_at is not None
    assert attempt.lock_reason == VIOLATIONS_LOCK_REASON and attempt.percentage == 0
    card = next(c for c in student.get(f"{ME}/exams").json() if c["id"] == exam["id"])
    assert card["status"] != "locked" and card["lock_reason"] is None
    assert not [n for n in admin_client.get(f"{ADMIN}/dashboard").json()["needs"] if n["code"] == "attempts_locked"]


# ------------------------------------------------------------------------------------- rule 9 ----

def test_rule_09_solved_counts_students_who_handed_it_in(admin_client, db_session):
    course, _ = _course(db_session, "EST Basics")
    exam = _exam(db_session, course, "Quiz")
    a, b, c = (_make_student(db_session, f"DS-12090{i}") for i in (1, 2, 3))
    _handed_in(db_session, exam, a, 80)
    _handed_in(db_session, exam, a, 90, status=AttemptStatus.expired)  # a second try: still one student
    db_session.add(ExamAttempt(exam_id=exam.id, user_id=b.id, status=AttemptStatus.in_progress, expires_at=utcnow()))
    db_session.add(ExamAttempt(exam_id=exam.id, user_id=c.id, status=AttemptStatus.locked, expires_at=utcnow()))
    db_session.commit()
    rows = admin_client.get(f"{ADMIN}/exams", params={"page_size": 100}).json()["items"]
    assert next(r for r in rows if r["id"] == exam.id)["attempts_count"] == 1


# ------------------------------------------------------------------------------------ rule 10 ----

def test_rule_10_home_attendance_is_her_stage_and_session_cards_add_up(admin_client, db_session):
    basics, _ = _course(db_session, "EST Basics")
    advanced, _ = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    group = _group(db_session, "Adv", advanced, review=basics)
    student = _member(db_session, group, "DS-121001")
    others = [_member(db_session, group, f"DS-12100{i}") for i in (2, 3, 4, 5)]
    now = utcnow()
    academy_id = get_default_academy_id(db_session)
    adv_session = LiveSession(academy_id=academy_id, course_id=advanced.id, title="Adv live", join_url="https://meet.example/a",
                              starts_at=now - timedelta(days=1, hours=1), ends_at=now - timedelta(days=1))
    basics_session = LiveSession(academy_id=academy_id, course_id=basics.id, title="Basics live", join_url="https://meet.example/b",
                                 starts_at=now - timedelta(days=2, hours=1), ends_at=now - timedelta(days=2))
    db_session.add_all([adv_session, basics_session])
    db_session.flush()
    db_session.add_all([
        AttendanceRecord(live_session_id=adv_session.id, user_id=student.id, status=AttendanceStatus.present),
        AttendanceRecord(live_session_id=basics_session.id, user_id=student.id, status=AttendanceStatus.absent),
        AttendanceRecord(live_session_id=adv_session.id, user_id=others[0].id, status=AttendanceStatus.late),
        AttendanceRecord(live_session_id=adv_session.id, user_id=others[1].id, status=AttendanceStatus.absent),
        AttendanceRecord(live_session_id=adv_session.id, user_id=others[2].id, status=AttendanceStatus.excused),
        # others[3]: never marked
    ])
    db_session.commit()

    att = _authed("DS-121001", "Whatever123!").get(f"{ME}/dashboard").json()["attendance"]
    assert (att["stage"], att["total"], att["rate"]) == ("advanced", 1, 100)  # the Basics absence isn't in it

    files = admin_client.get(f"{ADMIN}/students/{student.id}/overview").json()
    by_stage = {s["stage"]: (s["total"], s["rate"]) for s in files["attendance"]["by_stage"]}
    assert by_stage == {"advanced": (1, 100), "basics": (1, 0)}

    sessions = admin_client.get(f"{ADMIN}/live-sessions").json()
    sessions = sessions["items"] if isinstance(sessions, dict) else sessions
    card = next(s for s in sessions if s["id"] == adv_session.id)
    counts = card["attendance"]
    assert counts == {"present": 1, "late": 1, "absent": 1, "excused": 1, "unmarked": 1}
    assert sum(counts.values()) == card["audience_count"] == 5


# ------------------------------------------------------------------------------------ rule 11 ----

def test_rule_11_one_group_average_and_no_comparison_with_one_student(admin_client, db_session):
    advanced, _ = _course(db_session, "EST Advanced", stage=CourseStage.advanced)
    other, _ = _course(db_session, "SAT Advanced", stage=CourseStage.advanced, track=CourseTrack.sat)
    group = _group(db_session, "G", advanced)
    a, b, _c = (_member(db_session, group, f"DS-12110{i}") for i in (1, 2, 3))
    mock = _exam(db_session, advanced, "Mock 1", kind=ExamKind.mock)
    elsewhere = _exam(db_session, other, "Other stage", kind=ExamKind.mock)
    _handed_in(db_session, mock, a, 80)
    _handed_in(db_session, elsewhere, b, 10)  # not the group's stage: not in its average

    # One student tested: the group number is hers, and her file shows no comparison.
    assert _board_card(admin_client, group.id)["average_percent"] == 80
    assert admin_client.get(f"{ADMIN}/students/{a.id}/overview").json()["file"]["group_average"] is None

    _handed_in(db_session, mock, b, 61)
    card = _board_card(admin_client, group.id)["average_percent"]
    page = admin_client.get(f"{ADMIN}/groups/{group.id}/file").json()["group"]["average_percent"]
    file = admin_client.get(f"{ADMIN}/students/{a.id}/overview").json()["file"]
    assert card == page == file["group_average"] == 70  # (80 + 61) / 2 = 70.5 → 70, the same everywhere
    assert file["stage_average"] == 80


# ------------------------------------------------------------------------------------ rule 13 ----

def test_rule_13_open_exams_count_only_exams_someone_can_take(admin_client, db_session):
    basics, _ = _course(db_session, "EST Basics")
    nobody_course, _ = _course(db_session, "SAT Basics", track=CourseTrack.sat)
    group = _group(db_session, "G", basics)
    _member(db_session, group, "DS-121301")
    before = admin_client.get(f"{ADMIN}/dashboard").json()["open_exams_total"]
    _exam(db_session, basics, "Takeable")
    lonely = _exam(db_session, nobody_course, "Nobody's")

    home = admin_client.get(f"{ADMIN}/dashboard").json()
    assert home["open_exams_total"] == before + 1
    assert lonely.id not in [e["id"] for e in home["open_exams"]]
    need = next(n for n in home["needs"] if n["code"] == "exams_nobody")
    assert need["count"] >= 1


# ------------------------------------------------------------------------------------ rule 14 ----

def test_rule_14_a_shown_fraction_never_contradicts_its_percentage(admin_client, db_session):
    basics, lessons = _course(db_session, "EST Basics", 8)
    group = _group(db_session, "G", basics)
    members = [_member(db_session, group, f"DS-12140{i}") for i in (1, 2, 3)]
    for student, n in zip(members, (3, 3, 2), strict=True):  # 8/3 = 2.67 lessons each
        for lesson in lessons[:n]:
            complete_lesson(db_session, student.id, lesson.id)
    db_session.commit()
    card = _board_card(admin_client, group.id)
    assert (card["progress_done"], card["progress_total"]) == (3, 8)
    assert card["progress_percent"] == round(3 / 8 * 100)  # 38, not the 33 of 2.67 / 8
