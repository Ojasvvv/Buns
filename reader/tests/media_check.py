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

with tempfile.TemporaryDirectory() as tmp:
    media.ROOT = Path(tmp)
    fixtures = []
    for orientation in range(1, 9):
        src = Image.new("RGB", (90, 40), "red")
        src.paste("blue", (0, 0, 45, 40))
        exif = Image.Exif()
        exif[274] = orientation
        buf = io.BytesIO()
        src.save(buf, "JPEG", exif=exif)
        uid = media.ingest_bytes(buf.getvalue())
        fixtures.append(uid)
        with Image.open(io.BytesIO(media.image_bytes(uid))) as out:
            assert out.size == ((40, 90) if orientation > 4 else (90, 40))
            red, _, blue = out.getpixel((5, 5))
            assert (blue > red) == (orientation in (1, 4, 5, 6)), orientation
            assert 274 not in out.getexif()

    for mode in ("RGBA", "LA"):
        buf = io.BytesIO()
        Image.new(mode, (20, 20), 0).save(buf, "PNG")
        uid = media.ingest_bytes(buf.getvalue())
        with Image.open(io.BytesIO(media.image_bytes(uid))) as out:
            assert min(out.getpixel((10, 10))) > 245
    assert list(media.attachments(fixtures[:4])) == [media.image_bytes(i) for i in fixtures[:4]]
    anim = io.BytesIO()
    Image.new("RGB", (10, 10), "red").save(
        anim, "PNG", save_all=True, append_images=[Image.new("RGB", (10, 10), "blue")]
    )
    fail(media.ingest_bytes, anim.getvalue())
    print("Eight EXIF orientations, alpha backgrounds, four-image ordering and animated PNG passed")
