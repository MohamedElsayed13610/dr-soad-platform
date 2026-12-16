"""P1: student contact fields for the add-student form (design Admin-AddStudent, SPEC §13).

`student_profiles` gains the student's own mobile, school, and the guardian's name and relation
(the guardian's phone already exists). Plain text, empty by default; the parent portal account
itself comes in P6 (SPEC §12).

Idempotent: on a fresh database 0001's create_all() has already added these from the model.
Downgrade drops the four columns (their values are lost).

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-16
"""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

COLUMNS = (("phone", 40), ("school", 160), ("guardian_name", 120), ("guardian_relation", 40))


def upgrade() -> None:
    for name, size in COLUMNS:
        op.execute(f"ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS {name} varchar({size}) NOT NULL DEFAULT ''")


def downgrade() -> None:
    for name, _ in COLUMNS:
        op.execute(f"ALTER TABLE student_profiles DROP COLUMN IF EXISTS {name}")
