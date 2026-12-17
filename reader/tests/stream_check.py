"""Replay gateway events without connecting to Hermes."""

import sys
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "miso"))
with patch.dict(
    sys.modules,
    {
        "hermes_constants": Mock(),
        "hermes_cli.gateway_client": Mock(),
        "hermes_cli.gateway_chat_view": Mock(GatewayChatView=object),
    },
):
    import worker


def replay(before, after, final):
    visible = ""

    def publish(**message):
        nonlocal visible
        if message.get("clear"):
            visible = ""
        visible += message.get("delta", "")

    with patch.object(worker, "publish", publish):
        sink = worker.Sink()
        sink.on_text_delta(before)
        sink.on_tool_progress("tool.started", "web_search")
        sink.on_tool_progress("tool.completed", "web_search")
        assert visible == before, repr(visible)
        sink.on_text_delta("<think>hidden</think>" + after)
        assert visible == before + "\n\n" + after
        sink.emit_result({"final_response": final}, "fixture", 0)
        return sink.final["answer"]


assert replay("Part one.", "Part two.", "Part two.") == "Part one.\n\nPart two."
assert replay("First", "Second", "First\n\nSecond") == "First\n\nSecond"
assert replay("First", "Second paragraph", "Second") == "First\n\nSecond paragraph"
print("Tool boundaries, duplicate settlement and truncated final passed")

import bridge
import threading
import time


def interrupted(cancel):
    app = bridge.Bridge.__new__(bridge.Bridge)
    row = dict(q="Example", a="")
    app.state = dict(bridge.fresh(), busy=True, turns=[row])
    app.lock = threading.RLock()
    app.worker_lock = threading.Lock()
    app.cancel = False
    app.seen = time.monotonic()
    app.save = app.notify_change = app.prepare_worker = Mock()
    app.spare = Mock()
    app.spare.poll.return_value = None

    def events():
        yield '{"delta":"Keep this paragraph."}'
        app.cancel = cancel

    app.spare.stdout = events()
    with patch.object(threading, "Thread"):
        app.run(dict(text="Example"))
    assert not app.state["busy"] and row["error"]
    assert row["a"].startswith("Keep this paragraph."), row["a"]
    return row["a"]


assert "Stopped" in interrupted(True)
assert "disconnected" in interrupted(False)
print("Interrupted and disconnected turns retained partial output")


def model_turn(parts, final):
    events = []
    with patch.object(worker, "publish", lambda **event: events.append(event)):
        sink = worker.Sink()
        for part in parts:
            sink.on_text_delta(part)
        sink.emit_result({"final_response": final}, "fixture", 0)
    return (
        [e["image_query"] for e in events if "image_query" in e],
        "".join(e.get("delta", "") for e in events),
        sink.final["answer"],
    )


request = "[[images:Series and parallel circuits]]\n"
answer = "A series circuit has a single path."
assert model_turn(
    list("<think>hidden</think>" + request + answer), request + answer
) == (["Series and parallel circuits"], answer, answer)
assert model_turn([], request + answer) == (
    ["Series and parallel circuits"],
    "",
    answer,
)
assert model_turn(list(answer), answer) == ([], answer, answer)
assert model_turn(["Hello!"], "Hello!") == ([], "Hello!", "Hello!")
print(
    "Model-selected image requests, split tokens, final-only and ordinary replies passed"
)

# A gateway can settle on a prefix spanning earlier tool calls.
assert replay("First", "Second paragraph", "First\n\nSecond") == "First\n\nSecond paragraph"
assert replay("First", "Second", "First") == "First\n\nSecond"
assert replay("First", "Second", "First\n\nSecond (verified)") == "First\n\nSecond (verified)"
assert replay("First", "Second", "Second (verified)") == "First\n\nSecond (verified)"
with patch.object(worker, "publish"):
    sink = worker.Sink()
    for piece in ("First", "Middle"):
        sink.on_text_delta(piece)
        sink.on_tool_progress("tool.started", "lookup")
    sink.on_text_delta("Last.")
    sink.emit_result({"final_response": "Middle\n\nLast."}, "fixture", 0)
    assert sink.final["answer"] == "First\n\nMiddle\n\nLast."
assert model_turn(["["], "[")[-1] == "["
assert model_turn(["<think>hidden</think>["], "<think>hidden</think>[")[-1] == "["
print("Partial settlements across multiple tools and literal bracket replies passed")

sources = [{"url": "https://example.org/source"}]
for explanation in (
    "Offline readers cannot browse the web. They can still display saved pages.",
    "The device has no access to real-time data. It synchronizes at night.",
):
    assert worker.cited_answer(explanation, sources).startswith(explanation)
assert "example.org/source" in worker.cited_answer("", sources)
print("Search citations retain explanations about offline devices")
assert "could not confirm" in worker.cited_answer("I cannot browse the web.", sources)

for literal in ["<", "<a", "<th", "[", "[["]:
    assert model_turn([literal], "")[-1] == literal, literal
    assert model_turn([], literal)[-1] == literal, literal
assert model_turn(["<think>still private"], "")[-1] == ""
assert model_turn([], "[[images:incomplete")[-1] == ""
assert model_turn(["    indented code"], "    indented code")[-1] == "    indented code"

# A longer URL containing the returned URL is not a citation for that source.
assert "Search results" in worker.cited_answer("[Different page](https://example.org/source-2)", sources)
assert "Search results" not in worker.cited_answer("[Page](https://example.org/source)", sources)
assert "Search results" not in worker.cited_answer("See https://example.org/source.", sources)
odd_url = "https://example.org/data)1"
assert "(<" + odd_url + ">)" in worker.cited_answer("Found.", [{"url": odd_url}])

assert worker.usage_counts({"last_prompt_tokens": "unknown"}, {"context_tokens": 1024, "context_length": 4096}) == (1024, 4096)
assert worker.usage_counts(None, {"context_length": [], "context_tokens": -1}) == (0, 0)
assert worker.lookup_kind([None, {"role": "assistant", "tool_calls": [None, 1, {"function": "invalid"}]}]) == "none"
batch = {"function": {"name": "tool_call", "arguments": {"calls": [None, {"name": "web_extract"}]}}}
assistant = {"role": "assistant", "tool_calls": [batch]}
assert worker.lookup_kind([assistant]) == "read"
assert worker.lookup_kind([assistant, {"role": "user"}]) == "none"
assert worker.lookup_kind({}, ["web_search"]) == "search"
print("Optional counters and current-turn tool summaries passed")
