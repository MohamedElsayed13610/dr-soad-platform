"""Score thresholds and status colours used by every analytics screen (docs/dr-soad/SPEC.md §2).

The one place these numbers live on the backend; frontend/src/lib/thresholds.ts mirrors them.
Status colours never follow the theme, so their meaning never changes.
"""

from __future__ import annotations

from typing import Literal

MASTERED_MIN_PERCENT = 80  # >= 80 -> Mastered (green)
NEEDS_WORK_MIN_PERCENT = 50  # 50-79 -> Needs work (amber); < 50 -> Needs improvement (red)
BEST_TOPIC_MIN_PERCENT = 60  # result page: best topics >= 60, worst topics < 60

LessonLevel = Literal["mastered", "needs_work", "needs_improvement"]

STATUS_COLORS: dict[LessonLevel, dict[str, str]] = {
    "mastered": {"solid": "#2FB572", "soft": "#E6F5EC", "text": "#17663C"},
    "needs_work": {"solid": "#E9A23B", "soft": "#FFF5E0", "text": "#8A5A00"},
    "needs_improvement": {"solid": "#E5534B", "soft": "#FDEDEB", "text": "#9B2C22"},
}


def lesson_level(percent: float) -> LessonLevel:
    if percent >= MASTERED_MIN_PERCENT:
        return "mastered"
    if percent >= NEEDS_WORK_MIN_PERCENT:
        return "needs_work"
    return "needs_improvement"


def is_best_topic(percent: float) -> bool:
    return percent >= BEST_TOPIC_MIN_PERCENT
