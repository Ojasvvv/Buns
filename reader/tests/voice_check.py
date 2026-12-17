"""Test Bun voice without a microphone, clipboard, network or Handy history."""
import io
import subprocess
import sys
import wave
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
import voice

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
