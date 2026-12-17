"""Replay the installed Hermes GatewayChatView against an in-memory transport.

Run from the checkout with the Hermes sources on PYTHONPATH. No real gateway,
model, credentials, saved conversations, or desktop bus are used.
"""
import asyncio
from contextlib import asynccontextmanager, redirect_stderr
import io
import json
import os
from pathlib import Path
import sys
import tempfile
from unittest.mock import AsyncMock, patch


ROOT = Path(__file__).resolve().parents[2]
SID = "fixture"
PROMPT = dict(kind="clarify", prompt_id="p1", question="Which tide?",
              choices=["High", "Low"], execution_generation=4)
STARTED = dict(admission_id="original", status="started", execution_generation=4)


class Transport:
    def __init__(self, *, prompts=(), pending=(), resolved=True, again=False):
        self.events = asyncio.Queue()
        self.calls = []
        self.prompts = list(prompts)
        self.pending = list(pending)
        self.resolved = resolved
        self.again = again

    def event(self, kind, payload, admission="original"):
        self.events.put_nowait(dict(params=dict(
            session_id=SID, type=kind, admission_id=admission,
            payload=payload, execution_generation=4,
        )))

    async def rpc(self, method, **kw):
        self.calls.append((method, kw))
        if method in ("session.create", "session.resume"):
            return dict(stored_session_id=SID, info=dict(profile_name="daily", model="fixture"),
                        pending=self.pending, prompts=self.prompts, execution_generation=4,
                        messages=[dict(role="user", content=(ROOT / "miso/capabilities.txt").read_text())])
        if method == "prompt.submit":
            if self.prompts:
                # A second submission goes behind the original in the gateway queue.
                self.event("message.complete", dict(outcome="completed", text="Extra turn"), "duplicate")
                return {"admission_id": "duplicate"}
            self.event("clarify.request", PROMPT)
            return {"admission_id": "original"}
        if method == "clarify.respond":
            if not self.resolved:
                return dict(status="already_resolved", prompt_id="p1")
            self.event("clarify.settled", dict(prompt_id="p1"))
            if self.again:
                self.event("clarify.request", dict(PROMPT, prompt_id="p2", question="Which day?"))
            else:
                self.event("message.delta", dict(text="Right reply"))
                self.event("message.complete", dict(outcome="completed", text="Right reply."))
            return dict(status="resolved", prompt_id="p1")
        if method == "prompt.receipt":
            return dict(result=dict(completed=True))
        if method == "session.stats":
            return dict(context_tokens=100, context_length=2048)
        raise AssertionError(method)

    def requests(self, method):
        return [kw for name, kw in self.calls if name == method]


class AnswerTransport(Transport):
    def __init__(self):
        super().__init__()
        self.stats = {"context_tokens": 100, "context_length": 2048}
        self.messages = []
        self.staged = []
        self.attachment_bytes = []
        self.optional_notice = False
        self.empty_history = False
        self.completion = "Here is the answer."

    async def rpc(self, method, **kw):
        if method == "prompt.submit":
            self.calls.append((method, kw))
            for item in kw.get("attachments", []):
                assert item["mime"] == "image/jpeg"
                path = Path(item["path"])
                assert path.is_relative_to(Path.home())
                self.staged.append(path)
                self.attachment_bytes.append(path.read_bytes())
            self.event("message.delta", dict(text="Unrelated"), "someone-else")
            if self.optional_notice:
                self.event("status.update", dict(text=None))
            self.event("message.delta", dict(text="Checking."))
            self.event("tool.start", dict(tool_name="web_search"))
            self.event("tool.complete", dict(tool_name="web_search"))
            self.event("message.delta", dict(text="Here is the answer."))
            self.event("session.usage", dict(context_tokens=90, context_length=2048))
            self.event("message.complete", dict(outcome="completed", text=self.completion))
            # Exercise events queued before the submission receipt.
            await asyncio.sleep(0)
            return {"admission_id": "original"}
        if method == "session.stats":
            self.calls.append((method, kw))
            return self.stats
        result = await super().rpc(method, **kw)
        if method == "session.resume" and self.requests("prompt.submit"):
            result["messages"] = self.messages
        if method == "session.resume" and self.empty_history:
            result["messages"] = []
        return result


async def turn(worker, transport, **req):
    @asynccontextmanager
    async def connect():
        yield transport

    emitted = []
    with (
        patch.object(worker, "connect_gateway", connect),
        patch.object(worker, "fetch_evidence", AsyncMock(side_effect=AssertionError("unexpected network"))),
        patch.object(worker, "publish", lambda **message: emitted.append(message)),
        patch.object(sys, "stdin", io.StringIO(json.dumps(req) + "\n")),
        redirect_stderr(io.StringIO()),
    ):
        await asyncio.wait_for(worker.main(), 5)
    return emitted


async def exercise(worker):
    reply = dict(sid=SID, text="High", pid="p1")
    waiting = dict(prompts=[PROMPT], pending=[STARTED])
    gateway = Transport(**waiting)
    result = await turn(worker, gateway, **reply)
    assert not gateway.requests("prompt.submit"), "clarification created a duplicate turn"
    assert gateway.requests("clarify.respond") == [
        dict(prompt_id="p1", answer="High", execution_generation=4, session_id=SID)
    ]
    assert result[-1]["answer"] == "Right reply." and result[-1]["code"] == 0
    assert gateway.requests("prompt.receipt")[0]["admission_id"] == "original"

    gateway = Transport()
    result = await turn(worker, gateway, text="Tell me about the tides")
    question, = [m for m in result if m.get("question")]
    assert question["pid"] == "p1" and "High" in question["question"] and "Low" in question["question"]
    assert len(gateway.requests("prompt.submit")) == 1

    gateway = Transport(**waiting, again=True)
    result = await turn(worker, gateway, **reply)
    assert [m["pid"] for m in result if m.get("question")] == ["p2"]
    assert not gateway.requests("prompt.submit")

    for gateway in (Transport(), Transport(**waiting, resolved=False),
                    Transport(prompts=[PROMPT], pending=[dict(STARTED, execution_generation=5)])):
        result = await turn(worker, gateway, **reply)
        assert not gateway.requests("prompt.submit")
        assert result[-1]["code"] and "Hermes" in result[-1]["answer"]

    gateway = Transport(**waiting)
    result = await turn(worker, gateway, sid=SID, text="Unrelated question")
    assert not gateway.requests("prompt.submit") and not gateway.requests("clarify.respond")
    assert [m["pid"] for m in result if m.get("question")] == ["p1"]
    print("Hermes replay passed for new, answered, repeated, stale and recovered clarifications")


async def replies(worker):
    import media
    sample = (ROOT / "reader/tests/code0.png").read_bytes()
    uid = media.ingest_bytes(sample)
    gateway = AnswerTransport()
    result = await turn(worker, gateway, text="Explain this screen", screen=True, images=[uid])
    assert result[-1]["answer"] == "Checking.\n\nHere is the answer."
    assert gateway.attachment_bytes == [media.image_bytes(uid)]
    assert not any(p.exists() for p in gateway.staged)
    assert media.location(uid).exists()
    assert "Read the attached screenshot" in gateway.requests("prompt.submit")[0]["text"]

    passage = 'A quote.\n\nSecond "paragraph".'
    gateway = AnswerTransport()
    result = await turn(worker, gateway, text="Explain this.\n\n" + passage, selection=True)
    text = gateway.requests("prompt.submit")[0]["text"]
    assert json.loads(text.splitlines()[-1]) == {"quoted_text": passage}
    assert result[-1]["used"] == 100
    assert "".join(m.get("delta", "") for m in result) == result[-1]["answer"]

    for stats, messages in (
        ({}, []),
        ({"context_tokens": "unavailable", "context_length": 2048}, []),
        (None, [None, {"role": "assistant", "tool_calls": [None, "incomplete"]}]),
    ):
        gateway = AnswerTransport()
        gateway.stats, gateway.messages = stats, messages
        result = await turn(worker, gateway, text="Explain this")
        assert result[-1]["answer"] == "Checking.\n\nHere is the answer."
        assert result[-1]["used"] == 90 and result[-1]["limit"] == 2048, result[-1]
    assert result[-1]["lookup"] == "search"
    assert not gateway.requests("session.resume")

    gateway = AnswerTransport()
    gateway.empty_history = True
    result = await turn(worker, gateway, sid=SID, text="One more example")
    assert "Bun protocol" in gateway.requests("prompt.submit")[0]["text"]
    assert result[-1]["code"] == 0

    gateway = AnswerTransport()
    gateway.optional_notice = True
    result = await turn(worker, gateway, text="Plain question")
    assert result[-1]["code"] == 0

    gateway = AnswerTransport()
    gateway.completion = "Checking.\r\n<think>private</think>[[images:Ocean waves]]\nHere is the revised answer."
    result = await turn(worker, gateway, text="Explain tides")
    assert result[-1]["answer"] == "Checking.\n\nHere is the revised answer."
    assert [msg["image_query"] for msg in result if "image_query" in msg] == ["Ocean waves"]
    print("Real event buffering, image staging, selection and optional metadata passed")


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT / "miso"))
    with tempfile.TemporaryDirectory() as home:
        profile = Path(home) / ".hermes/profiles/daily"
        profile.mkdir(parents=True)
        with patch.dict(os.environ, {"HOME": home, "HERMES_HOME": str(profile),
                                    "PATH": os.environ["PATH"]}, clear=True):
            import worker
            asyncio.run(exercise(worker))
            asyncio.run(replies(worker))
