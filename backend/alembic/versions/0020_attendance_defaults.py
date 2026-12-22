"""P5: automatic online attendance defaults (SPEC §10).

- `academy_settings.late_threshold_minutes` default 10 → 15 ("late" after the first 15 minutes).
- `academy_settings.join_open_minutes_before` default 15 → 10 (the join button opens 10 minutes
  before the session).
Rows still on the old defaults move to the new ones (only dev/test data exists). Downgrade puts both
defaults and those rows back.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-22
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

# column: (old default, new default)
CHANGES = {"late_threshold_minutes": (10, 15), "join_open_minutes_before": (15, 10)}


def _move(direction: int) -> None:
    # Both columns at once, so a value moved by the first UPDATE is not caught by the second.
    sets = []
    for column, pair in CHANGES.items():
        old, new = pair[::direction]
        op.execute(f"ALTER TABLE academy_settings ALTER COLUMN {column} SET DEFAULT {new}")
        sets.append(f"{column} = CASE WHEN {column} = {old} THEN {new} ELSE {column} END")
    op.execute(f"UPDATE academy_settings SET {', '.join(sets)}")


def upgrade() -> None:
    _move(1)


def downgrade() -> None:
    _move(-1)
