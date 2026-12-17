"""Offline checks for routing, image validation and asynchronous turn updates."""

import io
import json
import sys
import tempfile
import threading
from pathlib import Path
from unittest.mock import Mock, patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
import bridge
import media
import web_images as web


# Identical user wording can lead to different decisions by the model.
request = dict(text="and the other one?")
assert web.topic(request, "") == ""
assert web.topic(request, "Gravity") == "Gravity"
assert web.topic(request, "Solar eclipse") == "Solar eclipse"
assert web.topic(dict(text="hello bun explain series parallel circuit"), "") == ""
assert web.topic(dict(text="/web explain gravity"), "Gravity") == "Gravity"
assert web.topic(dict(text=" /WEB  explain gravity"), "") == ""
for question in [
    "/web explain gravity without images",
    "/web explain /tmp/notes",
    "/web explain my notes",
    "Hi Bun, explain my password",
    "Hello Bun explain gravity without images",
    "no pictures please",
    "don't show any images",
    "only text",
    "Explain photosynthesis offline",
    "Explain photosynthesis don't search the web",
    "Explain private notes",
    "Explain abc@example.com",
    "Explain file.txt",
]:
    assert not web.topic(dict(text=question), "Gravity"), question
for query in ["https://example.com", "secret password", "a" * 130, "bad\nquery", None]:
    assert not web.topic(request, query)
for flag in ("selection", "images", "screen", "pid"):
    assert not web.topic({"text": "Explain gravity", flag: True}, "Gravity")


def item(title, host="upload.wikimedia.org"):
    return dict(
        type="image",
        title="File:" + title + ".png",
        showInGallery=True,
        srcset=[dict(src=f"//{host}/wikipedia/commons/thumb/{title}/330px-a.png")],
    )


def download(url, deadline):
    if "/search/page?" in url:
        return json.dumps(dict(pages=[dict(title="Gravity", key="Gravity")]))
    if "/media-list/" in url:
        return json.dumps(
            dict(
                items=[
                    item("Gravity logo"),
                    item("Gravity", "other.example"),
                    item("Unrelated"),
                    item("Gravity diagram"),
                    item("Gravity diagram"),
                    item("Gravity invalid"),
                    item("Gravity example"),
                    item("Gravity copy"),
                ]
            )
        )
    assert url.startswith("https://upload.wikimedia.org/") and "960px" in url
    if "invalid" in url:
        return b"not an image"
    buf = io.BytesIO()
    Image.new("RGB", (120, 100), "green" if "diagram" in url else "blue").save(
        buf, "PNG"
    )
    return buf.getvalue()


with (
    tempfile.TemporaryDirectory() as tmp,
    patch.object(media, "ROOT", Path(tmp)),
    patch.object(web, "download", download),
    patch.object(web, "plan_images", return_value=[]),
):
    row = dict(id="1", q="Explain gravity", a="An answer")
    req = dict(text=row["q"])
    app = bridge.Bridge.__new__(bridge.Bridge)
    app.state = dict(bridge.fresh(), turns=[row])
    app.cancel = False
    app.lock = threading.RLock()
    app.reported = None
    app.drafts = set()
    app.notify_change = Mock()
    app.save = Mock()
    rev = json.loads(app.chat_state(""))["rev"]
    app.find_images(req, row, "Gravity")
    update = json.loads(app.chat_state(rev))
    pictures = update["patch"]["gallery"]
    assert [p["title"] for p in pictures] == ["Gravity diagram", "Gravity example"]
    assert update["append"] == "" and update["rev"] != rev
    assert json.loads(app.asset("thumb", json.dumps(pictures[0]["id"])))["data"]
    app.save.assert_called_once()
    row.pop("gallery")
    app.cancel = True
    app.find_images(req, row, "Gravity")
    assert "gallery" not in row
    app.cancel = False
    app.state["turns"].append(dict(id="2"))
    app.find_images(req, row, "Gravity")
    assert "gallery" not in row
    with patch.object(web, "download", side_effect=TimeoutError):
        app.find_images(req, app.state["turns"][-1], "Gravity")
    assert "gallery" not in app.state["turns"][-1]
print("Concept routing, media validation, bridge revisions and cancellation passed")

with (
    patch.object(web, "plan_images", return_value=[1, 2, 3]),
    patch.object(
        web, "fetch_public", side_effect=lambda i: dict(id=i, site="example.org")
    ),
    patch.object(web, "wikimedia") as fallback,
):
    assert len(web.search("Gravity")) == 3
    fallback.assert_not_called()

with patch.object(web, "socket") as net:
    for url in (
        "http://example.org/a",
        "https://example.org:443/a",
        "https://user@example.org/a",
        "https://127.0.0.1/a",
    ):
        assert web.fetch_public(dict(url=url)) is None
    net.getaddrinfo.assert_not_called()
    net.getaddrinfo.return_value = [(None, None, None, None, ("192.168.1.1", 443))]
    assert web.fetch_public(dict(url="https://example.org/a")) is None
print("Native gallery takes priority and refuses local addresses")

# An image-only reply may settle before the provider returns thumbnails.
for results in ([], [dict(id="photo", title="Drive")]):
    row = dict(id="gallery", q="Show hard drives", a="", imageStatus="loading")
    app.state = dict(bridge.fresh(), turns=[row])
    app.reported = None
    assert bridge.gallery_answer(row) == ""
    rev = json.loads(app.chat_state(""))["rev"]
    with patch.object(web, "search", return_value=results):
        app.find_images(dict(text=row["q"]), row, "Hard drives")
    settled = json.loads(app.chat_state(rev))["patch"]
    assert "imageStatus" not in settled
    assert settled["a"] == ("Related images" if results else "No images were available for this request.")
    assert settled.get("gallery", []) == results
print("Image-only replies settle on both success and empty results")

with (
    patch.object(web, "plan_images", return_value=list(range(12))),
    patch.object(web, "fetch_public", side_effect=lambda i: {"id": i} if i >= 9 else None),
    patch.object(web, "wikimedia", return_value=[]) as fallback,
):
    assert [x["id"] for x in web.search("Gravity")] == [9, 10, 11]
    fallback.assert_not_called()
