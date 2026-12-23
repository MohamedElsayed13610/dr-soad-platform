"""PHASE-R R6: the student's own file (`/profile`), one request."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class MyProfileOut(BaseModel):
    full_name: str
    student_code: str | None
    phone: str
    address: str | None
    # Read-only here: the admin changes it (it is also the parent portal's key, R4).
    guardian_phone: str
    group_name: str | None
    group_color: int | None
    stage_label: str | None  # "EST · بيزكس"
    subscription_status: Literal["active", "pending", "expired", "suspended"]
    subscription_expires_at: datetime | None
