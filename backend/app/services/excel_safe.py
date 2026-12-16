"""Formula-injection-safe Excel output (docs/dr-soad/SECURITY.md A4).

Student names, notes and titles are typed by people. Saved as-is, a cell starting with `=`, `+`,
`-` or `@` becomes a live formula in Excel (or in a CSV re-saved from it), which can leak data or
run commands through DDE. Every export saves through `save_workbook`, which stores all text as text
and puts a `'` in front of text that starts with one of those characters, as OWASP recommends.
Plain numbers and phone numbers ("-5", "+20 100 123 4567") are left alone.
"""

from __future__ import annotations

import re
from typing import IO

from openpyxl import Workbook

_DANGEROUS_FIRST = ("=", "+", "-", "@", "\t", "\r", "\n")
_PLAIN_NUMBER = re.compile(r"^[+-]?[\d\s().,/]+$")


def escape_cell_text(value: str) -> str:
    if value and value[0] in _DANGEROUS_FIRST and not _PLAIN_NUMBER.match(value):
        return "'" + value
    return value


def sanitize_workbook(wb: Workbook) -> None:
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                if isinstance(cell.value, str):
                    cell.value = escape_cell_text(cell.value)
                    cell.data_type = "s"  # never a formula, whatever openpyxl inferred


def save_workbook(wb: Workbook, target: IO[bytes]) -> None:
    sanitize_workbook(wb)
    wb.save(target)
