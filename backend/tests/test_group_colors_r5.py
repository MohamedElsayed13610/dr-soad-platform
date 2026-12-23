"""R5 part 1 (docs/dr-soad/PHASE-R.md R5.2): each group has one of the eight object colour pairs.
New groups take the next colour round-robin; the admin can pick one; the group box, the student
file and the parent's folder card read it."""

from types import SimpleNamespace

import pytest
from sqlalchemy.exc import IntegrityError

from app.models.groups import StudentGroup
from tests.test_groups_p1 import _add, _group
from tests.test_parent_login_r4 import _parent, _student

GROUPS = "/api/v1/admin/groups"


def test_new_groups_take_the_next_colour_and_wrap_after_eight(admin_client):
    keys = [_group(admin_client, f"EST جروب {i}")["color_key"] for i in range(10)]
    assert keys == [0, 1, 2, 3, 4, 5, 6, 7, 0, 1]


def test_the_colour_follows_the_newest_group_not_the_count(admin_client):
    a = _group(admin_client, "EST السبت")
    picked = admin_client.post(GROUPS, json={"name": "EST الأحد", "track": "est", "stage": "basics", "color_key": 5})
    assert picked.status_code == 201, picked.text
    assert (a["color_key"], picked.json()["color_key"]) == (0, 5)
    assert _group(admin_client, "EST الجمعة")["color_key"] == 6


def test_the_admin_changes_a_colour_and_bad_values_are_refused(admin_client):
    g = _group(admin_client, "SAT السبت", track="sat")
    r = admin_client.patch(f"{GROUPS}/{g['id']}", json={"name": "SAT السبت", "color_key": 3})
    assert r.status_code == 200, r.text
    assert r.json()["color_key"] == 3
    # Left out: kept.
    r = admin_client.patch(f"{GROUPS}/{g['id']}", json={"name": "SAT السبت الجديد"})
    assert r.json()["color_key"] == 3
    for bad in (-1, 8, "red"):
        r = admin_client.patch(f"{GROUPS}/{g['id']}", json={"name": "SAT السبت", "color_key": bad})
        assert r.status_code == 422, (bad, r.text)
        assert admin_client.post(GROUPS, json={"name": f"جروب {bad}", "track": "est", "stage": "basics", "color_key": bad}).status_code == 422


def test_the_database_refuses_a_colour_outside_the_eight(admin_client, db_session):
    g = _group(admin_client, "EST الاتنين")
    row = db_session.get(StudentGroup, g["id"])
    row.color_key = 8
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_the_board_the_student_file_and_the_parent_card_carry_the_colour(admin_client, db_session):
    _group(admin_client, "EST أول")
    g = _group(admin_client, "EST تاني")
    assert g["color_key"] == 1
    board = admin_client.get(f"{GROUPS}/board").json()
    assert {c["name"]: c["color_key"] for c in board["basics"]} == {"EST أول": 0, "EST تاني": 1}

    child = _student(admin_client, "يوسف خالد")
    _add(admin_client, g["id"], SimpleNamespace(id=child["id"]))
    file = admin_client.get(f"/api/v1/admin/students/{child['id']}/overview").json()
    assert file["group"]["color_key"] == 1
    detail = admin_client.get(f"/api/v1/admin/students/{child['id']}").json()
    assert detail["groups"] == [{"id": g["id"], "name": "EST تاني", "color_key": 1}]

    parent = _parent(child["student_code"], "01001234567")
    assert parent.get(f"/api/v1/parent/overview?child_id={child['id']}").json()["group_color_key"] == 1


def test_migration_0026_numbers_existing_groups_round_robin(admin_client, db_session, engine):
    from alembic import command
    from sqlalchemy import inspect

    from tests.conftest import _alembic_config

    ids = [_group(admin_client, f"EST قديم {i}")["id"] for i in range(3)]
    db_session.close()
    command.downgrade(_alembic_config(), "0025")
    try:
        assert "color_key" not in {c["name"] for c in inspect(engine).get_columns("student_groups")}
    finally:
        command.upgrade(_alembic_config(), "head")
    assert "color_key" in {c["name"] for c in inspect(engine).get_columns("student_groups")}
    with engine.connect() as conn:
        from sqlalchemy import text

        rows = dict(conn.execute(text("SELECT id, color_key FROM student_groups WHERE id = ANY(:ids)"), {"ids": ids}).all())
    assert [rows[i] for i in ids] == [0, 1, 2]


def test_a_new_group_made_while_moving_students_keeps_the_picked_colour(admin_client):
    child = _student(admin_client, "مريم عادل")
    r = admin_client.post(f"{GROUPS}/move-students", json={
        "student_ids": [child["id"]],
        "target": {"new_group": {"name": "EST أدفانسد الخميس", "track": "est", "stage": "advanced", "color_key": 6}},
    })
    assert r.status_code == 200, r.text
    assert r.json()["group"]["color_key"] == 6
