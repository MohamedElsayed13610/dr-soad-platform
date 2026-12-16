"""P1: group course + schedule, one group per student, manual per-group points, sticker thresholds.

SPEC §3/§4:
- `student_groups.course_id` (the group's current course; its stage is the group's lane) and
  `schedule_text`. Existing groups take their most recently granted course.
- A student is in one group at a time: duplicate memberships keep the newest row (dev data only,
  DECISIONS P1-1), then a unique index on `group_memberships.user_id`.
- `group_points` (points per group and student, set by hand) and `group_points_snapshots` (each
  week's starting standings, for the leaderboard's trend arrows).
- `academy_settings.sticker_thresholds` (points per Miss Soad sticker).

Idempotent: on a fresh database 0001's create_all() has already built all of this from the models.
Downgrade drops the new tables and columns; memberships removed by the de-duplication stay removed.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-16
"""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE student_groups ADD COLUMN IF NOT EXISTS course_id integer REFERENCES courses(id) ON DELETE SET NULL")
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_groups_course_id ON student_groups (course_id)")
    op.execute("ALTER TABLE student_groups ADD COLUMN IF NOT EXISTS schedule_text varchar(200) NOT NULL DEFAULT ''")
    op.execute(
        """
        UPDATE student_groups g SET course_id = latest.course_id
          FROM (SELECT DISTINCT ON (group_id) group_id, course_id
                  FROM group_course_enrollments ORDER BY group_id, id DESC) latest
         WHERE latest.group_id = g.id AND g.course_id IS NULL
        """
    )

    op.execute(
        """
        DELETE FROM group_memberships older USING group_memberships newer
         WHERE older.user_id = newer.user_id
           AND (older.created_at, older.id) < (newer.created_at, newer.id)
        """
    )
    op.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_group_membership_user ON group_memberships (user_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS group_points (
            id serial PRIMARY KEY,
            group_id integer NOT NULL REFERENCES student_groups(id) ON DELETE CASCADE,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            points integer NOT NULL DEFAULT 0,
            updated_by integer REFERENCES users(id) ON DELETE SET NULL,
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_group_points_group_user UNIQUE (group_id, user_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_group_points_group_id ON group_points (group_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_group_points_user_id ON group_points (user_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS group_points_snapshots (
            id serial PRIMARY KEY,
            group_id integer NOT NULL REFERENCES student_groups(id) ON DELETE CASCADE,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            week_start date NOT NULL,
            points integer NOT NULL,
            rank integer NOT NULL,
            CONSTRAINT uq_group_points_snapshot UNIQUE (group_id, user_id, week_start)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_group_points_snapshots_group_id ON group_points_snapshots (group_id)")

    op.execute(
        "ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS sticker_thresholds jsonb NOT NULL "
        "DEFAULT '[250, 500, 1000, 1500, 2000]'::jsonb"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE academy_settings DROP COLUMN IF EXISTS sticker_thresholds")
    op.execute("DROP TABLE IF EXISTS group_points_snapshots")
    op.execute("DROP TABLE IF EXISTS group_points")
    op.execute("DROP INDEX IF EXISTS uq_group_membership_user")
    op.execute("ALTER TABLE student_groups DROP COLUMN IF EXISTS schedule_text")
    op.execute("DROP INDEX IF EXISTS ix_student_groups_course_id")
    op.execute("ALTER TABLE student_groups DROP COLUMN IF EXISTS course_id")
