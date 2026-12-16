"""Request-size limits (docs/dr-soad/SECURITY.md B6).

- `BodySizeLimitMiddleware` refuses a request body bigger than its route allows with 413, before
  the multipart/JSON parser reads it: from Content-Length when sent, and by counting chunks when not.
- `read_capped()` reads an UploadFile in chunks and stops at the purpose's limit, instead of
  `await file.read()` pulling the whole file into memory first.
"""

from __future__ import annotations

import re

from fastapi import UploadFile
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.errors import AppError, ValidationAppError, error_response

MB = 1024 * 1024

# (path pattern, max body bytes); first match wins. Sizes leave room for multipart overhead.
BODY_LIMITS: list[tuple[re.Pattern[str], int]] = [
    (re.compile(r"/admin/files$"), 21 * MB),            # material PDFs up to 20 MB
    (re.compile(r"/question-images$"), 9 * MB),        # up to 10 images × 800 KB
    (re.compile(r"/students/import/preview$"), 3 * MB),  # Excel/CSV up to 2 MB
]
DEFAULT_BODY_LIMIT = 2 * MB  # JSON bodies (the biggest is an import commit of 2,000 rows)


def body_limit_for(path: str) -> int:
    for pattern, limit in BODY_LIMITS:
        if pattern.search(path):
            return limit
    return DEFAULT_BODY_LIMIT


class PayloadTooLargeError(AppError):
    def __init__(self, limit: int) -> None:
        super().__init__(413, "PAYLOAD_TOO_LARGE", f"حجم الطلب أكبر من المسموح ({limit // MB} ميجابايت)")


class _BodyTooLarge(Exception):
    pass


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, prefix: str) -> None:
        self.app = app
        self.prefix = prefix

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith(self.prefix):
            await self.app(scope, receive, send)
            return
        limit = body_limit_for(scope["path"])
        declared = dict(scope.get("headers") or []).get(b"content-length")
        if declared is not None and declared.isdigit() and int(declared) > limit:
            await error_response(PayloadTooLargeError(limit))(scope, receive, send)
            return

        received = 0
        response_started = False

        async def counting_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise _BodyTooLarge()
            return message

        async def tracking_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, counting_receive, tracking_send)
        except _BodyTooLarge:
            if not response_started:
                await error_response(PayloadTooLargeError(limit))(scope, receive, send)


async def read_capped(file: UploadFile, max_bytes: int) -> bytes:
    """Reads at most `max_bytes` (+1 to detect overflow) in 64 KB chunks."""
    chunks: list[bytes] = []
    total = 0
    while chunk := await file.read(64 * 1024):
        total += len(chunk)
        if total > max_bytes:
            raise ValidationAppError(code="FILE_TOO_LARGE", message=f"حجم الملف أكبر من الحد المسموح ({max_bytes // 1024} كيلوبايت)")
        chunks.append(chunk)
    return b"".join(chunks)
