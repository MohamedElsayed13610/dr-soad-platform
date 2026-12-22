"""P-SEC part 3 (docs/dr-soad/SECURITY.md): upload hardening, Excel formula escaping, import limits,
and the catch-all admin audit."""

import io
import zipfile

from openpyxl import load_workbook
from PIL import Image
from sqlalchemy import select

from app.models.audit import AuditLog
from app.models.files import File
from app.services.excel_safe import escape_cell_text
from tests.images import image_bytes
from tests.test_courses import _make_course, _make_student

PDF_OK = b"%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF"


def _upload(admin_client, name, content, mime, purpose):
    return admin_client.post("/api/v1/admin/files", files={"file": (name, content, mime)}, data={"purpose": purpose})


# --------------------------------------------------------------------------- uploads ----

def test_images_are_decoded_and_re_encoded(admin_client, db_session, fake_s3):
    buf = io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "SecretCam"  # Make
    Image.new("RGB", (16, 16), (10, 20, 30)).save(buf, "JPEG", exif=exif.tobytes())
    with_junk = buf.getvalue() + b"<script>alert(1)</script>" * 20

    response = _upload(admin_client, "cover.jpg", with_junk, "image/jpeg", "course_cover")
    assert response.status_code == 201, response.text
    row = db_session.get(File, response.json()["id"])
    stored = fake_s3.objects[(row.bucket, row.storage_key)]
    assert b"<script>" not in stored and b"SecretCam" not in stored
    with Image.open(io.BytesIO(stored)) as img:
        assert img.format == "JPEG" and img.size == (16, 16)
    assert row.size_bytes == len(stored)


def test_fake_and_dangerous_files_are_refused(admin_client, fake_s3):
    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    assert _upload(admin_client, "logo.svg", svg, "image/svg+xml", "logo").json()["error"]["code"] == "FILE_TYPE_NOT_ALLOWED"
    html = b"<!doctype html><script>alert(1)</script>"
    assert _upload(admin_client, "x.png", html, "image/png", "course_cover").json()["error"]["code"] == "FILE_TYPE_NOT_ALLOWED"
    header_only = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    assert _upload(admin_client, "x.png", header_only, "image/png", "course_cover").json()["error"]["code"] == "FILE_CORRUPT"
    disguised = image_bytes("PNG")
    assert _upload(admin_client, "x.jpg", disguised, "image/jpeg", "course_cover").status_code == 201  # sniffed, not trusted
    # GHSA-rr9w-vmjp-9cg9 (Pillow 13.0.0, no fix yet) needs a signed 32-bit TIFF: never decoded here.
    tiff = io.BytesIO()
    Image.new("I", (4, 4), -(2**31)).save(tiff, "TIFF")
    refused = _upload(admin_client, "x.png", tiff.getvalue(), "image/png", "question_image")
    assert refused.status_code == 422 and refused.json()["error"]["code"] in {"FILE_TYPE_NOT_ALLOWED", "FILE_CORRUPT"}

    assert _upload(admin_client, "ok.pdf", PDF_OK, "application/pdf", "material_pdf").status_code == 201
    scripted = b"%PDF-1.4\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n%%EOF"
    assert _upload(admin_client, "s.pdf", scripted, "application/pdf", "material_pdf").json()["error"]["code"] == "PDF_ACTIVE_CONTENT"
    truncated = b"%PDF-1.4\n1 0 obj << >> endobj\n"
    assert _upload(admin_client, "t.pdf", truncated, "application/pdf", "material_pdf").json()["error"]["code"] == "FILE_CORRUPT"


def test_oversized_bodies_are_refused_before_parsing(admin_client):
    big = b"x" * (3 * 1024 * 1024)  # over the 2 MB JSON limit
    response = admin_client.post("/api/v1/admin/groups", content=big, headers={"content-type": "application/json"})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"
    assert response.headers["content-security-policy"].startswith("default-src 'none'")


# ----------------------------------------------------------------------------- Excel ----

def test_excel_cells_never_become_formulas():
    assert escape_cell_text("=HYPERLINK(\"http://evil\",\"x\")") == "'=HYPERLINK(\"http://evil\",\"x\")"
    assert escape_cell_text("@SUM(A1)") == "'@SUM(A1)"
    assert escape_cell_text("-2+3+cmd|'/C calc'!A0") == "'-2+3+cmd|'/C calc'!A0"
    assert escape_cell_text("+20 100 123 4567") == "+20 100 123 4567"
    assert escape_cell_text("-5") == "-5"
    assert escape_cell_text("سعاد") == "سعاد"


def test_student_export_escapes_formula_names(admin_client, db_session):
    student = _make_student(db_session, code="DS-980001")
    student.full_name = "=HYPERLINK(\"http://evil.example\",\"click\")"
    db_session.commit()
    response = admin_client.get("/api/v1/admin/students/export.xlsx")
    assert response.status_code == 200
    ws = load_workbook(io.BytesIO(response.content)).active
    cells = [c for row in ws.iter_rows() for c in row if isinstance(c.value, str) and "HYPERLINK" in c.value]
    assert cells and all(c.value.startswith("'=") and c.data_type == "s" for c in cells)


def _preview(admin_client, name, content):
    return admin_client.post("/api/v1/admin/students/import/preview", files={"file": (name, content, "application/octet-stream")})


def test_import_refuses_corrupt_huge_and_over_long_files(admin_client):
    corrupt = _preview(admin_client, "students.xlsx", b"PK\x03\x04 not really a zip")
    assert corrupt.status_code == 422 and corrupt.json()["error"]["code"] == "IMPORT_FILE_INVALID"

    bomb = io.BytesIO()
    with zipfile.ZipFile(bomb, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/worksheets/sheet1.xml", b"0" * (50 * 1024 * 1024))
    bombed = _preview(admin_client, "students.xlsx", bomb.getvalue())
    assert bombed.status_code == 422 and "فكّه" in bombed.json()["error"]["message"]

    header = "full_name: الاسم,guardian_phone: رقم ولي الأمر\n"
    too_long = header + "".join(f"طالب {i},01000000{i:03d}\n" for i in range(2001))
    long_response = _preview(admin_client, "students.csv", too_long.encode("utf-8"))
    assert long_response.status_code == 422 and "2000" in long_response.json()["error"]["message"]

    not_utf8 = _preview(admin_client, "students.csv", header.encode("utf-8") + "طالب".encode("cp1256") + b",010\n")
    assert not_utf8.status_code == 422


def test_import_commit_is_capped(admin_client):
    rows = [{"full_name": f"Student {i}"} for i in range(2001)]
    assert admin_client.post("/api/v1/admin/students/import/commit", json={"rows": rows}).status_code == 422


# ----------------------------------------------------------------------------- audit ----

def test_every_admin_write_and_export_is_audited_once(admin_client, db_session):
    course = _make_course(db_session, title="Audit course")
    assert admin_client.post(f"/api/v1/admin/courses/{course.id}/sections", json={"title": "S1"}).status_code == 201
    assert admin_client.get("/api/v1/admin/students/export.xlsx").status_code == 200
    created = admin_client.post("/api/v1/admin/students", json={"full_name": "طالب جديد", "guardian_phone": "01000000000"})
    assert created.status_code == 201, created.text

    db_session.expire_all()
    rows = db_session.scalars(select(AuditLog).order_by(AuditLog.id)).all()
    generic = [(r.action, r.summary.get("path", "")) for r in rows if r.action.startswith("admin.")]
    assert ("admin.write", f"/api/v1/admin/courses/{course.id}/sections") in generic
    assert ("admin.export", "/api/v1/admin/students/export.xlsx") in generic
    # student.create has its own entry, so no generic duplicate for it.
    assert not any(path == "/api/v1/admin/students" for _, path in generic)
    assert any(r.action == "student.create" for r in rows)
