"""The owner's answers (QUESTIONS 7, 8, 9, 11; 2026-12-23): drop what nothing reads any more.

- `enrollments` (old direct student → course rows): access comes only through the group since R1.
- `lesson_progress` (old client-reported completion): replaced by `lesson_watch` in R2 (0023 copied
  the finished rows across).
- `lessons.is_preview` (the old «تعريفي» lesson flag): unused since R7.
- Parent passwords: parents sign in with the child's code + the guardian phone since R4, so every
  parent's `password_hash` becomes the unusable marker (app.core.security.UNUSABLE_PASSWORD) and
  nobody is asked to change one. The accounts and their links stay.

The owner asked for a database backup first: take one before running this on any database with
data. Every step is idempotent (on a fresh database 0001 builds from the current models and
app/db/legacy_schema.py adds back the two tables 0001–0023 need). Downgrade recreates the tables
and the column empty; the rows and the old password hashes are not restored (restore the backup).

Revision ID: 0027
Revises: 0026
Create Date: 2026-12-23
"""

from alembic import op

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None

UNUSABLE_PASSWORD = "!"  # app.core.security.UNUSABLE_PASSWORD; migrations never import app code


def upgrade() -> None:
    op.execute("DROP TABLE IF EXISTS enrollments")
    op.execute("DROP TABLE IF EXISTS lesson_progress")
    op.execute("ALTER TABLE lessons DROP COLUMN IF EXISTS is_preview")
    # role::text: a database migrating up from before 0021 adds the enum's 'parent' value in this same
    # transaction, and Postgres refuses to compare against a value added in an uncommitted transaction.
    op.execute(
        f"UPDATE users SET password_hash = '{UNUSABLE_PASSWORD}', must_change_password = false "
        f"WHERE role::text = 'parent' AND password_hash <> '{UNUSABLE_PASSWORD}'"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE lessons ADD COLUMN IF NOT EXISTS is_preview BOOLEAN NOT NULL DEFAULT false")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS enrollments (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            course_id INTEGER NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
            expires_at TIMESTAMPTZ,
            granted_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_enrollment_user_course UNIQUE (user_id, course_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_enrollments_user_id ON enrollments (user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_enrollments_course_id ON enrollments (course_id)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS lesson_progress (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            lesson_id INTEGER NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
            completed BOOLEAN NOT NULL DEFAULT false,
            completed_at TIMESTAMPTZ,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_progress_user_lesson UNIQUE (user_id, lesson_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_lesson_progress_user_id ON lesson_progress (user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_lesson_progress_lesson_id ON lesson_progress (lesson_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_lesson_progress_completed ON lesson_progress (completed)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_lesson_progress_user_completed ON lesson_progress (user_id, completed)")
