"""R1: review grants and student address (SPEC §16 D5, D15).

- `group_course_enrollments.is_review`: the Basics lessons an Advanced group keeps as "مراجعة".
  Existing Basics grants of groups whose own course is Advanced (same track) are marked.
- `student_profiles.address`: optional, max 200.

Idempotent (0001 runs create_all on a fresh database). Downgrade drops both columns; addresses are lost.

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-22
"""

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE group_course_enrollments ADD COLUMN IF NOT EXISTS is_review boolean NOT NULL DEFAULT false")
    op.execute("ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS address varchar(200)")
    op.execute(
        """
        UPDATE group_course_enrollments e SET is_review = true
        FROM student_groups g, courses own, courses granted
        WHERE g.id = e.group_id AND own.id = g.course_id AND granted.id = e.course_id
          AND own.stage = 'advanced' AND granted.stage = 'basics' AND granted.track = own.track
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE student_profiles DROP COLUMN IF EXISTS address")
    op.execute("ALTER TABLE group_course_enrollments DROP COLUMN IF EXISTS is_review")
