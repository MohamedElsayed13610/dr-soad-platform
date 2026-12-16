"""Miss Soad stickers (docs/dr-soad/SPEC.md §4): unlocked by a student's points in their group.

The names are fixed; the thresholds live in academy_settings.sticker_thresholds (editable in
Settings), with these defaults. frontend/src/lib/stickers.ts holds the colours and tilt per sticker.
"""

from __future__ import annotations

STICKER_NAMES: tuple[str, ...] = ("برافو", "شاطر", "عاش يا بطل", "خد قلبي", "أسطورة الماث")
DEFAULT_STICKER_THRESHOLDS: tuple[int, ...] = (250, 500, 1000, 1500, 2000)
MAX_STICKER_POINTS = 1_000_000


def valid_thresholds(values: list[int]) -> bool:
    """Five strictly increasing positive numbers, one per sticker."""
    return (
        len(values) == len(STICKER_NAMES)
        and all(0 < v <= MAX_STICKER_POINTS for v in values)
        and all(a < b for a, b in zip(values, values[1:]))
    )


def thresholds_or_default(values: list[int] | None) -> list[int]:
    return list(values) if values and valid_thresholds(list(values)) else list(DEFAULT_STICKER_THRESHOLDS)
