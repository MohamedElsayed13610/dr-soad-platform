"""P0.5 cleanup, slice B (docs/dr-soad/DECISIONS.md "P0.5 — Cleanup inventory"): the academy/external
student type is gone (every student is subscription-gated), and the free-text course subject/level
became the track (est|sat) / stage (basics|advanced) enums of SPEC §3. Migrations 0011 and 0012.
"""

from datetime import timedelta

from alembic import command as alembic_command
from alembic.script import ScriptDirectory
from sqlalchemy import text

from app.core.search import normalize_search_text
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.courses import Course, CourseAccent, CourseStage, CourseTrack
from app.models.groups import Enrollment
from app.models.identity import StudentProfile, SubscriptionStatus, User
from tests.test_courses import _login_student, _make_course, _make_student


def _columns(conn, table: str) -> set[str]:
    return set(conn.execute(text(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = :t"
    ), {"t": table}).scalars())


def _types(conn) -> set[str]:
    return set(conn.execute(text("SELECT typname FROM pg_type")).scalars())


def _set_expiry(db_session, user: User, *, status: SubscriptionStatus, days: int | None) -> None:
    profile = db_session.get(StudentProfile, user.id)
    profile.subscription_status = status
    profile.subscription_expires_at = (utcnow() + timedelta(days=days)) if days is not None else None
    db_session.commit()


# ------------------------------------------------------------------------------ schema ----

def test_head_has_track_stage_and_no_student_type(db_session, engine):
    with engine.connect() as conn:
        assert "student_type" not in _columns(conn, "student_profiles")
        assert "student_type" not in _types(conn)
        course_columns = _columns(conn, "courses")
        assert {"track", "stage"} <= course_columns
        assert not {"subject", "level"} & course_columns
        assert {"course_track", "course_stage"} <= _types(conn)


def test_downgrade_to_0010_and_back_maps_old_courses(db_session, engine):
    from tests.conftest import _alembic_config

    academy_id = get_default_academy_id(db_session)
    student = _make_student(db_session, code="DS-951001")
    db_session.close()

    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0010")
    try:
        with engine.begin() as conn:
            assert "student_type" in _columns(conn, "student_profiles")
            assert {"subject", "level"} <= _columns(conn, "courses")
            assert not {"track", "stage"} & _columns(conn, "courses")
            assert conn.execute(text("SELECT student_type::text FROM student_profiles WHERE user_id = :u"), {"u": student.id}).scalar() == "academy"
            # Old free-text rows, as the Talent course form wrote them.
            for title, subject, level in [
                ("SAT Math — Advanced", "Math", "Advanced"),
                ("EST I Math", "Math", "Basics"),
                ("Mock practice", "SAT", "أدفانسد"),
            ]:
                conn.execute(text(
                    "INSERT INTO courses (academy_id, title, title_search, subtitle, description, subject, level, accent, is_published, created_at, updated_at) "
                    "VALUES (:a, :t, :t, '', '', :s, :l, 'blue', false, now(), now())"
                ), {"a": academy_id, "t": title, "s": subject, "l": level})
    finally:
        alembic_command.upgrade(cfg, "head")

    with engine.connect() as conn:
        rows = dict(
            (title, (track, stage))
            for title, track, stage in conn.execute(text("SELECT title, track::text, stage::text FROM courses")).all()
        )
        assert "student_type" not in _columns(conn, "student_profiles")
    assert rows["SAT Math — Advanced"] == ("sat", "advanced")
    assert rows["EST I Math"] == ("est", "basics")
    assert rows["Mock practice"] == ("sat", "advanced")


def test_full_downgrade_to_base_and_back_to_head(db_session, engine):
    """Every migration's downgrade still runs on an empty database, including 0001's drop_all after
    the cleanup migrations put their old columns back (app/db/legacy_schema.py)."""
    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "base")
    alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        head = ScriptDirectory.from_config(cfg).get_current_head()
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == head
        assert conn.execute(text("SELECT display_name FROM academy_settings")).scalar() == "Dr. Soad Hassan"


# ------------------------------------------------------------------------ subscriptions ----

def test_subscription_rule_applies_to_every_student(client, db_session):
    course = _make_course(db_session)
    active = _make_student(db_session, code="DS-951010")
    lapsed = _make_student(db_session, code="DS-951011")
    expired = _make_student(db_session, code="DS-951012", subscription=SubscriptionStatus.expired)
    suspended = _make_student(db_session, code="DS-951013", subscription=SubscriptionStatus.suspended)
    for user in (active, lapsed, expired, suspended):
        db_session.add(Enrollment(user_id=user.id, course_id=course.id))
    db_session.commit()
    _set_expiry(db_session, active, status=SubscriptionStatus.active, days=30)
    _set_expiry(db_session, lapsed, status=SubscriptionStatus.active, days=-1)  # stored active, end date passed

    assert [c["id"] for c in _login_student(client, "DS-951010").get("/api/v1/me/courses").json()] == [course.id]
    for code in ("DS-951011", "DS-951012", "DS-951013"):
        client.cookies.clear()
        assert _login_student(client, code).get("/api/v1/me/courses").json() == [], code


def test_admin_student_rows_have_no_type_and_effective_status_uses_end_date(admin_client, db_session):
    lapsed = _make_student(db_session, code="DS-951020")
    _set_expiry(db_session, lapsed, status=SubscriptionStatus.active, days=-2)
    row = admin_client.get("/api/v1/admin/students?q=951020").json()["items"][0]
    assert "student_type" not in row
    assert row["effective_subscription"] == "expired"


def test_create_student_without_type(admin_client, db_session):
    response = admin_client.post("/api/v1/admin/students", json={
        "full_name": "طالبة جديدة", "grade_level": "G11", "subscription_status": "active",
        "subscription_expires_at": (utcnow() + timedelta(days=90)).isoformat(),
    })
    assert response.status_code == 201, response.text
    assert "student_type" not in response.json()


def test_dev_seed_students_have_subscription_end_dates(db_session, engine, monkeypatch):
    """Owner: with the subscription rule on every student, the dev seed must give its students a
    real end date so local logins keep working (DS-000003 is the deliberate expired example)."""
    from sqlalchemy import select
    from sqlalchemy.orm import sessionmaker

    from app.cli import seed_dev

    monkeypatch.setattr(seed_dev, "SessionLocal", sessionmaker(bind=engine, expire_on_commit=False))
    assert seed_dev.main() == 0
    rows = db_session.execute(
        select(User.student_code, StudentProfile.subscription_status, StudentProfile.subscription_expires_at)
        .join(StudentProfile, StudentProfile.user_id == User.id)
    ).all()
    by_code = {code: (status, expires) for code, status, expires in rows}
    now = utcnow()
    for code in ("DS-000001", "DS-000002"):
        status, expires = by_code[code]
        assert status == SubscriptionStatus.active and expires is not None and expires > now, code
    status, expires = by_code["DS-000003"]
    assert status == SubscriptionStatus.expired and expires is not None and expires < now


# ------------------------------------------------------------------------------ courses ----

def test_course_track_and_stage(admin_client, db_session):
    created = admin_client.post("/api/v1/admin/courses", json={"title": "SAT Math Advanced", "track": "sat", "stage": "advanced"})
    assert created.status_code == 201, created.text
    assert (created.json()["track"], created.json()["stage"]) == ("sat", "advanced")

    default = admin_client.post("/api/v1/admin/courses", json={"title": "EST Basics"})
    assert (default.json()["track"], default.json()["stage"]) == ("est", "basics")

    bad = admin_client.post("/api/v1/admin/courses", json={"title": "X course", "track": "act"})
    assert bad.status_code == 422

    patched = admin_client.patch(f"/api/v1/admin/courses/{default.json()['id']}", json={"stage": "advanced"})
    assert patched.status_code == 200, patched.text
    assert patched.json()["stage"] == "advanced"

    sat_only = admin_client.get("/api/v1/admin/courses?track=sat").json()
    assert [c["title"] for c in sat_only] == ["SAT Math Advanced"]
    advanced = admin_client.get("/api/v1/admin/courses?stage=advanced").json()
    assert {c["title"] for c in advanced} == {"SAT Math Advanced", "EST Basics"}


def test_student_course_card_shows_track_and_stage(client, db_session):
    academy_id = get_default_academy_id(db_session)
    course = Course(
        academy_id=academy_id, title="SAT Math", title_search=normalize_search_text("SAT Math"),
        track=CourseTrack.sat, stage=CourseStage.advanced, accent=CourseAccent.blue, is_published=True,
    )
    db_session.add(course)
    db_session.commit()
    student = _make_student(db_session, code="DS-951030")
    db_session.add(Enrollment(user_id=student.id, course_id=course.id))
    db_session.commit()

    cards = _login_student(client, "DS-951030").get("/api/v1/me/courses").json()
    assert (cards[0]["track"], cards[0]["stage"]) == ("sat", "advanced")
    assert "subject" not in cards[0] and "level" not in cards[0]
