"""P3: reference sheet for exams (SPEC §6.3: "Reference sheet button (image uploaded in settings)").

`academy_settings.reference_sheet_file_id` (an image file, ON DELETE SET NULL like the logo) with the
same delete-queue trigger as every other file column.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-16
"""

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

TABLE, COLUMN = "academy_settings", "reference_sheet_file_id"
FUNC, TRIGGER = f"queue_file_deletion_{TABLE}_{COLUMN}", f"trg_qfd_{TABLE}_{COLUMN}"


def upgrade() -> None:
    op.execute(f"ALTER TABLE {TABLE} ADD COLUMN IF NOT EXISTS {COLUMN} varchar(36) REFERENCES files(id) ON DELETE SET NULL")
    op.execute(
        f"""
        CREATE OR REPLACE FUNCTION {FUNC}() RETURNS trigger AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                IF OLD.{COLUMN} IS NOT NULL THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.{COLUMN}::text, f.bucket, f.storage_key, '{TABLE}.{COLUMN} delete'
                    FROM files f WHERE f.id = OLD.{COLUMN};
                END IF;
                RETURN OLD;
            ELSIF TG_OP = 'UPDATE' THEN
                IF OLD.{COLUMN} IS NOT NULL AND OLD.{COLUMN} IS DISTINCT FROM NEW.{COLUMN} THEN
                    INSERT INTO pending_file_deletions (file_id, bucket, storage_key, reason)
                    SELECT OLD.{COLUMN}::text, f.bucket, f.storage_key, '{TABLE}.{COLUMN} replaced'
                    FROM files f WHERE f.id = OLD.{COLUMN};
                END IF;
                RETURN NEW;
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(f"DROP TRIGGER IF EXISTS {TRIGGER} ON {TABLE}")
    op.execute(f"CREATE TRIGGER {TRIGGER} AFTER DELETE OR UPDATE OF {COLUMN} ON {TABLE} FOR EACH ROW EXECUTE FUNCTION {FUNC}()")


def downgrade() -> None:
    op.execute(f"DROP TRIGGER IF EXISTS {TRIGGER} ON {TABLE}")
    op.execute(f"DROP FUNCTION IF EXISTS {FUNC}()")
    op.execute(f"ALTER TABLE {TABLE} DROP COLUMN IF EXISTS {COLUMN}")
