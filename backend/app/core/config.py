from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Dr. Soad Hassan Platform API"
    api_prefix: str = "/api/v1"
    environment: str = "development"

    database_url: str = "postgresql+psycopg://drsoad:drsoad@localhost:5432/drsoad"

    secret_key: str = "dev-only-change-this-secret-key-please-replace"
    access_token_expire_minutes: int = 15
    student_refresh_token_days: int = 30
    admin_refresh_token_hours: int = 12

    initial_admin_email: str = ""
    initial_admin_password: str = ""

    frontend_url: str = "http://localhost:3000"
    public_domain: str = ""

    r2_endpoint_url: str = ""
    r2_public_endpoint_url: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket_files: str = "drsoad-files"
    r2_bucket_backups: str = "drsoad-backups"
    r2_region: str = "auto"

    # Backup destination (Scope E #4: "external storage separate from the VPS") -- deliberately a
    # distinct endpoint/credentials/bucket from the r2_* settings above, which back the live files
    # bucket. Left empty falls back to the r2_* settings, which is fine for local dev/test (one
    # bundled MinIO for everything) but validate_for_production() below requires it actually be
    # configured, and configured as a genuinely different endpoint, in production.
    backup_r2_endpoint_url: str = ""
    backup_r2_access_key_id: str = ""
    backup_r2_secret_access_key: str = ""
    backup_r2_bucket: str = ""
    backup_r2_region: str = "auto"

    seed_dev_data: bool = False

    # Lesson video (services/video.py). Bunny Stream library → Security → "Embed view token
    # authentication" key; empty = unsigned embeds (only play if token auth is off).
    bunny_stream_token_key: str = ""
    video_token_ttl_seconds: int = 3 * 3600

    # Zoom cloud recordings played in the lesson page (services/zoom.py, api/v1/zoom_stream.py):
    # a Server-to-Server OAuth app on the teacher's account with read access to cloud recordings.
    # Environment only (never the database or git); empty = Zoom not connected.
    zoom_account_id: str = ""
    zoom_client_id: str = ""
    zoom_client_secret: str = ""
    zoom_api_base: str = "https://api.zoom.us/v2"
    zoom_oauth_url: str = "https://zoom.us/oauth/token"
    zoom_timeout_seconds: float = 20.0
    # How far back a pasted Zoom share link is looked for among the cloud recordings.
    zoom_match_months: int = 12
    # The streaming endpoint carries every viewer's video through this server (docs/DEPLOYMENT.md).
    zoom_stream_max_total: int = 40
    zoom_stream_max_per_user: int = 2
    zoom_stream_token_hours: int = 6

    @property
    def zoom_configured(self) -> bool:
        return bool(self.zoom_account_id and self.zoom_client_id and self.zoom_client_secret)

    # P-SEC: per-user/per-IP request limits (app/core/rate_limit.py). Only the benchmark turns them off.
    rate_limit_enabled: bool = True
    # Extra origins allowed to send unsafe (state-changing) requests, comma-separated, besides
    # frontend_url and https://public_domain. Requests without an Origin header are not blocked
    # (same-origin fetches from older browsers, server-side calls); the CSRF token still applies.
    extra_allowed_origins: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def allowed_origins(self) -> set[str]:
        origins = {self.frontend_url.rstrip("/")}
        if self.public_domain:
            origins.add(f"https://{self.public_domain.strip().rstrip('/')}")
        origins.update(o.strip().rstrip("/") for o in self.extra_allowed_origins.split(",") if o.strip())
        return {o for o in origins if o}

    @property
    def cors_origins(self) -> list[str]:
        # The frontend proxies /api/* over Railway's private network in production (see
        # docs/ARCHITECTURE.md §1), so this is really only exercised in local dev where the
        # frontend dev server and backend run on different ports.
        return [self.frontend_url]

    def validate_for_production(self) -> None:
        """Fails fast and loudly on container startup rather than serving traffic with an unsafe
        or half-configured production setup (Scope D #11/#12) — a missing/placeholder secret or
        credential is a deploy-time mistake, not something that should surface later as a subtle
        runtime bug (e.g. every session invalidated on restart, or uploads silently failing)."""
        problems: list[str] = []

        if len(self.secret_key) < 32 or self.secret_key == "dev-only-change-this-secret-key-please-replace":
            problems.append("SECRET_KEY must be a real random value (32+ chars) — generate with: python -c \"import secrets; print(secrets.token_urlsafe(64))\"")
        if "drsoad:drsoad@" in self.database_url:
            problems.append("DATABASE_URL still uses the dev-default drsoad:drsoad credentials — set a real database user/password")
        if not self.frontend_url.startswith("https://"):
            problems.append("FRONTEND_URL must be an https:// URL in production (secure cookies and CORS depend on it)")
        if not self.r2_endpoint_url or not self.r2_access_key_id or not self.r2_secret_access_key:
            problems.append("R2_ENDPOINT_URL / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY must all be set — file uploads need object storage")
        if not self.backup_r2_endpoint_url or not self.backup_r2_access_key_id or not self.backup_r2_secret_access_key or not self.backup_r2_bucket:
            problems.append("BACKUP_R2_* must all be set to a genuinely separate destination — backups must not live only on/alongside the VPS's own storage")
        elif self.backup_r2_endpoint_url == self.r2_endpoint_url:
            problems.append("BACKUP_R2_ENDPOINT_URL must be different from R2_ENDPOINT_URL — backups need storage separate from the live files bucket")
        if self.seed_dev_data:
            problems.append("SEED_DEV_DATA must be false in production — it would try to insert demo accounts/data")

        if problems:
            bullet_list = "\n".join(f"  - {p}" for p in problems)
            raise RuntimeError(f"Refusing to start with ENVIRONMENT=production and an unsafe configuration:\n{bullet_list}")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
