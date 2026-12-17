"""Exercise real bridge state transitions with isolated state and no gateway."""
import json
from pathlib import Path
import subprocess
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
    sample = Path(__file__).with_name("code0.png").read_bytes()
    uid = media.ingest_bytes(sample)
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
    media.location(uid).write_bytes(b"incomplete")
    rejected = request(instance, "askRich", text="Check all", images=[uid])
    assert "notice" in rejected and uid in instance.drafts
    assert not instance.state["busy"] and not instance.state["turns"]
    assert media.ingest_bytes(sample) == uid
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

    for result, expected in (
        ("Partial answer.", "Checking.\n\nPartial answer."),
        ("Partial answer.\n\nTool failed.", "Checking.\n\nPartial answer.\n\nTool failed."),
        ("Tool failed.", "Checking.\n\nPartial answer.\n\nTool failed."),
    ):
        request(instance, "askRich", text="Example", images=[])
        simulate(instance, [{"delta": "Checking.\n\nPartial answer."}, {"code": 1, "answer": result}])
        saved = bridge.load_state(bridge.FILE)["turns"][-1]
        assert saved["error"] and saved["a"] == expected, saved["a"]

    # Clarifications belong to the session in which Hermes requested them.
    instance.state.update(sid="existing", pid="question-id", rotate=True)
    public = json.loads(instance.chat_state(""))
    assert public.get("needsAnswer") and "pid" not in public
    for payload in ({"retry": True}, {"selection": True}, {"screen": True}):
        assert "notice" in request(instance, "askRich", text="Old question", images=[], **payload)
        assert instance.state["pid"] == "question-id"
    with patch.object(bridge, "switching_to_cloudflare", return_value=False):
        request(instance, "askRich", text="The second option", images=[])
    follow = thread.call_args.kwargs["args"][0]
    assert follow["sid"] == "existing" and follow["pid"] == "question-id"
    assert not follow["carry"]
    # Stop while starting the worker, before any answer reached Hermes.
    stalled = Mock()
    stalled.wait.side_effect = [subprocess.TimeoutExpired("fixture", 1), 0]

    def cancelled_worker():
        instance.cancel = True
        return stalled

    instance.spare = None
    with patch.object(instance, "start_worker", cancelled_worker):
        instance.run(follow)
    stalled.kill.assert_called_once()
    stalled.stdin.write.assert_not_called()
    assert instance.state["pid"] == "question-id"
    assert bridge.load_state(bridge.FILE)["pid"] == "question-id"
    request(instance, "askRich", text="The first option", images=[])
    simulate(instance, [{"code": 0, "answer": "Thanks"}])

    # Inspect the actual session file while the worker still owns the turn.
    request(instance, "askRich", text="Explain", images=[])
    worker = instance.spare = Mock()
    worker.poll.return_value = None
    recovered = []

    def events():
        yield json.dumps({"sid": "resumable"})
        yield json.dumps({"delta": "Opening paragraph"})
        recovered.append(bridge.load_state(bridge.FILE))
        yield json.dumps({"code": 0, "answer": "Finished"})

    worker.stdout = events()
    instance.run({"text": "Explain"})
    assert recovered[0]["turns"][-1]["a"].startswith("Opening paragraph")
    assert recovered[0]["sid"] == "resumable"
    assert not recovered[0]["busy"]
    assert bridge.load_state(bridge.FILE)["turns"][-1]["a"] == "Finished"
    instance.state["sid"] = ""

    # Saving a new turn must succeed before we consume drafts or launch work.
    before = json.loads(json.dumps(instance.state))
    instance.drafts.add(uid)
    with patch.object(Path, "replace", side_effect=OSError("full disk")):
        thread.reset_mock()
        refused = request(instance, "askRich", text="Do this", images=[uid])
        assert "notice" in refused and instance.state == before
        assert uid in instance.drafts
        thread.assert_not_called()
        assert "notice" in request(instance, "new")
        assert instance.state == before
    request(instance, "askRich", text="Try again", images=[])
    with patch.object(Path, "replace", side_effect=OSError("full disk")):
        simulate(instance, [
            {"sid": "test", "model": "example"}, {"delta": "First"},
            {"code": 0, "answer": "First and last"},
        ])
    assert instance.state["turns"][-1]["a"] == "First and last"
    assert not instance.state["busy"] and json.loads(instance.chat_state(""))["warning"]
    instance.state["sid"] = ""

    for metadata in ({"limit": 4096}, {"used": None, "limit": "4096"}):
        request(instance, "askRich", text="Example", images=[])
        simulate(instance, [{"code": 0, "answer": "Complete", **metadata}])
        assert not instance.state["busy"] and instance.state["turns"][-1]["a"] == "Complete"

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

with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "session.json"
    for broken in ('{"turns":[', 'null', '{"turns":null}', '{"turns":[null]}', '{"turns":[{"a":42}]}'):
        path.write_text(broken)
        restored = bridge.load_state(path)
        assert not restored["busy"] and restored["turns"] == []
        assert any(p.read_text() == broken for p in path.parent.glob('session.*.bak'))
print("Checkpoint recovery and preservation of unreadable history passed")
