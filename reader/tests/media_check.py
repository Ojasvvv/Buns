import base64, sys, io, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
import media
from PIL import Image


def fail(f, *a):
    try:
        f(*a)
    except (ValueError, OSError, TypeError):
        return
    raise AssertionError("unexpectedly accepted")


def encode(raw):
    return base64.b64encode(raw).decode()


with tempfile.TemporaryDirectory() as tmp:
    media.ROOT = Path(tmp) / "storage"
    for format in ["JPEG", "PNG", "WEBP"]:
        b = io.BytesIO()
        Image.new("RGB", (2000, 200), "teal").save(b, format)
        preview = io.BytesIO()
        uid = media.ingest(encode(b.getvalue()), preview)
        assert Image.open(preview).size == (480, 48)
        assert uid == media.ingest_bytes(b.getvalue())
        f = media.location(uid)
        assert f.stat().st_mode & 0o777 == 0o600
        im = Image.open(io.BytesIO(base64.b64decode(media.read(uid))))
        assert im.size == (1800, 180)
        assert list(media.attachments([uid])) == [f.read_bytes()]
        f.write_bytes(b"changed")
        fail(media.read, uid)
    for raw in [b"", b"<svg/>", b"GIF89a", b"PNG", b"evil" * (2100000)]:
        fail(media.ingest, encode(raw))
    for ref in ["..", "/etc/example", "a" * 65, None]:
        fail(media.read, ref)
    fail(list, media.attachments(["x"] * 5))
    gif = io.BytesIO()
    Image.new("RGB", (20, 20)).save(gif, "GIF")
    fail(media.ingest, encode(gif.getvalue()))
    print(
        "Image formats, permissions, size, magic, traversal, mutation and count checks passed"
    )
