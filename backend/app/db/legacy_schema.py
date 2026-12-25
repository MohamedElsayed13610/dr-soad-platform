"""Database pieces that migration 0001's hand-written SQL still names after the models dropped them.

Migration 0001 builds every table with `Base.metadata.create_all()` from the *current* models, then
runs raw SQL written against the models as they were then: indexes on `exam_passages`,
`point_ledger` and `lesson_progress`, a file-deletion trigger on `exam_passages`, an index on
`student_profiles.total_points`, and a seed INSERT that fills `academy_settings.point_values`;
0004 resets defaults on `enrollments` and `lesson_progress`, and 0023 copies from `lesson_progress`.
P0.5 and the owner's answers (QUESTIONS 7, 8) removed these from the models (DECISIONS "P0.5 —
Cleanup inventory", Q-2),
so on an empty database that SQL would fail. Old migrations are never edited, so instead
`alembic/env.py` wraps every migration run in `legacy_0001_schema()`: right after 0001's
`create_all()` it adds these pieces back, 0001–0008 then run unchanged, and the migration that
removed each piece (0009 passages, 0010 automatic points, 0011 student type, 0027 direct enrolments
and the old lesson progress) drops it again.

Every statement is idempotent, so a leftover from an interrupted run never breaks the next one.
Keep it to the shapes 0001–0008 need; never import this from application code.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import MetaData, event, text

# Run right after migration 0001's create_all().
AFTER_CREATE: list[str] = [
    # Removed by 0009 (reading passages). 0002 adds exam_questions.passage_id itself when missing.
    """
    CREATE TABLE IF NOT EXISTS exam_passages (
        id SERIAL PRIMARY KEY,
        exam_id INTEGER NOT NULL REFERENCES exams (id) ON DELETE CASCADE,
        title VARCHAR(180) NOT NULL DEFAULT '',
        body_text TEXT NOT NULL DEFAULT '',
        image_file_id VARCHAR(36) REFERENCES files (id) ON DELETE RESTRICT,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX IF NOT EXISTS ix_exam_passages_exam_id ON exam_passages (exam_id)",
    # Removed by 0010 (automatic points). 0004 also resets point_ledger's timestamp defaults.
    """
    DO $$
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'point_source') THEN
            CREATE TYPE point_source AS ENUM ('lesson', 'attendance', 'exam');
        END IF;
    END
    $$
    """,
    """
    CREATE TABLE IF NOT EXISTS point_ledger (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        course_id INTEGER REFERENCES courses (id) ON DELETE SET NULL,
        event_key VARCHAR(160) NOT NULL,
        source_type point_source NOT NULL,
        source_id INTEGER,
        description VARCHAR(255) NOT NULL DEFAULT '',
        points INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_point_ledger_user_event UNIQUE (user_id, event_key)
    )
    """,
    "ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS point_values JSONB NOT NULL DEFAULT '{}'::jsonb",
    "ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS total_points INTEGER NOT NULL DEFAULT 0",
    # Removed by 0011 (student type). 0001 indexes (student_type, subscription_status).
    """
    DO $$
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'student_type') THEN
            CREATE TYPE student_type AS ENUM ('academy', 'external');
        END IF;
    END
    $$
    """,
    "ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS student_type student_type NOT NULL DEFAULT 'academy'",
    # Removed by 0027 (QUESTIONS 7, 8). 0001 indexes lesson_progress, 0004 resets both tables'
    # timestamp defaults and 0023 copies finished lesson_progress rows into lesson_watch.
    """
    CREATE TABLE IF NOT EXISTS enrollments (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        course_id INTEGER NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ,
        granted_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_enrollment_user_course UNIQUE (user_id, course_id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS lesson_progress (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        lesson_id INTEGER NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
        completed BOOLEAN NOT NULL DEFAULT false,
        completed_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_progress_user_lesson UNIQUE (user_id, lesson_id)
    )
    """,
]

# Run right before migration 0001's downgrade drop_all(): the models no longer know these tables,
# and point_ledger's foreign keys would block dropping users/courses.
BEFORE_DROP: list[str] = [
    "DROP TABLE IF EXISTS point_ledger",
    "DROP TABLE IF EXISTS enrollments",
    "DROP TABLE IF EXISTS lesson_progress",
    "DROP TABLE IF EXISTS exam_passages CASCADE",
    # CASCADE: after a full downgrade the old columns (exams.exam_mode, student_profiles.student_type)
    # still use these types; they are dropped with their tables right after anyway.
    "DROP TYPE IF EXISTS point_source CASCADE",
    "DROP TYPE IF EXISTS exam_mode CASCADE",
    "DROP TYPE IF EXISTS student_type CASCADE",
]


@contextmanager
def legacy_0001_schema(metadata: MetaData) -> Iterator[None]:
    """Hooks AFTER_CREATE / BEFORE_DROP onto `metadata` for the duration of one migration run."""

    def _after_create(target, connection, **kw) -> None:
        for statement in AFTER_CREATE:
            connection.execute(text(statement))

    def _before_drop(target, connection, **kw) -> None:
        for statement in BEFORE_DROP:
            connection.execute(text(statement))

    event.listen(metadata, "after_create", _after_create)
    event.listen(metadata, "before_drop", _before_drop)
    try:
        yield
    finally:
        event.remove(metadata, "after_create", _after_create)
        event.remove(metadata, "before_drop", _before_drop)
