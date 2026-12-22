"""P4: mock exam settings (SPEC §6.2).

- `academy_settings.est_mock_minutes` (default 70: the EST mock duration is still to come from the
  teacher, SPEC §15), `scaled_base` (300) and `scaled_per_correct` (10): scaled score =
  correct × per_correct + base, capped at 800.

Idempotent (0001 runs create_all on a fresh database). Downgrade drops the three columns.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-22
"""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None

COLUMNS = {"est_mock_minutes": 70, "scaled_base": 300, "scaled_per_correct": 10}


def upgrade() -> None:
    for name, default in COLUMNS.items():
        op.execute(f"ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS {name} integer NOT NULL DEFAULT {default}")


def downgrade() -> None:
    for name in COLUMNS:
        op.execute(f"ALTER TABLE academy_settings DROP COLUMN IF EXISTS {name}")
