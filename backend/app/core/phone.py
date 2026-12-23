"""Phone numbers (SPEC §11): the same rules as `normalizeEgyptPhone` in frontend/src/lib/whatsapp.ts,
so a parent logs in with the number the add-student form saved, written any common way."""
from __future__ import annotations

import re

_SEPARATORS = re.compile(r"[\s\-()+.\u200e\u200f\u202a-\u202e\u2066-\u2069]")
# Arabic-Indic (٠١٢…) and Persian (۰۱۲…) digits, as a phone keyboard in Arabic types them.
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


def normalize_phone(raw: str | None) -> str | None:
    """One form for comparing and storing (`201xxxxxxxxx` for an Egyptian mobile), however it was
    typed: Arabic digits → Latin; spaces, dashes, brackets, dots, `+`, direction marks and a leading
    `00` removed; `01xxxxxxxxx` and `1xxxxxxxxx` (the 0 left out) → `201…`. Anything that isn't
    8–15 digits afterwards → None. (Phase R4.2 writes the same rule as "+20 / 0020 → 0"; this is
    the same number in the international form the WhatsApp links use.)"""
    if not raw:
        return None
    digits = _SEPARATORS.sub("", raw.translate(_DIGITS))
    if digits.startswith("00"):
        digits = digits[2:]
    if not re.fullmatch(r"\d{8,15}", digits):
        return None
    if re.fullmatch(r"01\d{9}", digits):
        return f"2{digits}"
    if re.fullmatch(r"1[0125]\d{8}", digits):
        return f"20{digits}"
    return digits
