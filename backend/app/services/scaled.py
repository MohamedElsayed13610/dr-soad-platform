"""SPEC §6.2 scaled score: correct × per_correct + base, capped at 800. Base and multiplier live in
settings (Admin → الإعدادات → الامتحانات); the report and «تحليلاتي» both read them here."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.academy import AcademySettings

SCALED_MAX = 800


@dataclass(frozen=True)
class Scale:
    base: int = 300
    per_correct: int = 10
    max: int = SCALED_MAX

    def score(self, correct: int) -> int:
        return min(self.max, self.base + correct * self.per_correct)


def load_scale(db: Session, academy_id: int) -> Scale:
    row = db.execute(
        select(AcademySettings.scaled_base, AcademySettings.scaled_per_correct).where(AcademySettings.academy_id == academy_id)
    ).first()
    return Scale(base=row[0], per_correct=row[1]) if row else Scale()
