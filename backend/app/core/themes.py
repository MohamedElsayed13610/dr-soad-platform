"""Theme presets for the Appearance settings (docs/dr-soad/SPEC.md §2, design Admin-Appearance).

Mirrored in frontend/src/lib/themes.ts -- keep the two in step. A preset is only colour: status
colours (Mastered / Needs work / Needs improvement) never change with the theme, see
app/core/thresholds.py.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")

DEFAULT_DISPLAY_NAME = "Dr. Soad Hassan"
DEFAULT_THEME_KEY = "plum_rose"
CUSTOM_THEME_KEY = "custom"


@dataclass(frozen=True)
class ThemePreset:
    key: str
    bg: str  # main dark colour (hero, sidebar, primary buttons)
    accent: str
    page: str  # page background


THEME_PRESETS: dict[str, ThemePreset] = {
    p.key: p
    for p in (
        ThemePreset("plum_rose", "#3A1240", "#E0577A", "#FFF8F5"),
        ThemePreset("plum_lime", "#3A1240", "#D7F171", "#FBFAF4"),
        ThemePreset("plum_sky", "#3A1240", "#9AD8F5", "#F7FBFD"),
        ThemePreset("graphite_magenta", "#1F1A24", "#FF4F9A", "#F7F5F8"),
        ThemePreset("mauve_olive", "#5B3A5E", "#A8C3A0", "#FAF8F3"),
        ThemePreset("lilac_milk", "#2D1846", "#9B7BE0", "#F3EEFB"),
        ThemePreset("peach_plum", "#3A1240", "#FF8F6B", "#FFF0E8"),
    )
}

THEME_KEYS: tuple[str, ...] = (*THEME_PRESETS.keys(), CUSTOM_THEME_KEY)

CUSTOM_PAGE = "#FBF8F8"


def resolve_theme_colors(theme_key: str, custom_primary: str | None, custom_accent: str | None) -> tuple[str, str]:
    """(primary, accent) for a theme -- what academy_settings.primary_color/accent_color hold so
    older readers of those two columns (PDF reports, Excel headers) keep working (SPEC §2)."""
    if theme_key == CUSTOM_THEME_KEY:
        if not custom_primary or not custom_accent:
            raise ValueError("custom theme needs custom_primary and custom_accent")
        return custom_primary, custom_accent
    preset = THEME_PRESETS[theme_key]
    return preset.bg, preset.accent
