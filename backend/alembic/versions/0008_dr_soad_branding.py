"""Dr. Soad branding: theme columns on academy_settings, and rename the seeded academy.

Adds academy_settings.theme_key (default plum_rose), custom_primary and custom_accent
(docs/dr-soad/SPEC.md §2). Then renames the academy that migration 0001 seeded as
"Talent Academy" to "Dr. Soad Hassan" with the plum/rose colours. Only rows still carrying the
old seeded name/colours are touched, so a name or colour an admin already changed is kept.
Nothing is deleted.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-13
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # IF NOT EXISTS: on a brand-new database, migration 0001's Base.metadata.create_all() already
    # creates these columns straight from the current model.
    op.execute("ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS theme_key varchar(32) NOT NULL DEFAULT 'plum_rose'")
    op.execute("ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS custom_primary varchar(9)")
    op.execute("ALTER TABLE academy_settings ADD COLUMN IF NOT EXISTS custom_accent varchar(9)")

    op.execute("UPDATE academies SET name = 'Dr. Soad Hassan', updated_at = now() WHERE name = 'Talent Academy'")
    op.execute("UPDATE academy_settings SET display_name = 'Dr. Soad Hassan' WHERE display_name = 'Talent Academy'")
    op.execute(
        "UPDATE academy_settings SET primary_color = '#3A1240', accent_color = '#E0577A' "
        "WHERE lower(primary_color) = '#1a5ad9' AND lower(accent_color) = '#d99f1f'"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE academy_settings SET primary_color = '#1a5ad9', accent_color = '#d99f1f' "
        "WHERE primary_color = '#3A1240' AND accent_color = '#E0577A'"
    )
    op.execute("UPDATE academy_settings SET display_name = 'Talent Academy' WHERE display_name = 'Dr. Soad Hassan'")
    op.execute("UPDATE academies SET name = 'Talent Academy', updated_at = now() WHERE name = 'Dr. Soad Hassan'")
    op.execute("ALTER TABLE academy_settings DROP COLUMN IF EXISTS custom_accent")
    op.execute("ALTER TABLE academy_settings DROP COLUMN IF EXISTS custom_primary")
    op.execute("ALTER TABLE academy_settings DROP COLUMN IF EXISTS theme_key")
