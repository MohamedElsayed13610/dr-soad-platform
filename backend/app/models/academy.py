from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Integer, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.stickers import DEFAULT_STICKER_THRESHOLDS
from app.core.themes import DEFAULT_THEME_KEY
from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.files import File
    from app.models.identity import User

class Academy(Base, TimestampMixin):
    __tablename__ = "academies"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(180))
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True)

    settings: Mapped["AcademySettings"] = relationship(back_populates="academy", uselist=False)


class AcademySettings(Base):
    __tablename__ = "academy_settings"

    academy_id: Mapped[int] = mapped_column(ForeignKey("academies.id", ondelete="CASCADE"), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(180), default="Dr. Soad Hassan")
    logo_file_id: Mapped[str | None] = mapped_column(ForeignKey("files.id", ondelete="SET NULL"), nullable=True)
    # SPEC §6.3: formula sheet students open from the exam screen ("القوانين").
    reference_sheet_file_id: Mapped[str | None] = mapped_column(ForeignKey("files.id", ondelete="SET NULL"), nullable=True)
    # Kept in step with the theme (services/settings_svc.update_appearance) so older readers of
    # these two columns keep working (docs/dr-soad/SPEC.md §2).
    primary_color: Mapped[str] = mapped_column(String(9), default="#3A1240")
    accent_color: Mapped[str] = mapped_column(String(9), default="#E0577A")
    # server_default too: migration 0001 seeds this row with a raw INSERT that predates the column.
    theme_key: Mapped[str] = mapped_column(String(32), default=DEFAULT_THEME_KEY, server_default=DEFAULT_THEME_KEY)
    custom_primary: Mapped[str | None] = mapped_column(String(9), nullable=True)
    custom_accent: Mapped[str | None] = mapped_column(String(9), nullable=True)
    whatsapp_url: Mapped[str] = mapped_column(String(500), default="")
    # SPEC §10: late after the first 15 minutes; the join button opens 10 minutes before (0020).
    late_threshold_minutes: Mapped[int] = mapped_column(Integer, default=15, server_default="15")
    violation_limit: Mapped[int] = mapped_column(Integer, default=2)
    join_open_minutes_before: Mapped[int] = mapped_column(Integer, default=10, server_default="10")
    exam_submit_grace_seconds: Mapped[int] = mapped_column(Integer, default=30)
    # SPEC §6.2: EST mock duration (to confirm with the teacher, §15) and the scaled score
    # correct × scaled_per_correct + scaled_base, capped at 800.
    est_mock_minutes: Mapped[int] = mapped_column(Integer, default=70, server_default="70")
    scaled_base: Mapped[int] = mapped_column(Integer, default=300, server_default="300")
    scaled_per_correct: Mapped[int] = mapped_column(Integer, default=10, server_default="10")
    # SPEC §4: points needed for each Miss Soad sticker, editable in Settings.
    sticker_thresholds: Mapped[list[int]] = mapped_column(
        JSONB, default=lambda: list(DEFAULT_STICKER_THRESHOLDS), server_default=text("'[250, 500, 1000, 1500, 2000]'::jsonb"),
    )
    # SPEC §16 D10 / Phase R3: automatic points («النقط» on الإعدادات). 0 switches a source off.
    # The owner has not confirmed these numbers (QUESTIONS.md 1).
    points_live_on_time: Mapped[int] = mapped_column(Integer, default=20, server_default="20")
    points_live_late: Mapped[int] = mapped_column(Integer, default=10, server_default="10")
    points_live_absent: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    points_lesson_watch: Mapped[int] = mapped_column(Integer, default=20, server_default="20")
    points_quiz_max: Mapped[int] = mapped_column(Integer, default=50, server_default="50")
    points_mock_max: Mapped[int] = mapped_column(Integer, default=100, server_default="100")
    updated_at: Mapped[datetime | None] = mapped_column(nullable=True)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    academy: Mapped[Academy] = relationship(back_populates="settings")
    logo_file: Mapped["File | None"] = relationship(foreign_keys=[logo_file_id])
    updated_by_user: Mapped["User | None"] = relationship(foreign_keys=[updated_by])
