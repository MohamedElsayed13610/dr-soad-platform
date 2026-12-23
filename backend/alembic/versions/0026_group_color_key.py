"""R5: each group gets one of the eight object colour pairs (PHASE-R R5.2).

- `student_groups.color_key` (0–7): the pair a group's box, its students' folders, the student file
  header and the parent's card use (`frontend/src/lib/object-palette.ts`).

Existing groups are numbered round-robin by id within their academy, so they start out different.
Nothing is deleted. Idempotent (0001 runs create_all on a fresh database). Downgrade drops the column.

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-23
"""

from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE student_groups ADD COLUMN IF NOT EXISTS color_key SMALLINT NOT NULL DEFAULT 0")
    op.execute(
        """
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_group_color_key') THEN
            ALTER TABLE student_groups ADD CONSTRAINT ck_group_color_key CHECK (color_key BETWEEN 0 AND 7);
          END IF;
        END $$;
        """
    )
    op.execute(
        """
        UPDATE student_groups g SET color_key = n.k
        FROM (SELECT id, ((row_number() OVER (PARTITION BY academy_id ORDER BY id)) - 1) % 8 AS k FROM student_groups) n
        WHERE g.id = n.id
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE student_groups DROP CONSTRAINT IF EXISTS ck_group_color_key")
    op.execute("ALTER TABLE student_groups DROP COLUMN IF EXISTS color_key")
