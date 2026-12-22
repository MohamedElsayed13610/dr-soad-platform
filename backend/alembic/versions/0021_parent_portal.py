"""P6: parent portal and teacher notes (SPEC §12).

- `user_role` gets 'parent'.
- `parent_profiles` (login phone, normalised; relation), `parent_links` (parent ↔ child, many per
  parent), `student_notes` (teacher notes, `visible_to_parent`).

Idempotent (0001 runs create_all on a fresh database). Downgrade drops the three tables, deletes
parent accounts and rebuilds `user_role` without 'parent' (dev/test data only).

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-22
"""

from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'parent'")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS parent_profiles (
            user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            phone varchar(20) NOT NULL,
            relation varchar(40) NOT NULL DEFAULT '',
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE UNIQUE INDEX IF NOT EXISTS ix_parent_profiles_phone ON parent_profiles (phone)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS parent_links (
            id serial PRIMARY KEY,
            parent_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            student_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_parent_link UNIQUE (parent_user_id, student_user_id)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_parent_links_parent_user_id ON parent_links (parent_user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_parent_links_student_user_id ON parent_links (student_user_id)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS student_notes (
            id serial PRIMARY KEY,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            body text NOT NULL,
            visible_to_parent boolean NOT NULL DEFAULT false,
            created_by integer REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_notes_user_id ON student_notes (user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_student_notes_created_at ON student_notes (created_at)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS student_notes")
    op.execute("DROP TABLE IF EXISTS parent_links")
    op.execute("DROP TABLE IF EXISTS parent_profiles")
    op.execute("DELETE FROM users WHERE role::text = 'parent'")
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
                WHERE t.typname = 'user_role' AND e.enumlabel = 'parent'
            ) THEN
                -- 0001's check compares role with literals, so it can't follow the type change.
                ALTER TABLE users DROP CONSTRAINT IF EXISTS ck_users_role_identifier;
                ALTER TYPE user_role RENAME TO user_role_old;
                CREATE TYPE user_role AS ENUM ('admin', 'student');
                ALTER TABLE users ALTER COLUMN role TYPE user_role USING role::text::user_role;
                DROP TYPE user_role_old;
                ALTER TABLE users ADD CONSTRAINT ck_users_role_identifier CHECK (
                    (role <> 'student' OR student_code IS NOT NULL) AND (role <> 'admin' OR email IS NOT NULL)
                );
            END IF;
        END
        $$
        """
    )
