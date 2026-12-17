"""Private, content-addressed thumbnails and vision inputs. No client paths."""

import base64, hashlib, io, os, re, tempfile
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path.home() / ".hermes/profiles/daily/bun-media"
LIMIT = 8 * 1024 * 1024
MAX_COUNT = 4


def location(uid):
    if not isinstance(uid, str) or not re.fullmatch("[0-9a-f]{64}", uid):
        raise ValueError("Invalid image reference")
    return ROOT / (uid + ".jpg")


def image_bytes(uid):
    p = location(uid)
    if p.is_symlink() or p.stat().st_size > LIMIT:
        raise ValueError("Invalid attachment")
    raw = p.read_bytes()
    if hashlib.sha256(raw).hexdigest() != uid:
        raise ValueError("Image changed")
    return raw


def read(uid):
    return base64.b64encode(image_bytes(uid)).decode()


def ingest(data, preview=None):
    if not isinstance(data, str) or len(data) > LIMIT * 1.34:
        raise ValueError("Use an image smaller than 8 MiB.")
    return ingest_bytes(base64.b64decode(data, validate=True), preview)


def ingest_bytes(raw, preview=None):
    if len(raw) > LIMIT:
        raise ValueError("Image too large")
    return _store(io.BytesIO(raw), ["JPEG", "PNG", "WEBP"], preview)


def ingest_screen(path):
    # Spectacle writes a private, local bitmap. Keep file upload limits separate.
    if not path.is_file() or path.stat().st_size > 100 * 1024 * 1024:
        raise ValueError("Invalid screenshot")
    return _store(path, ["BMP", "PNG"], None)


def _store(source, formats, preview):
    with Image.open(source, formats=formats) as im:
        w, h = im.size
        if w * h > 24000000 or max(w, h) > 12000 or getattr(im, "is_animated", False):
            raise ValueError("Choose a still image under 24 megapixels.")
        im.draft("RGB", (1800, 1800))
        if im.getexif().get(274, 1) != 1:
            im = ImageOps.exif_transpose(im)
        im.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
        if "A" in im.getbands() or "transparency" in im.info:
            layer = im.convert("RGBA")
            im = Image.new("RGB", im.size, "white")
            im.paste(layer, mask=layer.getchannel("A"))
        buf = io.BytesIO()
        rgb = im if im.mode == "RGB" else im.convert("RGB")
        rgb.save(buf, "JPEG", quality=93, subsampling=0)
        if buf.tell() > LIMIT:
            buf = io.BytesIO()
            rgb.save(buf, "JPEG", quality=93, subsampling=0, optimize=True)
            if buf.tell() > LIMIT:
                raise ValueError("Image too large after conversion")
        if preview is not None:
            rgb.thumbnail((480, 360))
            rgb.save(preview, "JPEG", quality=88)
    raw = buf.getvalue()
    uid = hashlib.sha256(raw).hexdigest()
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    if ROOT.is_symlink():
        raise ValueError("Invalid media directory")
    with tempfile.NamedTemporaryFile(dir=ROOT, delete=False) as tmp:
        tmp.write(raw)
    os.replace(tmp.name, location(uid))
    return uid


def attachments(ids):
    if not isinstance(ids, list) or not 1 <= len(ids) <= MAX_COUNT:
        raise ValueError("Choose one to four images.")
    for uid in ids:
        yield image_bytes(uid)
