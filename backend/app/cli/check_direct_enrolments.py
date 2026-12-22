"""SPEC §16 D2 / brief R1.5: list students who have a direct course enrolment but no group.

Access no longer reads `enrollments`, so these students lose their lessons until they join a group.
Read-only; run it before the owner decides about the `enrollments` table (QUESTIONS.md):

    python -m app.cli.check_direct_enrolments
"""

from __future__ import annotations

import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.groups import Enrollment, GroupMembership
from app.models.identity import User


def students_without_group(db: Session) -> list[tuple[int, str, str]]:
    """(id, code, name) of students with a direct enrolment and no group, by code."""
    grouped = select(GroupMembership.user_id)
    return [
        (uid, code or "", name)
        for uid, code, name in db.execute(
            select(User.id, User.student_code, User.full_name).where(
                User.id.in_(select(Enrollment.user_id)), User.id.not_in(grouped),
            ).order_by(User.student_code)
        ).all()
    ]


def main() -> int:
    with SessionLocal() as db:
        rows = students_without_group(db)
    print(f"{len(rows)} student(s) with a direct enrolment and no group")
    for uid, code, name in rows:
        print(f"  {code}  {name}  (id {uid})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
