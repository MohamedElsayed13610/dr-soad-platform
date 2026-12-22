"""R3: automatic points (SPEC §16 D10, Phase R3).

- `point_events`: one row per award or teacher's change, unique per (student, kind, thing), so
  nothing is awarded twice. `group_points.points` stays the running total (services/points.py
  changes both in one transaction).
- `academy_settings`: the six point values («النقط» on الإعدادات); 0 switches a source off.

Existing `group_points` totals are kept as they are; no event is written for them. The old
`point_ledger` (dropped in 0010) is not brought back.

Idempotent (0001 runs create_all on a fresh database). Downgrade drops the table and the columns.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-22
"""

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

SETTINGS_COLUMNS = [
    ("points_live_on_time", 20),
    ("points_live_late", 10),
    ("points_live_absent", 0),
    ("points_lesson_watch", 20),
    ("points_quiz_max", 50),
    ("points_mock_max", 100),
]


def upgrade() -> None:
    for name, default in SETTINGS_COLUMNS:
        op.execute(f"ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS {name} INTEGER NOT NULL DEFAULT {default}")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS point_events (
            id SERIAL PRIMARY KEY,
            academy_id INTEGER NOT NULL REFERENCES academies(id) ON DELETE RESTRICT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            group_id INTEGER REFERENCES student_groups(id) ON DELETE SET NULL,
            kind VARCHAR(24) NOT NULL,
            ref_type VARCHAR(24) NOT NULL,
            ref_id INTEGER,
            points INTEGER NOT NULL,
            created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            CONSTRAINT uq_point_event_once UNIQUE (user_id, kind, ref_type, ref_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_point_events_academy_id ON point_events (academy_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_point_events_user_id ON point_events (user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_point_events_group_id ON point_events (group_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_point_events_user_created ON point_events (user_id, created_at)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS point_events")
    for name, _default in SETTINGS_COLUMNS:
        op.execute(f"ALTER TABLE academy_settings DROP COLUMN IF EXISTS {name}")
