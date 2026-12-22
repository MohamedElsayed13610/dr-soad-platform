"""P3: «أخطائي» (SPEC §7).

- `student_mistakes`: one row per student and bank question missed in a graded basic / mock exam;
  `correct_streak` counts right answers in practice quizzes, 2 → `resolved_at`.
- `exams.owner_user_id`: the student who made a practice quiz (null for every other exam).

Idempotent (0001 runs create_all on a fresh database). Downgrade drops both.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-22
"""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE exams ADD COLUMN IF NOT EXISTS owner_user_id integer REFERENCES users(id) ON DELETE CASCADE")
    op.execute("CREATE INDEX IF NOT EXISTS ix_exams_owner_user_id ON exams (owner_user_id)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS student_mistakes (
            id serial PRIMARY KEY,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            bank_question_id integer NOT NULL REFERENCES bank_questions(id) ON DELETE CASCADE,
            lesson_id integer REFERENCES lessons(id) ON DELETE SET NULL,
            first_attempt_id integer REFERENCES exam_attempts(id) ON DELETE SET NULL,
            source_exam_question_id integer REFERENCES exam_questions(id) ON DELETE SET NULL,
            last_answer_label varchar(1),
            correct_streak integer NOT NULL DEFAULT 0,
            resolved_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_student_mistakes_user_question UNIQUE (user_id, bank_question_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_mistakes_user_open ON student_mistakes (user_id, resolved_at)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_mistakes_bank_question_id ON student_mistakes (bank_question_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_mistakes_lesson_id ON student_mistakes (lesson_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS student_mistakes")
    op.execute("DROP INDEX IF EXISTS ix_exams_owner_user_id")
    op.execute("ALTER TABLE exams DROP COLUMN IF EXISTS owner_user_id")
