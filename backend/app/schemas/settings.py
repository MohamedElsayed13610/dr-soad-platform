"""Phase 9: admin settings -- academy branding/config, admin accounts, audit log, backup status."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.schemas.common import HttpUrlStr

from app.core.stickers import valid_thresholds
from app.core.themes import CUSTOM_THEME_KEY, HEX_COLOR, THEME_KEYS


class AcademySettingsOut(BaseModel):
    display_name: str
    logo_url: str | None
    primary_color: str
    accent_color: str
    theme_key: str
    custom_primary: str | None
    custom_accent: str | None
    whatsapp_url: str
    late_threshold_minutes: int
    violation_limit: int
    join_open_minutes_before: int
    exam_submit_grace_seconds: int
    sticker_thresholds: list[int]
    est_mock_minutes: int = 70
    scaled_base: int = 300
    scaled_per_correct: int = 10
    # SPEC §16 D10: automatic points («النقط»); 0 switches a source off.
    points_live_on_time: int = 20
    points_live_late: int = 10
    points_live_absent: int = 0
    points_lesson_watch: int = 20
    points_quiz_max: int = 50
    points_mock_max: int = 100
    updated_at: datetime | None
    updated_by_name: str | None
    reference_sheet_url: str | None = None


class AcademySettingsUpdate(BaseModel):
    # Colours and logo moved to AppearanceUpdate (PUT /admin/settings/appearance, SPEC §2).
    display_name: str | None = Field(default=None, min_length=1, max_length=180)
    whatsapp_url: HttpUrlStr | None = Field(default=None, max_length=500)
    late_threshold_minutes: int | None = Field(default=None, ge=0, le=120)
    violation_limit: int | None = Field(default=None, ge=1, le=20)
    join_open_minutes_before: int | None = Field(default=None, ge=0, le=180)
    exam_submit_grace_seconds: int | None = Field(default=None, ge=0, le=600)
    # SPEC §6.2: mock duration and scaled score (correct × per_correct + base, max 800).
    est_mock_minutes: int | None = Field(default=None, ge=10, le=300)
    scaled_base: int | None = Field(default=None, ge=0, le=790)
    scaled_per_correct: int | None = Field(default=None, ge=1, le=100)
    # SPEC §4: points for the five Miss Soad stickers, strictly increasing.
    sticker_thresholds: list[int] | None = None
    # SPEC §6.3: an uploaded question_image file; omit to keep, null to remove.
    reference_sheet_file_id: str | None = Field(default=None, max_length=36)
    # SPEC §16 D10 «النقط». Absence can only take points away (or nothing).
    points_live_on_time: int | None = Field(default=None, ge=0, le=1000)
    points_live_late: int | None = Field(default=None, ge=0, le=1000)
    points_live_absent: int | None = Field(default=None, ge=-1000, le=0)
    points_lesson_watch: int | None = Field(default=None, ge=0, le=1000)
    points_quiz_max: int | None = Field(default=None, ge=0, le=1000)
    points_mock_max: int | None = Field(default=None, ge=0, le=1000)

    @field_validator("sticker_thresholds")
    @classmethod
    def _thresholds(cls, value: list[int] | None) -> list[int] | None:
        if value is not None and not valid_thresholds(value):
            raise ValueError("خمس أرقام موجبة، كل رقم أكبر من اللي قبله")
        return value


class AppearanceUpdate(BaseModel):
    """PUT /admin/settings/appearance -- primary admin only (SPEC §2). Sends the whole state of
    the Appearance page. logo_file_id: omit to keep the current logo, null to remove it."""

    theme_key: str
    custom_primary: str | None = None
    custom_accent: str | None = None
    logo_file_id: str | None = None

    @field_validator("theme_key")
    @classmethod
    def _known_theme(cls, value: str) -> str:
        if value not in THEME_KEYS:
            raise ValueError("unknown theme")
        return value

    @field_validator("custom_primary", "custom_accent")
    @classmethod
    def _hex(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not HEX_COLOR.match(value):
            raise ValueError("colour must look like #RRGGBB")
        return value.upper()

    @model_validator(mode="after")
    def _custom_needs_both(self) -> "AppearanceUpdate":
        if self.theme_key == CUSTOM_THEME_KEY and not (self.custom_primary and self.custom_accent):
            raise ValueError("custom theme needs custom_primary and custom_accent")
        return self


class AdminAccountOut(BaseModel):
    id: int
    full_name: str
    email: str | None
    title: str | None
    is_active: bool
    is_primary: bool
    last_login_at: datetime | None
    created_at: datetime


class AdminAccountCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    title: str | None = Field(default=None, max_length=120)
    # Required, chosen by the primary admin -- never auto-generated (Scope A: "Do not generate a
    # password automatically").
    password: str = Field(min_length=8, max_length=128)


class AdminAccountUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    title: str | None = Field(default=None, max_length=120)
    is_active: bool | None = None


class AdminResetPasswordRequest(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)


class AuditLogRow(BaseModel):
    id: int
    actor_label: str
    action: str
    entity_type: str
    entity_id: str
    summary: dict
    ip: str
    created_at: datetime


# No BackupStatusOut / backup API here on purpose (Scope E): backup status is technical-operator
# infrastructure, never surfaced to the academy admin through the app.
