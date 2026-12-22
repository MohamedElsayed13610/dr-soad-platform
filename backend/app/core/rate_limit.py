"""Rate limiting (docs/dr-soad/SECURITY.md, P-SEC).

Fixed-window counters behind a small store interface, so the in-memory store (one backend process
today) can be swapped for Redis later without touching callers:

- `MemoryStore` evicts expired windows on a sweep and caps the number of keys (oldest first), so
  attacker-chosen keys (e.g. random login identifiers) can't grow memory without bound.
- `RateLimiter.hit()` raises `RateLimitedError` carrying `retry_after` (seconds), which the error
  handler sends as a `Retry-After` header with the 429.
- `rate_limit_middleware` applies a per-user and per-IP limit to every `/api/*` request, picked by
  category (read / write / upload / export / exam events / public / refresh). Route-level limits
  (login, change-password, autosave) stack on top for the sensitive endpoints.
"""

from __future__ import annotations

import math
import re
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Protocol

from app.core.config import settings
from app.core.errors import RateLimitedError


class RateLimitStore(Protocol):
    def hit(self, key: str, window_seconds: float, now: float) -> tuple[int, float]:
        """Counts one hit for `key`; returns (hits in the current window, seconds until it resets)."""

    def peek(self, key: str, now: float) -> tuple[int, float]:
        """(hits in the current window, seconds until it resets) without counting one."""

    def reset(self, key: str) -> None: ...

    def clear(self) -> None: ...


class MemoryStore:
    """Process-local store. Thread-safe; bounded by `max_keys` and swept every `sweep_every` seconds."""

    def __init__(self, max_keys: int = 50_000, sweep_every: float = 30.0) -> None:
        # key -> [window_start, window_seconds, count]
        self._buckets: OrderedDict[str, list[float]] = OrderedDict()
        self._lock = threading.Lock()
        self._max_keys = max_keys
        self._sweep_every = sweep_every
        self._last_sweep: float | None = None  # set by the first hit's (empty) sweep

    def __len__(self) -> int:
        return len(self._buckets)

    def _sweep(self, now: float) -> None:
        expired = [k for k, (start, window, _) in self._buckets.items() if now - start >= window]
        for key in expired:
            del self._buckets[key]
        while len(self._buckets) > self._max_keys:
            self._buckets.popitem(last=False)
        self._last_sweep = now

    def hit(self, key: str, window_seconds: float, now: float) -> tuple[int, float]:
        with self._lock:
            if self._last_sweep is None or now - self._last_sweep >= self._sweep_every or len(self._buckets) >= self._max_keys:
                self._sweep(now)
            bucket = self._buckets.get(key)
            if bucket is None or now - bucket[0] >= bucket[1]:
                bucket = [now, window_seconds, 0]
                self._buckets[key] = bucket
            bucket[2] += 1
            self._buckets.move_to_end(key)
            while len(self._buckets) > self._max_keys:
                self._buckets.popitem(last=False)  # least recently hit first
            return int(bucket[2]), max(0.0, bucket[0] + bucket[1] - now)

    def peek(self, key: str, now: float) -> tuple[int, float]:
        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None or now - bucket[0] >= bucket[1]:
                return 0, 0.0
            return int(bucket[2]), max(0.0, bucket[0] + bucket[1] - now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._buckets.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._buckets.clear()


class RateLimiter:
    def __init__(self, store: RateLimitStore | None = None) -> None:
        self.store: RateLimitStore = store or MemoryStore()

    @property
    def enabled(self) -> bool:
        return settings.rate_limit_enabled

    def hit(self, key: str, limit: int, window_seconds: float) -> None:
        if not self.enabled:
            return
        count, reset_in = self.store.hit(key, window_seconds, time.monotonic())
        if count > limit:
            raise RateLimitedError(retry_after=max(1, math.ceil(reset_in)))

    def check_blocked(self, key: str, limit: int, **error: str) -> None:
        """Raises RateLimitedError if `key` already used its `limit` in the current window, without
        counting a hit (used for failure counters that are only hit on failure)."""
        if not self.enabled:
            return
        count, reset_in = self.store.peek(key, time.monotonic())
        if count >= limit:
            raise RateLimitedError(retry_after=max(1, math.ceil(reset_in)), **error)

    def count(self, key: str, window_seconds: float) -> None:
        """Counts a hit without ever raising (the caller checks with check_blocked)."""
        if self.enabled:
            self.store.hit(key, window_seconds, time.monotonic())

    def reset(self, key: str) -> None:
        self.store.reset(key)

    def clear(self) -> None:
        self.store.clear()


rate_limiter = RateLimiter()

# ------------------------------------------------------------------ route-level limits ----
# (limit, window seconds)
LOGIN_PER_IDENTIFIER = (5, 60.0)
LOGIN_PER_IP = (20, 60.0)
# Failed logins per (identifier, IP): after this many in the window that pair is locked out for the
# rest of it, without locking the account for everyone else (SECURITY.md B2).
LOGIN_FAILURES_PER_IDENTIFIER_IP = (5, 15 * 60.0)
CHANGE_PASSWORD_PER_USER = (5, 15 * 60.0)
AUTOSAVE_PER_ATTEMPT = (2, 1.0)
# «أخطائي» review quizzes a student can build per hour (each one writes an exam and its questions).
PRACTICE_PER_USER = (20, 3600.0)
# Lesson watch heartbeats (one per 10 s while playing, plus play / pause / end; a few tabs).
WATCH_PER_USER = (30, 60.0)
# Player sources for Zoom recordings (one per lesson opened, again when one expires).
PLAYBACK_PER_USER = (30, 60.0)
# Admin calls that reach Zoom's API (picker, link matching, connection test).
ZOOM_ADMIN_PER_USER = (30, 60.0)


# --------------------------------------------------------------- per-request policy ----

@dataclass(frozen=True)
class Policy:
    name: str
    per_user: tuple[int, float] | None
    per_ip: tuple[int, float]


POLICIES: dict[str, Policy] = {
    "public": Policy("public", None, (120, 60.0)),
    "refresh": Policy("refresh", None, (30, 60.0)),
    "read": Policy("read", (600, 60.0), (1200, 60.0)),
    "write": Policy("write", (120, 60.0), (240, 60.0)),
    "exam": Policy("exam", (90, 60.0), (300, 60.0)),
    "upload": Policy("upload", (30, 60.0), (60, 60.0)),
    "export": Policy("export", (10, 60.0), (30, 60.0)),
}

_EXPORT_RE = re.compile(r"(\.xlsx|\.pdf|/export\b)")
_UPLOAD_RE = re.compile(r"(/admin/files$|/question-images$|/import/preview$|/import/commit$)")
_EXAM_RE = re.compile(r"/me/(attempts/\d+/(answers|events|submit)|exams/\d+/start)$")


def classify(method: str, path: str) -> Policy:
    """Which per-request policy applies. `path` is the URL path (with the /api/v1 prefix)."""
    if "/public/" in path or path.endswith("/health"):
        return POLICIES["public"]
    if path.endswith("/auth/refresh"):
        return POLICIES["refresh"]
    if _EXPORT_RE.search(path):
        return POLICIES["export"]
    if method in ("POST", "PUT", "PATCH", "DELETE"):
        if _UPLOAD_RE.search(path):
            return POLICIES["upload"]
        if _EXAM_RE.search(path):
            return POLICIES["exam"]
        return POLICIES["write"]
    return POLICIES["read"]


def check_request(method: str, path: str, user_id: str | None, ip: str) -> None:
    """Applies the request's policy to its user (when logged in) and its IP; raises RateLimitedError."""
    policy = classify(method, path)
    if user_id and policy.per_user:
        rate_limiter.hit(f"{policy.name}:u:{user_id}", *policy.per_user)
    rate_limiter.hit(f"{policy.name}:ip:{ip}", *policy.per_ip)
