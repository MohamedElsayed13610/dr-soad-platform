"""R2: Zoom recordings in the lesson page and server-side watch tracking (SPEC §16 D6, Phase R2).

- `lessons`: the linked Zoom recording (meeting UUID, file id, topic), the video's duration and size,
  and when Zoom said it is gone. Never the download URL.
- `lesson_watch`: one row per (student, lesson); the player's heartbeat credits watched seconds by
  wall-clock time (services/lesson_watch.py).
- Existing `lesson_progress.completed = true` rows are copied in as complete (completion
  'migrated'), so nothing a student already finished shows as new. Copied rows never award points.
- `lesson_progress` is kept (read by nothing any more); dropping it is an R7 question [ASK].

Idempotent (0001 runs create_all on a fresh database). Downgrade drops the table and the columns;
watch data and recording links are lost.

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-22
"""

from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


LESSON_COLUMNS = (
    ("zoom_meeting_uuid", "varchar(120)"),
    ("zoom_file_id", "varchar(120)"),
    ("zoom_topic", "varchar(300)"),
    ("video_duration_s", "integer"),
    ("video_size_bytes", "bigint"),
    ("zoom_missing_at", "timestamptz"),
)


def upgrade() -> None:
    for name, sql_type in LESSON_COLUMNS:
        op.execute(f"ALTER TABLE lessons ADD COLUMN IF NOT EXISTS {name} {sql_type}")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS lesson_watch (
            id serial PRIMARY KEY,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            lesson_id integer NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            max_position_s double precision NOT NULL DEFAULT 0,
            watched_s double precision NOT NULL DEFAULT 0,
            last_position_s double precision NOT NULL DEFAULT 0,
            duration_s double precision,
            last_ping_at timestamptz,
            first_completed_at timestamptz,
            completion varchar(10),
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_lesson_watch_user_lesson UNIQUE (user_id, lesson_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_lesson_watch_user_id ON lesson_watch (user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_lesson_watch_lesson_id ON lesson_watch (lesson_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_lesson_watch_first_completed_at ON lesson_watch (first_completed_at)")
    op.execute(
        """
        INSERT INTO lesson_watch (user_id, lesson_id, max_position_s, watched_s, last_position_s, duration_s,
                                  first_completed_at, completion)
        SELECT p.user_id, p.lesson_id, l.duration_minutes * 60, l.duration_minutes * 60, 0, l.duration_minutes * 60,
               COALESCE(p.completed_at, p.updated_at), 'migrated'
        FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id
        WHERE p.completed
        ON CONFLICT (user_id, lesson_id) DO NOTHING
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS lesson_watch")
    for name, _ in LESSON_COLUMNS:
        op.execute(f"ALTER TABLE lessons DROP COLUMN IF EXISTS {name}")
