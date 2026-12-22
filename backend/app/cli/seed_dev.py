"""Dev-only seed data: admin, sample students of each type, a course with content, a group.

NEVER run in production (spec §16: "Dev seed script (never in production)"). Run with:
    python -m app.cli.seed_dev
"""

from __future__ import annotations

import sys
from datetime import timedelta

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.db.session import SessionLocal
from app.models.courses import Course, CourseAccent, CourseStage, CourseTrack, Lesson, Section
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import AdminProfile, GradeLevel, StudentProfile, SubscriptionStatus, User, UserRole


def main() -> int:
    if settings.is_production:
        print("Refusing to seed dev data in production.")
        return 1

    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == "admin@drsoad.dev")):
            print("Dev seed already applied.")
            return 0

        academy_id = get_default_academy_id(db)

        admin = User(
            academy_id=academy_id, role=UserRole.admin, full_name="Dr. Soad Hassan",
            email="admin@drsoad.dev", password_hash=hash_password("Admin123!Dev"),
        )
        db.add(admin)
        db.flush()
        db.add(AdminProfile(user_id=admin.id, is_primary=True))

        def make_student(code: str, name: str, grade: GradeLevel,
                          subscription_status: SubscriptionStatus, expires_in_days: int | None) -> User:
            student = User(
                academy_id=academy_id, role=UserRole.student, full_name=name,
                student_code=code, email=f"{code.lower()}@drsoad.dev",
                password_hash=hash_password("Student123!"), must_change_password=True,
            )
            db.add(student)
            db.flush()
            db.add(StudentProfile(
                user_id=student.id, grade_level=grade,
                subscription_status=subscription_status,
                subscription_expires_at=(utcnow() + timedelta(days=expires_in_days)) if expires_in_days else None,
            ))
            return student

        # Every student is subscription-gated now (P0.5), so the dev students carry a real end date.
        # DS-000003 is the deliberate "expired" example for testing that state.
        s1 = make_student("DS-000001", "محمد أحمد", GradeLevel.g12, SubscriptionStatus.active, 365)
        make_student("DS-000002", "سارة محمود", GradeLevel.g11, SubscriptionStatus.active, 30)
        make_student("DS-000003", "أحمد علي", GradeLevel.g10, SubscriptionStatus.expired, -5)

        course = Course(
            academy_id=academy_id, title="SAT Math — Basics", title_search="sat math basics",
            subtitle="Algebra • Problem Solving", track=CourseTrack.sat, stage=CourseStage.basics,
            accent=CourseAccent.blue, is_published=True,
        )
        db.add(course)
        db.flush()
        section = Section(course_id=course.id, title="Algebra", position=1)
        db.add(section)
        db.flush()
        db.add(Lesson(section_id=section.id, title="Linear Equations", duration_minutes=20, position=1, is_preview=True))

        # SPEC §16 D2/D3: access comes only through the group, and the group carries the stage.
        from app.services.stages import set_group_stage

        group = StudentGroup(academy_id=academy_id, name="SAT Saturday Group", name_search="sat saturday group")
        db.add(group)
        db.flush()
        set_group_stage(db, academy_id, group, CourseTrack.sat, CourseStage.basics, admin)
        db.add(GroupMembership(group_id=group.id, user_id=s1.id))

        db.commit()
        print("Dev seed created: admin@drsoad.dev / Admin123!Dev, DS-000001 / Student123! (and 2 more students).")
        return 0


if __name__ == "__main__":
    sys.exit(main())
