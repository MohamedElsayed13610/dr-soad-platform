from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import HTTPException as StarletteHTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import router as v1_router
from app.core.config import settings
from app.core.errors import AppError, RateLimitedError, app_error_handler, error_response, http_exception_handler, validation_exception_handler
from app.core.rate_limit import check_request
from app.core.uploads import BodySizeLimitMiddleware
from app.services.admin_audit import audit_admin_request
from app.core.security import decode_access_token
from app.jobs import scheduler as jobs_scheduler


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Fails fast on an unsafe production config (Scope D #11) rather than serving traffic first —
    # see Settings.validate_for_production for exactly what's checked.
    if settings.is_production:
        settings.validate_for_production()
    # Scheduled jobs (ARCHITECTURE.md §8) — file_cleanup for now, more in later phases. Guarded by
    # a Postgres advisory lock per job, so this is safe even if Railway ever runs >1 instance.
    jobs_scheduler.start()
    yield
    jobs_scheduler.stop()


# The interactive API docs list every route and schema; they stay off in production (SECURITY.md).
app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None,
    openapi_url=None if settings.is_production else "/openapi.json",
)

app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(StarletteHTTPException, http_exception_handler)
# Overrides FastAPI's default {"detail": [...]} shape for body/query/path validation errors (e.g.
# StudentBulkAction.student_ids min_length=1 on an empty list) so it matches the same
# {"error": {...}} envelope as every other error (ARCHITECTURE.md §5).
app.add_exception_handler(RequestValidationError, validation_exception_handler)

# Mainly exercised in local dev (frontend dev server on a different port). In production the
# frontend proxies /api/* over Railway's private network, so there is no cross-origin request
# to begin with (docs/ARCHITECTURE.md §1) — this middleware is a safety net, not the primary defense.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Oversized bodies are refused before they are parsed (SECURITY.md B6). Added before the
# function middlewares below, so rate limits and security headers still wrap its 413.
app.add_middleware(BodySizeLimitMiddleware, prefix=settings.api_prefix)


def _request_user_id(request) -> str | None:
    """The logged-in user's id from the access cookie, without a DB round trip (rate-limit key only;
    real authentication still happens in api/deps.py)."""
    token = request.cookies.get("access_token")
    if not token:
        return None
    try:
        return str(decode_access_token(token)["sub"])
    except Exception:  # noqa: BLE001 — an invalid token just means "anonymous" here
        return None


@app.middleware("http")
async def admin_audit(request, call_next):
    """Every successful admin write/export not already audited by its route (SECURITY.md B11)."""
    response = await call_next(request)
    await audit_admin_request(request, response.status_code)
    return response


@app.middleware("http")
async def rate_limit(request, call_next):
    """Per-user and per-IP limits on every API request (app/core/rate_limit.py). The client IP is
    the socket peer, which uvicorn already resolved from X-Forwarded-For set by the trusted proxy."""
    if request.url.path.startswith(settings.api_prefix) and request.method != "OPTIONS":
        ip = request.client.host if request.client else "unknown"
        try:
            check_request(request.method, request.url.path, _request_user_id(request), ip)
        except RateLimitedError as exc:
            return error_response(exc)
    return await call_next(request)


# A JSON API never needs to be framed, run scripts or load anything (SECURITY.md A5).
_API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    if request.url.path.startswith(settings.api_prefix):
        response.headers["Content-Security-Policy"] = _API_CSP
        # Personal data must not sit in shared/browser caches unless a route opted in (public branding).
        response.headers.setdefault("Cache-Control", "no-store")
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload"
    return response


app.include_router(v1_router, prefix=settings.api_prefix)


@app.get("/")
def root() -> dict:
    return {"message": "Dr. Soad Hassan Platform API", "docs": "/docs"}
