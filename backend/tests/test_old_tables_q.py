"""The owner's answers to QUESTIONS 7, 8, 9 and 11 (migration 0027, 2026-12-23): the old direct
enrolments, the old lesson progress and `lessons.is_preview` are gone, and no parent account has a
usable password (parents sign in with the child's code + the guardian phone)."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import SimpleNamespace

from sqlalchemy import text

from app.core.security import UNUSABLE_PASSWORD, hash_password, verify_password
from app.db.scope import get_default_academy_id
from app.models.identity import User, UserRole
from app.models.parents import ParentProfile
from tests.test_groups import _make_student
from tests.test_parent_login_r4 import _parent, _student


def _migration_0027():
    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0027_drop_old_tables_parent_passwords.py"
    spec = importlib.util.spec_from_file_location("m0027", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_old_tables_and_the_preview_column_are_gone(db_session):
    tables = set(db_session.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).scalars())
    assert not {"enrollments", "lesson_progress"} & tables
    assert "lesson_watch" in tables
    columns = set(db_session.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'lessons'")).scalars())
    assert "is_preview" not in columns and "title" in columns


def test_a_new_parent_account_has_no_password(admin_client, db_session):
    child = _student(admin_client, "سارة أحمد")
    _parent(child["student_code"], "01001234567")
    parent = db_session.query(User).filter_by(role=UserRole.parent).one()
    assert parent.password_hash == UNUSABLE_PASSWORD
    for attempt in ("", UNUSABLE_PASSWORD, "01001234567"):
        assert verify_password(attempt, parent.password_hash) == (False, False)


def test_the_migration_clears_old_parent_passwords_and_keeps_the_accounts(admin_client, db_session):
    old = User(
        academy_id=get_default_academy_id(db_session), role=UserRole.parent, full_name="ولي أمر قديم",
        password_hash=hash_password("OldParent123!"), must_change_password=True,
    )
    db_session.add(old)
    db_session.flush()
    db_session.add(ParentProfile(user_id=old.id, phone="201007770000"))
    student = _make_student(db_session, "DS-Q20001")
    student_hash = student.password_hash
    db_session.commit()

    module = _migration_0027()
    module.op = SimpleNamespace(execute=lambda sql: db_session.execute(text(sql)))
    module.upgrade()
    module.upgrade()  # idempotent
    db_session.commit()
    db_session.expire_all()

    assert module.UNUSABLE_PASSWORD == UNUSABLE_PASSWORD  # the migration's copy of the marker
    assert (old.password_hash, old.must_change_password, old.is_active) == (UNUSABLE_PASSWORD, False, True)
    assert db_session.get(ParentProfile, old.id) is not None  # the account and its profile stay
    assert verify_password("OldParent123!", old.password_hash) == (False, False)
    assert db_session.get(User, student.id).password_hash == student_hash  # only parents change
