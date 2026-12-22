from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class PointEventOut(BaseModel):
    """One line of «نقطي جت منين» (services/points.py)."""

    id: int
    kind: Literal["live_attend", "lesson_first_watch", "exam_first_attempt", "manual_adjust"]
    label: str  # Egyptian Arabic: «حضرت الحصة», «شفت الدرس», «حليت الكويز», «زيادة من د. سعاد»…
    title: str | None  # the session / lesson / exam it came from (LTR when Latin)
    points: int  # negative for a deduction
    created_at: datetime
