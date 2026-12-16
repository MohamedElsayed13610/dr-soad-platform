"""P0: Dr. Soad branding -- theme presets, PUT /admin/settings/appearance (primary admin only),
theme fields on /public/branding, the 0008 migration, and the shared score thresholds."""

from alembic import command as alembic_command
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.search import normalize_search_text
from app.core.security import hash_password
from app.core.themes import CUSTOM_THEME_KEY, DEFAULT_THEME_KEY, THEME_KEYS, THEME_PRESETS, resolve_theme_colors
from app.core.thresholds import BEST_TOPIC_MIN_PERCENT, is_best_topic, lesson_level
from app.db.scope import get_default_academy_id
from app.main import app as fastapi_app
from app.models.identity import AdminProfile, StudentProfile, SubscriptionStatus, User, UserRole

from tests.images import FAKE_PNG  # noqa: E402 — real image bytes (uploads are re-encoded)
FAKE_PDF = b"%PDF-1.4\n" + b"\x00" * 32 + b"\n%%EOF"  # a PDF must end with %%EOF (P-SEC upload check)
APPEARANCE = "/api/v1/admin/settings/appearance"


def _authed(identifier, password):
    from tests.conftest import AuthedClient

    test_client = TestClient(fastapi_app)
    response = test_client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert response.status_code == 200, response.text
    return AuthedClient(test_client)


def _assistant_client(db_session):
    academy_id = get_default_academy_id(db_session)
    user = User(
        academy_id=academy_id, role=UserRole.admin, full_name="Assistant", full_name_search=normalize_search_text("Assistant"),
        email="assistant@drsoad.dev", password_hash=hash_password("Assistant123!"),
    )
    db_session.add(user)
    db_session.flush()
    db_session.add(AdminProfile(user_id=user.id, is_primary=False))
    db_session.commit()
    return _authed("assistant@drsoad.dev", "Assistant123!")


def _student_client(db_session):
    academy_id = get_default_academy_id(db_session)
    user = User(
        academy_id=academy_id, role=UserRole.student, full_name="S", full_name_search=normalize_search_text("S"),
        student_code="DS-090001", password_hash=hash_password("Whatever123!"),
    )
    db_session.add(user)
    db_session.flush()
    db_session.add(StudentProfile(user_id=user.id, subscription_status=SubscriptionStatus.active))
    db_session.commit()
    return _authed("DS-090001", "Whatever123!")


# ------------------------------------------------------------------------------------ defaults ----

def test_public_branding_defaults_to_dr_soad_plum_rose(client):
    body = client.get("/api/v1/public/branding").json()
    assert body["display_name"] == "Dr. Soad Hassan"
    assert body["theme_key"] == DEFAULT_THEME_KEY == "plum_rose"
    assert body["primary_color"].upper() == "#3A1240"
    assert body["accent_color"].upper() == "#E0577A"
    assert body["custom_primary"] is None and body["custom_accent"] is None


def test_admin_settings_exposes_theme(admin_client):
    body = admin_client.get("/api/v1/admin/settings").json()
    assert body["display_name"] == "Dr. Soad Hassan"
    assert body["theme_key"] == "plum_rose"


def test_presets_match_the_spec_table():
    assert THEME_KEYS == (
        "plum_rose", "plum_lime", "plum_sky", "graphite_magenta", "mauve_olive", "lilac_milk", "peach_plum", "custom",
    )
    assert (THEME_PRESETS["graphite_magenta"].bg, THEME_PRESETS["graphite_magenta"].accent) == ("#1F1A24", "#FF4F9A")
    assert resolve_theme_colors("lilac_milk", None, None) == ("#2D1846", "#9B7BE0")
    assert resolve_theme_colors(CUSTOM_THEME_KEY, "#111111", "#222222") == ("#111111", "#222222")


# ----------------------------------------------------------------------------- primary admin ----

def test_primary_admin_applies_a_preset_everywhere(admin_client, client):
    response = admin_client.put(APPEARANCE, json={"theme_key": "plum_lime"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["theme_key"] == "plum_lime"
    # primary_color/accent_color follow the theme so older readers keep working (SPEC §2)
    assert (body["primary_color"], body["accent_color"]) == ("#3A1240", "#D7F171")

    public = client.get("/api/v1/public/branding").json()
    assert public["theme_key"] == "plum_lime"
    assert public["accent_color"] == "#D7F171"

    log = admin_client.get("/api/v1/admin/audit-log?action=settings.appearance").json()
    assert log["total"] == 1
    assert log["items"][0]["summary"]["theme_key"] == "plum_lime"


def test_custom_theme_needs_two_hex_colours_and_is_kept_when_switching_back(admin_client):
    only_one = admin_client.put(APPEARANCE, json={"theme_key": "custom", "custom_primary": "#112233"})
    assert only_one.status_code == 422

    ok = admin_client.put(APPEARANCE, json={"theme_key": "custom", "custom_primary": "#112233", "custom_accent": "#aabbcc"})
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert (body["custom_primary"], body["custom_accent"]) == ("#112233", "#AABBCC")
    assert (body["primary_color"], body["accent_color"]) == ("#112233", "#AABBCC")

    preset = admin_client.put(APPEARANCE, json={"theme_key": "plum_sky"}).json()
    assert preset["accent_color"] == "#9AD8F5"
    assert (preset["custom_primary"], preset["custom_accent"]) == ("#112233", "#AABBCC")


def test_unknown_theme_and_bad_colours_are_rejected(admin_client):
    assert admin_client.put(APPEARANCE, json={"theme_key": "neon"}).status_code == 422
    bad = admin_client.put(APPEARANCE, json={"theme_key": "custom", "custom_primary": "red", "custom_accent": "#aabbcc"})
    assert bad.status_code == 422
    short = admin_client.put(APPEARANCE, json={"theme_key": "custom", "custom_primary": "#abc", "custom_accent": "#aabbcc"})
    assert short.status_code == 422
    # nothing was saved by the rejected calls
    assert admin_client.get("/api/v1/admin/settings").json()["theme_key"] == "plum_rose"


def test_logo_upload_set_and_remove(admin_client, client, fake_s3):
    upload = admin_client.post("/api/v1/admin/files", files={"file": ("logo.png", FAKE_PNG, "image/png")}, data={"purpose": "logo"})
    assert upload.status_code == 201, upload.text
    logo_id = upload.json()["id"]

    with_logo = admin_client.put(APPEARANCE, json={"theme_key": "plum_rose", "logo_file_id": logo_id})
    assert with_logo.status_code == 200, with_logo.text
    assert with_logo.json()["logo_url"] == f"/api/v1/public/logo/{logo_id}"
    assert client.get("/api/v1/public/branding").json()["logo_url"] == f"/api/v1/public/logo/{logo_id}"

    # Omitting logo_file_id keeps the logo; an explicit null removes it.
    kept = admin_client.put(APPEARANCE, json={"theme_key": "plum_sky"})
    assert kept.json()["logo_url"] == f"/api/v1/public/logo/{logo_id}"
    removed = admin_client.put(APPEARANCE, json={"theme_key": "plum_sky", "logo_file_id": None})
    assert removed.json()["logo_url"] is None


def test_logo_must_be_a_logo_file(admin_client, fake_s3):
    pdf = admin_client.post("/api/v1/admin/files", files={"file": ("notes.pdf", FAKE_PDF, "application/pdf")}, data={"purpose": "material_pdf"})
    assert pdf.status_code == 201, pdf.text
    response = admin_client.put(APPEARANCE, json={"theme_key": "plum_rose", "logo_file_id": pdf.json()["id"]})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "FILE_WRONG_PURPOSE"


# ----------------------------------------------------------------------------- permissions ----

def test_assistant_admin_can_read_but_not_change_appearance_or_settings(admin_client, db_session):
    assistant = _assistant_client(db_session)
    assert assistant.get("/api/v1/admin/settings").status_code == 200
    assert assistant.put(APPEARANCE, json={"theme_key": "plum_lime"}).status_code == 403
    assert assistant.put("/api/v1/admin/settings", json={"display_name": "Hacked"}).status_code == 403
    assert admin_client.get("/api/v1/admin/settings").json()["theme_key"] == "plum_rose"


def test_student_and_anonymous_cannot_change_appearance(client, db_session):
    assert client.put(APPEARANCE, json={"theme_key": "plum_lime"}).status_code in (401, 403)
    student = _student_client(db_session)
    assert student.put(APPEARANCE, json={"theme_key": "plum_lime"}).status_code == 403


# ------------------------------------------------------------------------------- migration ----

def test_migration_0008_down_and_up(db_session, engine):
    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()

    alembic_command.downgrade(cfg, "0007")
    with engine.connect() as conn:
        cols = set(conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'academy_settings'")).scalars())
        assert not {"theme_key", "custom_primary", "custom_accent"} & cols
        assert conn.execute(text("SELECT display_name, primary_color FROM academy_settings")).one() == ("Talent Academy", "#1a5ad9")

    alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        row = conn.execute(text("SELECT display_name, primary_color, accent_color, theme_key FROM academy_settings")).one()
        assert row == ("Dr. Soad Hassan", "#3A1240", "#E0577A", "plum_rose")
        assert conn.execute(text("SELECT name FROM academies")).scalar_one() == "Dr. Soad Hassan"


def test_migration_0008_keeps_a_name_the_admin_already_changed(db_session, engine):
    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    alembic_command.downgrade(cfg, "0007")
    with engine.begin() as conn:
        conn.execute(text("UPDATE academy_settings SET display_name = 'My Own Name', primary_color = '#123456'"))
    alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        assert conn.execute(text("SELECT display_name, primary_color FROM academy_settings")).one() == ("My Own Name", "#123456")


# ------------------------------------------------------------------------------ thresholds ----

def test_lesson_level_thresholds():
    assert lesson_level(100) == "mastered"
    assert lesson_level(80) == "mastered"
    assert lesson_level(79.9) == "needs_work"
    assert lesson_level(50) == "needs_work"
    assert lesson_level(49.9) == "needs_improvement"
    assert lesson_level(0) == "needs_improvement"
    assert BEST_TOPIC_MIN_PERCENT == 60
    assert is_best_topic(60) and not is_best_topic(59.9)
