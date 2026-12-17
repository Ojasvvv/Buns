"""Stop an isolated, unresponsive worker without touching another turn."""
import json
from pathlib import Path
import sys
import threading
import time
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
import bridge


def interrupt(late):
    app = bridge.Bridge.__new__(bridge.Bridge)
    app.lock = threading.RLock()
    app.worker_lock = threading.Lock()
    app.allowed = lambda sender: True
    app.cancel = False
    app.save = app.notify_change = app.prepare_worker = Mock()
    app.seen = time.monotonic()
    row = dict(q="Question", a="")
    app.state = dict(bridge.fresh(), busy=True, turns=[row])
    worker = app.spare = Mock()
    worker.poll.return_value = None
    timers = []

    def stop():
        app.Request("stop", "")
        app.Request("stop", "")

    def events():
        yield json.dumps({"delta": "Already visible"})
        stop()
        yield json.dumps({"status": "Writing reply", "delta": "after stop"})
        if not late and timers:
            timers[0]()
        yield json.dumps({"code": 130})

    worker.stdout = events()
    with patch.object(bridge.GLib, "timeout_add", side_effect=lambda ms, cb: timers.append(cb)):
        app.run({"text": "Example"})
    assert len(timers) == 1, len(timers)
    worker.send_signal.assert_called_once()
    assert not app.state["busy"] and row["error"]
    assert row["a"].startswith("Already visible") and "after stop" not in row["a"]
    if late:
        app.proc = Mock()
        app.state["busy"] = app.cancel = True
        timers[0]()
        app.proc.kill.assert_not_called()
        worker.kill.assert_not_called()
    else:
        worker.kill.assert_called_once()
        assert "Hermes" in row["a"]


interrupt(False)
interrupt(True)
print("Repeated stop, delayed worker output, unresponsive worker and stale timeout passed")
