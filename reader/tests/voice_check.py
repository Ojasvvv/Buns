"""Test Bun voice without a microphone, clipboard, network or Handy history."""
import io
import json
import subprocess
import sys
import threading
import wave
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
import voice
import bridge

sample = b"\x00\x15\x00\xeb" * 8000
assert not voice.has_audio(bytes(32000))
assert not voice.has_audio(sample[:640])
assert voice.has_audio(sample)
files = []


def inspect_wav(command, **options):
    assert command[:2] == ["handy", "--transcribe-file"]
    path = Path(command[2])
    files.append(path)
    with wave.open(io.BytesIO(path.read_bytes())) as wav:
        assert wav.getparams()[:3] == (1, 2, 16000)
        assert wav.readframes(16000) == sample
    return b'{"text":"a fresh question"}'


with patch.object(subprocess, "check_output", side_effect=inspect_wav):
    assert "error" in voice.transcribe(bytes(32000))
    assert not files
    assert voice.transcribe(sample) == {"text": "a fresh question"}
    assert not files[0].exists()

with patch.object(voice.threading.Thread, "start"):
    capture = voice.Voice()
    capture.finish()
    deadline = capture.deadline
    capture.finish()
    assert capture.stop.is_set() and capture.deadline == deadline
    capture.cancel()
    assert capture.cancelled

print("Silence rejection, WAV format, temporary file cleanup, release and cancellation passed")

# Drive only the bridge's in-memory voice operations. Never start a recorder.
server = bridge.Bridge.__new__(bridge.Bridge)
server.lock = threading.RLock()
server.bus = Mock()
server.bus.get_name_owner.return_value = "runner"
server.state = bridge.fresh()


def operation(name, token):
    return json.loads(server.Request(name, token, sender="runner"))


with patch.object(threading.Thread, "start"):
    capture = server.voice = voice.Voice()
    assert operation("voiceResult", capture.token)["expired"]
    assert operation("claimVoice", "old-token")["expired"]
    assert operation("claimVoice", capture.token)["ok"]
    operation("voiceRelease", capture.token)
    expires = capture.deadline
    assert operation("voiceResult", capture.token)["transcribing"]
    capture.result = {"text": "A synthetic transcript"}
    # A duplicate handoff can race the result poll. It must not consume it.
    assert operation("claimVoice", capture.token) == {"ok": True}
    assert capture.deadline == expires
    assert operation("voiceResult", capture.token) == capture.result
    assert operation("voiceResult", capture.token)["expired"]
print("Duplicate voice handoffs and exactly-once transcript delivery passed")

with patch.object(threading.Thread, "start"):
    for during_transcription in (False, True):
        capture = server.voice = voice.Voice()
        assert operation("claimVoice", capture.token)["ok"]
        server.shortcut_event("kwin", "disableInputCapture", 0, "globalShortcutReleased")
        assert not capture.cancelled
        if during_transcription:
            capture.finish()
        server.shortcut_event("kwin", "disableInputCapture", 0, "globalShortcutPressed")
        assert capture.stop.is_set() and capture.cancelled
        capture.result = {"text": "Late result"}
        assert operation("voiceRelease", capture.token) == {}
        assert operation("voiceResult", capture.token) == {"cancelled": True}
        assert operation("voiceResult", capture.token)["expired"]
print("KWin Escape cancels both capture and transcription and drops late results")

# Repeated key events can generate release/press pairs. Only a final release
# should reach this capture, even if a later voice request has already started.
timers = []
with (
    patch.object(threading.Thread, "start"),
    patch.object(bridge.GLib, "timeout_add", side_effect=lambda ms, cb: timers.append(cb) or len(timers)),
    patch.object(bridge.GLib, "source_remove") as remove,
):
    capture = server.voice = voice.Voice()
    server.shortcut_event("kwin", "BunHandy", 0, "globalShortcutReleased")
    server.shortcut_event("kwin", "BunHandy", 0, "globalShortcutPressed")
    remove.assert_called_once_with(1)
    assert not capture.stop.is_set()
    server.shortcut_event("kwin", "BunHandy", 0, "globalShortcutReleased")
    assert timers[-1]() is False and capture.stop.is_set()
    assert operation("claimVoice", capture.token)["ok"]
    assert operation("voiceResult", capture.token)["transcribing"]
    older = server.voice = voice.Voice()
    server.shortcut_event("kwin", "BunHandy", 0, "globalShortcutReleased")
    replacement = server.voice = voice.Voice()
    assert timers[-1]() is False
    assert not older.stop.is_set() and not replacement.stop.is_set()
print("Repeated keys, release before claim and stale release callbacks passed")
