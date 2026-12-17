"""Exercise real bridge state transitions with isolated state and no gateway."""
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
import bridge
import media


def app():
    instance = bridge.Bridge.__new__(bridge.Bridge)
    instance.allowed = lambda sender: True
    instance.state = bridge.fresh()
    instance.lock = threading.RLock()
    instance.worker_lock = threading.Lock()
    instance.reported = None
    instance.seen = time.monotonic()
    instance.cancel = False
    instance.drafts = set()
    instance.notify_change = Mock()
    instance.prepare_worker = Mock()
    return instance


def request(instance, method, **kw):
    return json.loads(instance.Request(method, json.dumps(kw)))


def simulate(instance, events):
    worker = instance.spare = Mock()
    worker.poll.return_value = None
    worker.stdout = [json.dumps(event) for event in events]
    instance.run({"text": "Example"})


with tempfile.TemporaryDirectory() as tmp, patch.object(
    bridge, "FILE", Path(tmp) / "session.json"
), patch.object(media, "ROOT", Path(tmp)), patch.object(threading, "Thread") as thread:
    instance = app()
    uid = "a" * 64
    media.location(uid).write_bytes(b"fixture")
    instance.drafts.add(uid)
    instance.state["busy"] = True
    assert request(instance, "askRich", text="pending", images=[uid])["busy"]
    assert uid in instance.drafts
    instance.bus = Mock()
    instance.bus.get_name_owner.return_value = None
    with patch.object(bridge.GLib, "timeout_add") as display:
        assert "notice" in request(instance, "handoff", op="ask", text="pending")
        instance.state["busy"] = False
        assert "notice" in request(instance, "handoff", op="ask", text="a" * 12001)
        display.assert_not_called()
    assert "notice" in request(instance, "askRich", text="a" * 12001, images=[uid])
    assert uid in instance.drafts
    row = request(instance, "askRich", text="Describe", images=[uid], screen=True)["turns"][-1]
    assert row["screen"] and uid not in instance.drafts
    assert "sid" not in request(instance, "state")
    simulate(instance, [{"delta": "One"}, {"delta": " two"}, {"code": 0, "answer": "One two"}])
    assert instance.state["turns"][-1]["a"] == "One two"
    row = request(instance, "askRich", text="Explain\n\nA passage", images=[], selection=True)["turns"][-1]
    assert row["selection"]
    assert thread.call_args.kwargs["args"][0]["selection"]
    simulate(instance, [{"delta": "First half"}, {"code": 0, "answer": "First half"}])
    assert not instance.state["busy"]
    assert json.loads(bridge.FILE.read_text())["turns"][-1]["selection"]
    assert request(instance, "new")["turns"] == []
    assert not instance.state["sid"]

    for source in ({"images": [uid]}, {"images": [], "selection": True}):
        request(instance, "askRich", text="latest tide times", **source)
        simulate(instance, [{"code": 0, "answer": "Example"}])
        request(instance, "askRich", text="sources?", images=[])
        assert not thread.call_args.kwargs["args"][0].get("previous")
        simulate(instance, [{"code": 0, "answer": "Done"}])

    instance.state.update(ready=time.time() + 30)
    request(instance, "ask", text="fixture")
    instance.cancel = True
    instance.run({"text": "Example"})
    assert instance.state["turns"][-1]["a"] == "Stopped."
    assert not instance.state["busy"]
    instance.state["ready"] = 0

    request(instance, "askRich", text="Example", images=[])
    simulate(instance, [{"delta": "Partial"}, {"code": 1}])
    assert not instance.state["busy"]
    assert instance.state["turns"][-1]["a"] == "Partial"
    assert instance.state["turns"][-1]["error"]

    for _ in range(63):
        request(instance, "askRich", text="Example", images=[])
        simulate(instance, [{"code": 0, "answer": "Done"}])
    assert len(instance.state["turns"]) == 60
    snapshot = json.loads(instance.chat_state(""))
    assert "sid" not in snapshot and "pid" not in snapshot
    instance.state["turns"][-1]["a"] += "!"
    delta = json.loads(instance.chat_state(snapshot["rev"]))
    assert delta["append"] == "!" and "turns" not in delta
    instance.state["turns"][-1]["a"] = "Replacement"
    replace = json.loads(instance.chat_state(delta["rev"]))
    assert replace["patch"]["a"] == "Replacement" and "append" not in replace
    for rows in ([], [{"a": "partial"}], [{"a": "", "imageStatus": "loading"}]):
        bridge.FILE.write_text(json.dumps({"busy": True, "turns": rows}))
        restored = bridge.load_state(bridge.FILE)
        assert not restored["busy"]
        if rows:
            last = restored["turns"][-1]
            assert last["error"] and last["a"].startswith(rows[-1]["a"])
            assert "interrupted" in last["a"] and "imageStatus" not in last
print("Rejected drafts, input provenance, cancellation, capped history and patch delivery passed")
