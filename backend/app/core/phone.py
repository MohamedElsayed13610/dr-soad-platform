"""Phone numbers (SPEC §11): the same rules as `normalizeEgyptPhone` in frontend/src/lib/whatsapp.ts,
so a parent logs in with the number the add-student form saved, written any common way."""
from __future__ import annotations

import re

_SEPARATORS = re.compile(r"[\s\-()+.]")


def normalize_phone(raw: str | None) -> str | None:
    """`01xxxxxxxxx` → `201xxxxxxxxx`; spaces, dashes, brackets, dots, `+` and a leading `00`
    removed; anything that isn't 8–15 digits afterwards → None."""
    if not raw:
        return None
    digits = _SEPARATORS.sub("", raw)
    if digits.startswith("00"):
        digits = digits[2:]
    if not re.fullmatch(r"\d{8,15}", digits):
        return None
    if re.fullmatch(r"01\d{9}", digits):
        return f"2{digits}"
    return digits
