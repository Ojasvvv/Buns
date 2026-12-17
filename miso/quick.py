"""Explicit one-click inputs for Bun. No background selection or screen access."""
import os
from pathlib import Path
import subprocess
import tempfile

import media


def selection():
    try:
        with tempfile.TemporaryFile() as out:
            subprocess.run(
                ["wl-paste", "--primary", "--no-newline", "--type", "text"],
                stdout=out, stderr=subprocess.DEVNULL, timeout=2, check=True,
            )
            out.seek(0)
            raw = out.read(48001)
        if len(raw) > 48000:
            return {"notice": "Select a shorter passage and try again."}
        text = raw.decode("utf-8").strip()
    except (OSError, subprocess.SubprocessError, UnicodeError):
        text = ""
    if not text or "\x00" in text:
        return {"notice": "Highlight text in an app first, then reopen KRunner."}
    prompt = "Explain this selected text in simple terms.\n\n" + text
    if len(prompt) > 12000:
        return {"notice": "Select a shorter passage and try again."}
    return {"text": prompt, "images": [], "selection": True}


def screen():
    try:
        with tempfile.TemporaryDirectory(prefix="bun-screen-", dir=os.getenv("XDG_RUNTIME_DIR")) as folder:
            path = Path(folder) / "screen.bmp"
            # Start Spectacle while KWin dismisses the runner. Avoid PNG compression.
            subprocess.run(
                ["spectacle", "--background", "--nonotify", "--current", "--output", str(path)],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=6, check=True,
            )
            uid = media.ingest_screen(path)
    except (OSError, ValueError, subprocess.SubprocessError):
        return {"notice": "Couldn’t capture the current screen. Try again."}
    return {"text": "Explain what’s visible in this screenshot in simple terms.", "images": [uid], "screen": True}
