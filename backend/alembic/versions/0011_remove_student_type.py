"""P0.5 cleanup: remove the academy/external student type.

Drops student_profiles.student_type, its indexes (the model's single-column index and 0001's
(student_type, subscription_status) index) and the student_type enum type. Every student is now
subscription-gated (what "external" used to mean) — see services/access.py and
docs/dr-soad/DECISIONS.md "P0.5 — Cleanup inventory".

Idempotent (0001 builds tables from the current models; app/db/legacy_schema.py adds the column
back only for 0001's own SQL). Downgrade recreates the column with every student as 'academy'.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-13
"""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_student_profiles_type_subscription")
    op.execute("DROP INDEX IF EXISTS ix_student_profiles_student_type")
    op.execute("ALTER TABLE student_profiles DROP COLUMN IF EXISTS student_type")
    op.execute("DROP TYPE IF EXISTS student_type")
    # Subscription filters/counts now run on every student without the type column in front.
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_profiles_subscription ON student_profiles (subscription_status, subscription_expires_at)")


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_student_profiles_subscription")
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'student_type') THEN
                CREATE TYPE student_type AS ENUM ('academy', 'external');
            END IF;
        END
        $$
        """
    )
    op.execute("ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS student_type student_type NOT NULL DEFAULT 'academy'")
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_profiles_student_type ON student_profiles (student_type)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_profiles_type_subscription ON student_profiles (student_type, subscription_status)")
