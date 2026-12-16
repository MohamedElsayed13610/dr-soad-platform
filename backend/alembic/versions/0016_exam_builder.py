"""P3: Basics exam builder (SPEC §6.1).

- `exams.kind` (basic | mock | practice | challenge; existing exams are `basic`) and
  `exams.blueprint` (JSONB: total, lessons with percent, optional difficulty split).
- `exam_questions.lesson_id`, `explanation_text`, `explanation_image_file_id`: copied from the bank
  with `bank_question_id`, so results can be grouped by lesson and show the explanation.
- File delete-queue trigger for the new image column. Exam questions share image files with the
  bank question they were copied from: the cleanup job (app/jobs/file_cleanup.py) skips files that
  are still referenced, so deleting an exam never removes a bank image.

Idempotent (0001 runs create_all on a fresh database). Downgrade drops the columns and the type.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-16
"""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

TABLE, COLUMN = "exam_questions", "explanation_image_file_id"
FUNC, TRIGGER = f"queue_file_deletion_{TABLE}_{COLUMN}", f"trg_qfd_{TABLE}_{COLUMN}"


def upgrade() -> None:
    op.execute(
        """
        DO $$ BEGIN
            CREATE TYPE exam_kind AS ENUM ('basic', 'mock', 'practice', 'challenge');
        EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        """
    )
    op.execute("ALTER TABLE exams ADD COLUMN IF NOT EXISTS kind exam_kind NOT NULL DEFAULT 'basic'")
    op.execute("ALTER TABLE exams ADD COLUMN IF NOT EXISTS blueprint jsonb")
    op.execute("CREATE INDEX IF NOT EXISTS ix_exams_kind ON exams (kind)")
    op.execute("ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS lesson_id integer REFERENCES lessons(id) ON DELETE SET NULL")
    op.execute("CREATE INDEX IF NOT EXISTS ix_exam_questions_lesson_id ON exam_questions (lesson_id)")
    op.execute("ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS explanation_text text NOT NULL DEFAULT ''")
    op.execute(f"ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS {COLUMN} varchar(36) REFERENCES files(id) ON DELETE RESTRICT")
    # Same body as 0001's triggers (name kept under Postgres's 63-character limit, see 0015).
    op.execute(
        f"""
        CREATE OR REPLACE FUNCTION {FUNC}() RETURNS trigger AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                IF OLD.{COLUMN} IS NOT NULL THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.{COLUMN}::text, f.bucket, f.storage_key, '{TABLE}.{COLUMN} delete'
                    FROM files f WHERE f.id = OLD.{COLUMN};
                END IF;
                RETURN OLD;
            ELSIF TG_OP = 'UPDATE' THEN
                IF OLD.{COLUMN} IS NOT NULL AND OLD.{COLUMN} IS DISTINCT FROM NEW.{COLUMN} THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.{COLUMN}::text, f.bucket, f.storage_key, '{TABLE}.{COLUMN} replaced'
                    FROM files f WHERE f.id = OLD.{COLUMN};
                END IF;
                RETURN NEW;
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(f"DROP TRIGGER IF EXISTS {TRIGGER} ON {TABLE}")
    op.execute(f"CREATE TRIGGER {TRIGGER} AFTER DELETE OR UPDATE OF {COLUMN} ON {TABLE} FOR EACH ROW EXECUTE FUNCTION {FUNC}()")


def downgrade() -> None:
    op.execute(f"DROP TRIGGER IF EXISTS {TRIGGER} ON {TABLE}")
    op.execute(f"DROP FUNCTION IF EXISTS {FUNC}()")
    op.execute(f"ALTER TABLE exam_questions DROP COLUMN IF EXISTS {COLUMN}")
    op.execute("ALTER TABLE exam_questions DROP COLUMN IF EXISTS explanation_text")
    op.execute("ALTER TABLE exam_questions DROP COLUMN IF EXISTS lesson_id")
    op.execute("ALTER TABLE exams DROP COLUMN IF EXISTS blueprint")
    op.execute("ALTER TABLE exams DROP COLUMN IF EXISTS kind")
    op.execute("DROP TYPE IF EXISTS exam_kind")
