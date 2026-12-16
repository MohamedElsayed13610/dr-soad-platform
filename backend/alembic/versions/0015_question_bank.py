"""P2: question bank (SPEC §5, design Admin-Bank).

- `bank_questions` (one lesson of the track's Basics course = the topic; difficulty; real-exam
  source; explanation; `accepted_answers` for P8 numeric answers) and `bank_choices` (A–D).
- `exam_questions.bank_question_id`: which bank question an exam question was copied from (P3),
  for "اتستخدم في N امتحان".
- File delete-queue triggers for the two image columns, like every other file column (0001).

Idempotent: on a fresh database 0001's create_all() has already built the tables and column from
the models; the triggers are (re)created here either way. Downgrade drops all of it (bank data is
lost).

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-16
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

FILE_COLUMNS = (("bank_questions", "image_file_id"), ("bank_questions", "explanation_image_file_id"))


def _names(table: str, column: str) -> tuple[str, str]:
    # Trigger names are kept short: Postgres cuts identifiers at 63 characters.
    return f"queue_file_deletion_{table}_{column}", f"trg_qfd_{table}_{column}"


def _file_trigger(table: str, column: str) -> None:
    # Same body as 0001's triggers: queue the stored object when the row goes or the file changes.
    func_name, trigger = _names(table, column)
    op.execute(
        f"""
        CREATE OR REPLACE FUNCTION {func_name}() RETURNS trigger AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                IF OLD.{column} IS NOT NULL THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.{column}::text, f.bucket, f.storage_key, '{table}.{column} delete'
                    FROM files f WHERE f.id = OLD.{column};
                END IF;
                RETURN OLD;
            ELSIF TG_OP = 'UPDATE' THEN
                IF OLD.{column} IS NOT NULL AND OLD.{column} IS DISTINCT FROM NEW.{column} THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.{column}::text, f.bucket, f.storage_key, '{table}.{column} replaced'
                    FROM files f WHERE f.id = OLD.{column};
                END IF;
                RETURN NEW;
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(f"DROP TRIGGER IF EXISTS {trigger} ON {table}")
    op.execute(f"CREATE TRIGGER {trigger} AFTER DELETE OR UPDATE OF {column} ON {table} FOR EACH ROW EXECUTE FUNCTION {func_name}()")


def upgrade() -> None:
    op.execute(
        """
        DO $$ BEGIN
            CREATE TYPE bank_question_type AS ENUM ('mcq', 'numeric');
        EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        DO $$ BEGIN
            CREATE TYPE bank_source_kind AS ENUM ('basic', 'real_exam');
        EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS bank_questions (
            id serial PRIMARY KEY,
            academy_id integer NOT NULL REFERENCES academies(id) ON DELETE RESTRICT,
            lesson_id integer REFERENCES lessons(id) ON DELETE SET NULL,
            track course_track NOT NULL,
            question_type bank_question_type NOT NULL DEFAULT 'mcq',
            prompt_text text NOT NULL DEFAULT '',
            image_file_id varchar(36) REFERENCES files(id) ON DELETE RESTRICT,
            difficulty difficulty NOT NULL,
            explanation_text text NOT NULL DEFAULT '',
            explanation_image_file_id varchar(36) REFERENCES files(id) ON DELETE RESTRICT,
            source_kind bank_source_kind NOT NULL DEFAULT 'basic',
            source_label varchar(120) NOT NULL DEFAULT '',
            source_number integer,
            accepted_answers json,
            is_archived boolean NOT NULL DEFAULT false,
            created_by integer REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    for column in ("academy_id", "lesson_id", "track", "difficulty", "source_kind", "is_archived"):
        op.execute(f"CREATE INDEX IF NOT EXISTS ix_bank_questions_{column} ON bank_questions ({column})")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS bank_choices (
            id serial PRIMARY KEY,
            question_id integer NOT NULL REFERENCES bank_questions(id) ON DELETE CASCADE,
            label choice_label NOT NULL,
            text text NOT NULL DEFAULT '',
            is_correct boolean NOT NULL DEFAULT false,
            CONSTRAINT uq_bank_choice_question_label UNIQUE (question_id, label)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_bank_choices_question_id ON bank_choices (question_id)")
    op.execute("ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS bank_question_id integer REFERENCES bank_questions(id) ON DELETE SET NULL")
    op.execute("CREATE INDEX IF NOT EXISTS ix_exam_questions_bank_question_id ON exam_questions (bank_question_id)")
    for table, column in FILE_COLUMNS:
        _file_trigger(table, column)


def downgrade() -> None:
    for table, column in FILE_COLUMNS:
        func_name, trigger = _names(table, column)
        op.execute(f"DROP TRIGGER IF EXISTS {trigger} ON {table}")
        op.execute(f"DROP FUNCTION IF EXISTS {func_name}()")
    op.execute("ALTER TABLE exam_questions DROP COLUMN IF EXISTS bank_question_id")
    op.execute("DROP TABLE IF EXISTS bank_choices")
    op.execute("DROP TABLE IF EXISTS bank_questions")
    op.execute("DROP TYPE IF EXISTS bank_source_kind")
    op.execute("DROP TYPE IF EXISTS bank_question_type")
