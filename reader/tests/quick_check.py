"""Exercise explicit inputs without reading a desktop, clipboard or microphone."""
import io
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
import quick


def selected(text):
    def paste(args, stdout, **kwargs):
        assert args[0] == "wl-paste" and "--primary" in args
        stdout.write(text)
    with patch.object(subprocess, "run", side_effect=paste):
        return quick.selection()


assert selected(b"plain text")["text"].endswith("\n\nplain text")
assert selected("π ≈ 3.14".encode())["selection"]
for invalid in (b"", b"  ", b"\x00", b"\xff", b"a" * 12000):
    assert "notice" in selected(invalid)

shots = []


def screenshot(args, **kwargs):
    assert args[0] == "spectacle" and "--current" in args
    assert "--copy-image" not in args
    path = Path(args[args.index("--output") + 1])
    shots.append(path)
    Image.new("RGB", (2560, 1440), "plum").save(path)
    assert path.stat().st_size > 8 * 1024 * 1024


with tempfile.TemporaryDirectory() as folder:
    quick.media.ROOT = Path(folder)
    with patch.object(subprocess, "run", side_effect=screenshot):
        result = quick.screen()
        assert len(result["images"]) == 1
        raw = quick.media.image_bytes(result["images"][0])
        assert max(Image.open(io.BytesIO(raw)).size) == 1800
        assert not shots[0].exists()
    with patch.object(subprocess, "run", side_effect=subprocess.TimeoutExpired("test", 1)):
        assert "notice" in quick.screen()

print("Primary selection, empty and invalid data, monitor capture, cleanup and timeout passed")
