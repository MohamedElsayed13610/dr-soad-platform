"""P0.5 cleanup: remove reading passages and the paper answer-sheet exam mode.

- Reading passages: drops exam_questions.passage_id (its FK and index go with it), the
  exam_passages table (its file-deletion trigger goes with it) and the trigger function. Passage
  images are queued in pending_file_deletions first (the R2 objects are deleted by the
  file-cleanup job, as for any other removed file), then their files rows are deleted and the
  file_purpose enum is rebuilt without 'passage_image'. A passage_image file that something else
  still points at (a course cover or lesson material can reference any file) is kept as a
  question_image instead.
- Answer-sheet mode: drops exams.exam_mode and the exam_mode enum type. Questions of type
  'bubble' become 'text_mcq' (same four lettered choices) and the question_type enum is rebuilt
  without 'bubble'.

Every step is idempotent: on a database built from scratch, migration 0001 creates the tables
from the current models, which no longer have any of this (app/db/legacy_schema.py only puts back
what 0001's own SQL needs). Downgrade recreates the structures empty; old data is not restored.
Enum values are compared as text throughout: on a fresh database 0002 adds 'passage_image' in
this same transaction, and Postgres refuses to use a value added by ALTER TYPE ... ADD VALUE
before it is committed.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-13
"""

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def _rebuild_enum_without(type_name: str, removed: str, kept: list[str], table: str, column: str) -> None:
    """Recreates enum `type_name` with only `kept` (in that order) when it still has `removed`.
    Rows holding `removed` must already be gone or converted."""
    labels = ", ".join(f"'{label}'" for label in kept)
    op.execute(
        f"""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
                WHERE t.typname = '{type_name}' AND e.enumlabel = '{removed}'
            ) THEN
                ALTER TYPE {type_name} RENAME TO {type_name}_old;
                CREATE TYPE {type_name} AS ENUM ({labels});
                ALTER TABLE {table} ALTER COLUMN {column} TYPE {type_name} USING {column}::text::{type_name};
                DROP TYPE {type_name}_old;
            END IF;
        END
        $$
        """
    )


def upgrade() -> None:
    # --- Reading passages ---
    # A real DELETE first, so the exam_passages.image_file_id delete trigger queues each image
    # (DROP TABLE alone fires no row triggers).
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('exam_passages') IS NOT NULL THEN
                DELETE FROM exam_passages;
            END IF;
        END
        $$
        """
    )
    op.execute("ALTER TABLE exam_questions DROP COLUMN IF EXISTS passage_id")
    op.execute("DROP TABLE IF EXISTS exam_passages")
    op.execute("DROP FUNCTION IF EXISTS queue_file_deletion_exam_passages_image_file_id()")

    op.execute(
        """
        UPDATE files SET purpose = 'question_image'
        WHERE purpose::text = 'passage_image' AND (
            id IN (SELECT cover_file_id FROM courses WHERE cover_file_id IS NOT NULL)
            OR id IN (SELECT file_id FROM lesson_materials WHERE file_id IS NOT NULL)
            OR id IN (SELECT image_file_id FROM exam_questions WHERE image_file_id IS NOT NULL)
            OR id IN (SELECT logo_file_id FROM academy_settings WHERE logo_file_id IS NOT NULL)
        )
        """
    )
    op.execute(
        """
        INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
        SELECT f.id, f.bucket, f.storage_key, 'passage images removed (P0.5)'
        FROM files f
        WHERE f.purpose::text = 'passage_image'
          AND NOT EXISTS (SELECT 1 FROM pending_file_deletions p WHERE p.file_id = f.id)
        """
    )
    op.execute("DELETE FROM files WHERE purpose::text = 'passage_image'")
    _rebuild_enum_without("file_purpose", "passage_image", ["question_image", "material_pdf", "course_cover", "logo"], "files", "purpose")

    # --- Paper answer-sheet mode ---
    op.execute("ALTER TABLE exams DROP COLUMN IF EXISTS exam_mode")
    op.execute("DROP TYPE IF EXISTS exam_mode")
    op.execute("UPDATE exam_questions SET question_type = 'text_mcq' WHERE question_type::text = 'bubble'")
    _rebuild_enum_without("question_type", "bubble", ["image_mcq", "text_mcq"], "exam_questions", "question_type")


def downgrade() -> None:
    # --- Paper answer-sheet mode (empty: every exam comes back as "full") ---
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'exam_mode') THEN
                CREATE TYPE exam_mode AS ENUM ('full', 'answer_sheet');
            END IF;
        END
        $$
        """
    )
    op.execute("ALTER TABLE exams ADD COLUMN IF NOT EXISTS exam_mode exam_mode NOT NULL DEFAULT 'full'")
    op.execute("ALTER TYPE question_type ADD VALUE IF NOT EXISTS 'bubble'")

    # --- Reading passages (empty table, nullable link column) ---
    op.execute("ALTER TYPE file_purpose ADD VALUE IF NOT EXISTS 'passage_image' AFTER 'question_image'")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS exam_passages (
            id SERIAL PRIMARY KEY,
            exam_id INTEGER NOT NULL REFERENCES exams (id) ON DELETE CASCADE,
            title VARCHAR(180) NOT NULL DEFAULT '',
            body_text TEXT NOT NULL DEFAULT '',
            image_file_id VARCHAR(36) REFERENCES files (id) ON DELETE RESTRICT,
            position INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_exam_passages_exam_id ON exam_passages (exam_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_exam_passages_exam_position ON exam_passages (exam_id, position)")
    op.execute(
        "ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS passage_id INTEGER "
        "REFERENCES exam_passages (id) ON DELETE SET NULL"
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_exam_questions_passage_id ON exam_questions (passage_id)")
    # Same file-deletion trigger as migrations 0001/0002.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION queue_file_deletion_exam_passages_image_file_id() RETURNS trigger AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                IF OLD.image_file_id IS NOT NULL THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.image_file_id::text, f.bucket, f.storage_key, 'exam_passages.image_file_id delete'
                    FROM files f WHERE f.id = OLD.image_file_id;
                END IF;
                RETURN OLD;
            ELSIF TG_OP = 'UPDATE' THEN
                IF OLD.image_file_id IS NOT NULL AND OLD.image_file_id IS DISTINCT FROM NEW.image_file_id THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.image_file_id::text, f.bucket, f.storage_key, 'exam_passages.image_file_id replaced'
                    FROM files f WHERE f.id = OLD.image_file_id;
                END IF;
                RETURN NEW;
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute("DROP TRIGGER IF EXISTS trg_queue_file_deletion_exam_passages_image_file_id ON exam_passages")
    op.execute(
        "CREATE TRIGGER trg_queue_file_deletion_exam_passages_image_file_id AFTER DELETE OR UPDATE OF image_file_id "
        "ON exam_passages FOR EACH ROW EXECUTE FUNCTION queue_file_deletion_exam_passages_image_file_id()"
    )
