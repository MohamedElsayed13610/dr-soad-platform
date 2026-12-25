"""Foundation rule 1.3.3 (2026-12-25): every wrong or skipped question of any handed-in quiz or mock
goes to «أخطائي», not only questions that are in the bank.

- `student_mistakes.bank_question_id` may be empty; then the mistake points at the exam question
  itself (`exam_question_id`, unique per student); at least one of the two is set. When such a
  question is saved to the bank later, its mistakes get the new bank question too
  (mock_builder.save_to_bank) and keep the exam question.
- `exam_questions.source_question_id`: a practice quiz's copy of an exam-only question points back
  to it, so answering it right twice resolves the mistake.

No rows are written here. The mistakes of attempts handed in before this migration are added by
`python -m app.cli.backfill_mistakes --apply` (dry run without --apply), which waits for the
owner's OK on real data. Downgrade removes the exam-only mistakes (it can't keep them) and both
columns.

Revision ID: 0028
Revises: 0027
Create Date: 2026-12-25
"""

from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE student_mistakes ALTER COLUMN bank_question_id DROP NOT NULL")
    op.execute(
        "ALTER TABLE student_mistakes ADD COLUMN IF NOT EXISTS exam_question_id INTEGER "
        "REFERENCES exam_questions(id) ON DELETE CASCADE"
    )
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_student_mistakes_user_exam_question "
        "ON student_mistakes (user_id, exam_question_id) WHERE exam_question_id IS NOT NULL"
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_mistakes_exam_question_id ON student_mistakes (exam_question_id)")
    op.execute("ALTER TABLE student_mistakes DROP CONSTRAINT IF EXISTS ck_student_mistakes_question")
    op.execute(
        "ALTER TABLE student_mistakes ADD CONSTRAINT ck_student_mistakes_question "
        "CHECK (bank_question_id IS NOT NULL OR exam_question_id IS NOT NULL)"
    )
    op.execute(
        "ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS source_question_id INTEGER "
        "REFERENCES exam_questions(id) ON DELETE SET NULL"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE exam_questions DROP COLUMN IF EXISTS source_question_id")
    op.execute("DELETE FROM student_mistakes WHERE bank_question_id IS NULL")
    op.execute("ALTER TABLE student_mistakes DROP CONSTRAINT IF EXISTS ck_student_mistakes_question")
    op.execute("DROP INDEX IF EXISTS ix_student_mistakes_exam_question_id")
    op.execute("DROP INDEX IF EXISTS uq_student_mistakes_user_exam_question")
    op.execute("ALTER TABLE student_mistakes DROP COLUMN IF EXISTS exam_question_id")
    op.execute("ALTER TABLE student_mistakes ALTER COLUMN bank_question_id SET NOT NULL")
