"""P0.5 cleanup: remove automatic points.

Drops the point_ledger table and its point_source enum type, academy_settings.point_values (the
admin-editable award values) and student_profiles.total_points (the running total of the ledger,
with its index). Per-group manual points come later with their own table (SPEC §4, phase P1).

Every step is idempotent: on a database built from scratch, migration 0001 creates the tables
from the current models, which no longer have any of this (app/db/legacy_schema.py only puts back
what 0001's own SQL needs). Downgrade recreates the structures empty (point_values with the old
default values, every total_points 0); old data is not restored.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-13
"""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

# academy_settings.point_values as migration 0001 seeded it (the old DEFAULT_POINT_VALUES).
_OLD_POINT_VALUES = (
    '{"lesson_complete": 3, "attendance_manual": 5, "attendance_on_time": 7, "attendance_late": 2, '
    '"exam_submit": 5, "exam_60_79": 5, "exam_80_89": 10, "exam_90_99": 15, "exam_100": 20}'
)


def upgrade() -> None:
    op.execute("DROP TABLE IF EXISTS point_ledger")
    op.execute("DROP TYPE IF EXISTS point_source")
    op.execute("ALTER TABLE academy_settings DROP COLUMN IF EXISTS point_values")
    # The column's DESC index from migration 0001 goes with it.
    op.execute("ALTER TABLE student_profiles DROP COLUMN IF EXISTS total_points")


def downgrade() -> None:
    op.execute("ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS total_points INTEGER NOT NULL DEFAULT 0")
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_profiles_total_points ON student_profiles (total_points DESC)")
    op.execute(
        f"ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS point_values JSONB NOT NULL "
        f"DEFAULT '{_OLD_POINT_VALUES}'::jsonb"
    )
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'point_source') THEN
                CREATE TYPE point_source AS ENUM ('lesson', 'attendance', 'exam');
            END IF;
        END
        $$
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS point_ledger (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            course_id INTEGER REFERENCES courses (id) ON DELETE SET NULL,
            event_key VARCHAR(160) NOT NULL,
            source_type point_source NOT NULL,
            source_id INTEGER,
            description VARCHAR(255) NOT NULL DEFAULT '',
            points INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_point_ledger_user_event UNIQUE (user_id, event_key)
        )
        """
    )
    for name, columns in (
        ("ix_point_ledger_user_id", "user_id"),
        ("ix_point_ledger_course_id", "course_id"),
        ("ix_point_ledger_source_type", "source_type"),
        ("ix_point_ledger_source_id", "source_id"),
        ("ix_point_ledger_created_at", "created_at"),
        ("ix_point_ledger_user_created", "user_id, created_at DESC"),
        ("ix_point_ledger_source", "source_type, source_id"),
        ("ix_point_ledger_course_user", "course_id, user_id"),
    ):
        op.execute(f"CREATE INDEX IF NOT EXISTS {name} ON point_ledger ({columns})")
