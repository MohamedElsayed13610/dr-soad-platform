"""R4: parent portal login with the child's code + the guardian phone (SPEC §16 D11–D12, Phase R4).

- `student_profiles.parent_portal_enabled` («بوابة ولي الأمر» on the student file), on by default.

Nothing is deleted: existing parent users, their links and their (now unused) passwords stay
(QUESTIONS 9). A link whose child's guardian phone no longer matches the parent's phone is simply
not shown (services/parents.py).

Idempotent (0001 runs create_all on a fresh database). Downgrade drops the column.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-23
"""

from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS parent_portal_enabled BOOLEAN NOT NULL DEFAULT true")


def downgrade() -> None:
    op.execute("ALTER TABLE student_profiles DROP COLUMN IF EXISTS parent_portal_enabled")
