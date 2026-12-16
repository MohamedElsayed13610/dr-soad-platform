"""Real (tiny) image bytes for upload tests: uploads are decoded and re-encoded with Pillow
(SECURITY.md B6), so header-only fakes no longer pass."""

import io

from PIL import Image


def image_bytes(fmt: str = "PNG", size: tuple[int, int] = (8, 8), color=(120, 60, 160)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, fmt)
    return buf.getvalue()


FAKE_PNG = image_bytes("PNG")
FAKE_JPEG = image_bytes("JPEG")
FAKE_WEBP = image_bytes("WEBP")
