"""P0.5 cleanup: course subject/level (free text) → track (est|sat) and stage (basics|advanced).

SPEC §3. Existing rows are mapped: track = 'sat' when the subject or title mentions SAT, else 'est';
stage = 'advanced' when the level mentions advanced/أدفانسد, else 'basics'. Then the free-text
columns are dropped.

Idempotent: on a fresh database 0001's create_all() already built courses with track/stage from the
current model, so the ADD COLUMNs do nothing and there is no subject/level to read.
Downgrade restores subject ('Math') and level (stage name) and drops track/stage.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-13
"""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def _create_enum(name: str, values: tuple[str, ...]) -> None:
    labels = ", ".join(f"'{v}'" for v in values)
    op.execute(
        f"""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = '{name}') THEN
                CREATE TYPE {name} AS ENUM ({labels});
            END IF;
        END
        $$
        """
    )


def _has_column(table: str, column: str) -> str:
    return (
        "EXISTS (SELECT 1 FROM information_schema.columns "
        f"WHERE table_schema = current_schema() AND table_name = '{table}' AND column_name = '{column}')"
    )


def upgrade() -> None:
    _create_enum("course_track", ("est", "sat"))
    _create_enum("course_stage", ("basics", "advanced"))
    op.execute("ALTER TABLE courses ADD COLUMN IF NOT EXISTS track course_track NOT NULL DEFAULT 'est'")
    op.execute("ALTER TABLE courses ADD COLUMN IF NOT EXISTS stage course_stage NOT NULL DEFAULT 'basics'")
    op.execute(
        f"""
        DO $$
        BEGIN
            IF {_has_column('courses', 'subject')} THEN
                UPDATE courses SET track = 'sat'
                 WHERE subject ILIKE '%sat%' OR title ILIKE '%sat%';
            END IF;
            IF {_has_column('courses', 'level')} THEN
                UPDATE courses SET stage = 'advanced'
                 WHERE level ILIKE '%advanced%' OR level LIKE '%أدفانسد%';
            END IF;
        END
        $$
        """
    )
    op.execute("ALTER TABLE courses DROP COLUMN IF EXISTS subject")
    op.execute("ALTER TABLE courses DROP COLUMN IF EXISTS level")
    op.execute("CREATE INDEX IF NOT EXISTS ix_courses_track ON courses (track)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_courses_stage ON courses (stage)")


def downgrade() -> None:
    op.execute("ALTER TABLE courses ADD COLUMN IF NOT EXISTS subject VARCHAR(80) NOT NULL DEFAULT 'Math'")
    op.execute("ALTER TABLE courses ADD COLUMN IF NOT EXISTS level VARCHAR(80) NOT NULL DEFAULT ''")
    op.execute("UPDATE courses SET level = CASE stage WHEN 'advanced' THEN 'Advanced' ELSE 'Basics' END")
    op.execute("DROP INDEX IF EXISTS ix_courses_track")
    op.execute("DROP INDEX IF EXISTS ix_courses_stage")
    op.execute("ALTER TABLE courses DROP COLUMN IF EXISTS track")
    op.execute("ALTER TABLE courses DROP COLUMN IF EXISTS stage")
    op.execute("DROP TYPE IF EXISTS course_track")
    op.execute("DROP TYPE IF EXISTS course_stage")
