from __future__ import annotations

from typing import Annotated, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, Field

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class PaginationParams(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=25, ge=1, le=100)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


def _http_url(value: str | None) -> str | None:
    """Only http(s) links with a host may be stored (SECURITY.md B5): a `javascript:` or `data:`
    link saved as a recording/material/join/WhatsApp URL would run when a student clicks it."""
    if value is None:
        return None
    value = value.strip()
    if value == "":
        return value
    from urllib.parse import urlsplit

    try:
        parts = urlsplit(value)
    except ValueError:
        parts = None
    if parts is None or parts.scheme.lower() not in ("http", "https") or not parts.hostname:
        raise ValueError("الرابط لازم يبدأ بـ https:// ويكون رابط صحيح")
    return value


# A URL field that only accepts http(s) links (empty string allowed: it clears the field).
HttpUrlStr = Annotated[str, AfterValidator(_http_url)]
