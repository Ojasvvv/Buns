"""A single push-to-talk capture, transcribed by Handy's configured local model."""
import array
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import uuid
import wave

RATE = 16000


def handy_is_recording():
    """Only cancel a concurrent Handy push-to-talk capture, never start one."""
    try:
        settings = Path.home() / ".local/share/com.pais.handy/settings_store.json"
        cfg = json.loads(settings.read_text())["settings"]
        if cfg.get("always_on_microphone", True) or cfg.get("shortcut_activation") != "push_to_talk":
            return False
        sources = subprocess.check_output(
            ["pactl", "-f", "json", "list", "source-outputs"], timeout=0.5,
            stderr=subprocess.DEVNULL,
        )
        for source in json.loads(sources):
            name = source.get("properties", {}).get("application.name", "")
            pid = name.removeprefix("cpal-pulseaudio-")
            if (pid != name and pid.isdigit() and not source.get("corked")
                    and Path(f"/proc/{pid}/exe").resolve() == Path("/usr/bin/handy")):
                return True
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        pass
    return False


def has_audio(raw):
    # Require several non-silent frames before allowing automatic submission.
    samples = array.array("h", raw)
    active = 0
    for pos in range(0, len(samples), 320):
        frame = samples[pos:pos + 320]
        if sum(x*x for x in frame) > 320 * 70**2:
            active += 1
            if active >= 6:
                return True
    return False


def transcribe(raw):
    if not has_audio(raw):
        return {"error": "No speech detected. Check your microphone and try again."}
    with tempfile.TemporaryDirectory(prefix="bun-", dir=os.environ.get("XDG_RUNTIME_DIR")) as folder:
        path = Path(folder) / "question.wav"
        with wave.open(str(path), "wb") as wav:
            wav.setparams((1, 2, RATE, 0, "NONE", "NONE"))
            wav.writeframes(raw)
        out = subprocess.check_output(
            ["handy", "--transcribe-file", str(path), "--json"],
            timeout=24, stderr=subprocess.DEVNULL,
        )
        text = json.loads(out).get("text", "").strip()
        return {"text": text} if text else {"error": "Handy heard no speech. Try again."}


class Voice:
    def __init__(self):
        self.token = uuid.uuid4().hex
        self.claimed = False
        self.cancelled = False
        self.stop = threading.Event()
        self.result = None
        self.started = time.monotonic()
        self.deadline = self.started + 5
        self.release_id = 0
        threading.Thread(target=self.record, daemon=True).start()

    def cancel(self):
        self.cancelled = True
        self.stop.set()

    def finish(self):
        if not self.stop.is_set():
            self.deadline = time.monotonic() + 30
            self.stop.set()

    def suppress_duplicate(self):
        for delay in (0.12, 0.28, 0.45):
            if self.stop.wait(delay):
                return
            if handy_is_recording() and not self.stop.is_set():
                try:
                    subprocess.run(["handy", "--cancel"], timeout=2, check=True,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                except (OSError, subprocess.SubprocessError):
                    pass
                return

    def record(self):
        try:
            with tempfile.TemporaryFile(dir=os.environ.get("XDG_RUNTIME_DIR")) as pcm:
                with subprocess.Popen(
                    ["parec", "--raw", "--channels=1", "--rate=16000", "--format=s16le",
                     "--latency-msec=25", "--client-name=Bun voice"],
                    stdout=pcm, stderr=subprocess.DEVNULL,
                ) as recorder:
                    threading.Thread(target=self.suppress_duplicate, daemon=True).start()
                    try:
                        while not self.stop.wait(0.05):
                            if recorder.poll() is not None:
                                self.result = {"error": "Bun couldn’t open the microphone."}
                                return
                            if time.monotonic() >= self.deadline:
                                self.result = {"error": "Voice capture timed out. Try again."}
                                return
                    finally:
                        if recorder.poll() is None:
                            recorder.terminate()
                            try:
                                recorder.wait(timeout=0.5)
                            except subprocess.TimeoutExpired:
                                recorder.kill()
                if self.cancelled:
                    return
                pcm.seek(0)
                raw = pcm.read()
            if not raw:
                self.result = {"error": "No microphone audio received. Try again."}
                return
            self.result = transcribe(raw[:len(raw) // 2 * 2])
        except subprocess.TimeoutExpired:
            self.result = {"error": "Handy timed out. Try again."}
        except (OSError, ValueError, TypeError, AttributeError, subprocess.SubprocessError):
            self.result = {"error": "Handy couldn’t transcribe this recording."}
