"""One local desktop conversation shared between KRunner and Overview."""

import dbus, dbus.service, dbus.mainloop.glib
from gi.repository import GLib
import uuid, threading, subprocess, time, signal, os, json, sys, math, yaml
from urllib.parse import urlparse
from pathlib import Path
from runtime import command, profile

NAME = "io.github.miso.KRunner"
ROOT = Path(__file__).resolve().parent
FILE = profile / "miso-session.json"


def switching_to_cloudflare(state):
    # A resumed gateway session keeps the old provider even after a config change.
    if not state.get("sid"):
        return False
    try:
        model = yaml.safe_load((profile / "config.yaml").read_text())["model"]
        return (
            model.get("default") == "@cf/zai-org/glm-4.7-flash"
            and urlparse(model["base_url"]).hostname == "api.cloudflare.com"
            and state.get("model") != model["default"]
        )
    except OSError, ValueError, KeyError, TypeError, AttributeError, yaml.YAMLError:
        return False


def groq_limit(model):
    if "gpt-oss-120b" not in model:
        return False
    try:
        config = yaml.safe_load((profile / "config.yaml").read_text())["model"]
        return urlparse(config.get("base_url") or "").hostname == "api.groq.com"
    except OSError, ValueError, KeyError, TypeError, AttributeError, yaml.YAMLError:
        return False


def cooldown(used, rotate):
    # Estimate bucket refill from the previous prompt and the likely next prompt.
    upcoming = 5600 if rotate else max(5500, used) + 450
    return min(60, math.ceil(max(0, used + upcoming + 300 - 8000) * 60 / 8000))


def fresh():
    return dict(
        sid="",
        turns=[],
        used=0,
        limit=0,
        busy=False,
        status="",
        rotate=False,
        pid="",
        model="",
    )


def rollover(used, limit, model):
    # A Groq per-minute allowance below the model context also caps one request.
    return bool(
        (limit and used >= 0.65 * limit) or (used >= 6400 and groq_limit(model))
    )


def handoff(turns):
    rows = [
        {"question": x["q"][:250], "reply": x["a"][:420]}
        for x in turns
        if not x.get("error")
    ][-2:]
    return (
        "Excerpt from the previous chat for context only. Do not repeat earlier actions.\n"
        + json.dumps(rows, ensure_ascii=False)
    )


class Bridge(dbus.service.Object):
    def __init__(self, bus):
        self.bus = bus
        self.lock = threading.RLock()
        self.proc = None
        self.cancel = False
        self.seen = 0
        self.pending = 0
        self.drafts = set()
        self.reported = None
        self.state = fresh()
        if FILE.exists():
            self.state.update(json.loads(FILE.read_text()))
            if self.state.get("model") == "@cf/zai-org/glm-4.7-flash":
                for t in self.state["turns"]:
                    if t.get("continued") and "reason" not in t:
                        t["reason"] = "provider"
                        break
            if self.state["busy"]:
                self.state.update(busy=False, status="Disconnected")
                self.state["turns"][-1].update(
                    error=True,
                    a="Connection interrupted. Check Hermes before repeating this task.",
                )
        super().__init__(
            dbus.service.BusName(NAME, bus=bus, do_not_queue=True), "/Miso"
        )

    def save(self):
        tmp = FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.state, ensure_ascii=False))
        tmp.replace(FILE)

    def asset(self, op, text):
        import media, io, base64
        from PIL import Image

        try:
            val = json.loads(text)
            saved = {i for t in self.state["turns"] for i in t.get("images", [])}
            if op == "discard":
                for uid in self.drafts - saved:
                    media.location(uid).unlink(missing_ok=True)
                self.drafts.clear()
                return "{}"
            if op == "export":
                if len(val) > 2000000 or not val.startswith("<svg"):
                    raise ValueError()
                folder = Path(
                    GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD)
                )
                name = "Bun-diagram-" + uuid.uuid4().hex[:8] + ".svg"
                with (folder / name).open("x") as f:
                    f.write(val)
                return json.dumps(dict(file=name))
            if op == "ingest":
                uid = media.ingest(val)
                self.drafts.add(uid)
                return json.dumps(dict(id=uid))
            if val not in saved | self.drafts:
                raise ValueError()
            raw = media.read(val)
            if op == "thumb":
                with Image.open(io.BytesIO(base64.b64decode(raw))) as im:
                    im.thumbnail((240, 200))
                    buf = io.BytesIO()
                    im.save(buf, format="JPEG", quality=87)
                    raw = base64.b64encode(buf.getvalue()).decode()
            return json.dumps(dict(data=raw))
        except Exception:
            return json.dumps(dict(notice="Could not process this file."))

    def allowed(self, sender):
        for name in ("org.kde.krunner", "org.kde.KWin"):
            try:
                if self.bus.get_name_owner(name) == sender:
                    return True
            except dbus.DBusException:
                pass
        return False

    @dbus.service.method(
        NAME, in_signature="ss", out_signature="s", sender_keyword="sender"
    )
    def Request(self, op, text, sender=None):
        if not self.allowed(sender):
            raise dbus.exceptions.DBusException("Requires KDE desktop")
        with self.lock:
            self.seen = time.monotonic()
            st = self.state
            via_hot = op == "handoff"
            images = []
            if op == "handoffPending":
                pending = self.pending > time.monotonic()
                self.pending = 0
                return json.dumps(dict(pending=pending))
            if op == "handoff":
                if self.bus.get_name_owner("org.kde.KWin") != sender:
                    raise ValueError()
                data = json.loads(text)
                if data.get("op") not in ("ask", "state", "new"):
                    raise ValueError()
                op, text = data["op"], data["text"]

                def display():
                    self.pending = time.monotonic() + 3
                    self.bus.get_object(
                        "org.kde.krunner", "/App", introspect=False
                    ).query(
                        text if op=="state" and text.startswith("?? ") else "??",
                        dbus_interface="org.kde.krunner.App",
                        reply_handler=lambda: None,
                        error_handler=lambda e: None,
                    )
                    return False

                GLib.timeout_add(280, display)
                if op == "state" or st["busy"]:
                    return '{"ok":true}'
            if op in ("ingest", "image", "thumb", "export", "discard"):
                return self.asset(op, text)
            if op == "chatState":
                last = st["turns"][-1] if st["turns"] else {}
                rev = str(
                    hash(
                        (
                            len(st["turns"]),
                            last.get("id"),
                            last.get("a"),
                            st["status"],
                            st["busy"],
                            st["used"],
                        )
                    )
                )
                if rev == text:
                    return json.dumps(dict(unchanged=True, busy=st["busy"]))
                result = {k: v for k, v in st.items() if k not in ("sid", "pid")}
                if last.get("id") and self.reported == (text, last["id"]):
                    result.pop("turns")
                    result["patch"] = last
                self.reported = (rev, last.get("id"))
                result.update(rev=rev)
                return json.dumps(result, ensure_ascii=False)
            if op == "askRich":
                import media

                try:
                    data = json.loads(text)
                    images = data["images"]
                    if not isinstance(images, list) or len(images) > media.MAX_COUNT:
                        raise ValueError()
                    if images and st["pid"]:
                        return json.dumps(
                            {
                                "notice": "Answer the pending clarification with text first."
                            }
                        )
                    for uid in images:
                        p = media.location(uid)
                        if not p.is_file() or p.is_symlink():
                            raise ValueError()
                    text = data["text"]
                    if not isinstance(text, str) or not text.strip():
                        raise ValueError()
                    self.drafts.difference_update(images)
                    op = "ask"
                except Exception:
                    return json.dumps(
                        {"notice": "Check the prompt and reattach missing images."}
                    )
            if op in ("ask", "new") and st["busy"]:
                return json.dumps(
                    {
                        "notice": "Still working. Your draft is saved below.",
                        "busy": True,
                    }
                )
            if op == "stop" and st["busy"]:
                self.cancel = True
                st["status"] = "Stopping"
                if self.proc and self.proc.poll() is None:
                    self.proc.send_signal(signal.SIGINT)
            elif op == "new" and not st["busy"]:
                ready = st.get("ready", 0)
                self.state = st = fresh()
                st["ready"] = ready
                self.save()
            elif op == "ask" and text.strip() and not st["busy"]:
                text = str(text).strip()
                if len(text) > 12000:
                    return json.dumps(
                        {"notice": "Please shorten this message to 12,000 characters."}
                    )
                switch = switching_to_cloudflare(st)
                if switch:
                    st.update(rotate=True, ready=0, pid="")
                rotate = st["rotate"]
                req = dict(
                    text=text,
                    images=images,
                    sid="" if rotate else st["sid"],
                    carry=handoff(st["turns"]) if rotate else "",
                    pid=st["pid"],
                )
                if st["turns"] and not st["turns"][-1].get("error"):
                    from live_lookup import intent

                    last = st["turns"][-1]
                    req["previous"] = last.get("topic") or intent(last["q"])
                st["turns"].append(
                    dict(
                        q=text,
                        id=uuid.uuid4().hex,
                        images=images,
                        a="",
                        continued=rotate,
                        reason="provider" if switch else "limit" if rotate else "",
                    )
                )
                st.update(
                    status="Connecting", busy=True, turns=st["turns"][-60:], pid=""
                )
                self.cancel = False
                self.save()
                threading.Thread(target=self.run, args=(req,), daemon=True).start()
            if via_hot:
                return '{"ok":true}'
            return json.dumps(
                {k: v for k, v in st.items() if k not in ("sid", "pid")},
                ensure_ascii=False,
            )

    def run(self, req):
        s = self.state
        row = s["turns"][-1]
        result = None
        question = ""
        try:
            until = time.monotonic() + min(60, s.get("ready", 0) - time.time())
            while True:
                with self.lock:
                    if self.cancel:
                        s["pid"] = req.get("pid", "")
                        return
                    left = math.ceil(until - time.monotonic())
                    if left <= 0:
                        s["status"] = "Connecting"
                        break
                    s["status"] = f"Groq • sending in {left}s"
                time.sleep(0.2)
            p = subprocess.Popen(
                command(ROOT / "worker.py"),
                cwd=Path.home(),
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
            )
            with self.lock:
                self.proc = p
                if self.cancel:
                    p.terminate()
            p.stdin.write(json.dumps(req) + "\n")
            p.stdin.close()
            for line in p.stdout:
                try:
                    msg = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(msg, dict):
                    continue
                with self.lock:
                    if "sid" in msg:
                        s.update(sid=msg["sid"], rotate=False)
                        if msg.get("model"):
                            s["model"] = msg["model"]
                            self.save()
                    if "status" in msg:
                        s["status"] = msg["status"]
                    if msg.get("clear"):
                        row["a"] = ""
                    if msg.get("question"):
                        s["pid"] = msg["pid"]
                        question = msg["question"]
                    if msg.get("delta"):
                        row["a"] += msg["delta"]
                    if "code" in msg:
                        result = msg
            p.wait()
        except Exception:
            print("Bun worker unavailable", file=sys.stderr)
        finally:
            with self.lock:
                self.proc = None
                result = result or dict(
                    code=1,
                    answer="Gateway disconnected. Check Hermes before repeating this task.",
                )
                if question:
                    row.update(a=question)
                elif self.cancel or result["code"] == 130:
                    row.update(a="Stopped.", error=True)
                else:
                    row.update(
                        a=result["answer"] or row["a"] or "No answer returned.",
                        error=bool(result["code"]),
                    )
                if not row.get("error") and result.get("lookup"):
                    row["lookup"] = result["lookup"]
                    if result.get("topic"):
                        row["topic"] = result["topic"]
                if result.get("limit"):
                    s.update(used=result["used"], limit=result["limit"])
                    s["rotate"] = rollover(s["used"], s["limit"], s["model"])
                    if s["used"] and groq_limit(s["model"]):
                        s["ready"] = time.time() + cooldown(s["used"], s["rotate"])
                if row.get("error") and "HTTP 429" in row["a"]:
                    row["a"] = (
                        "Provider limit reached. Check any actions already taken before trying again."
                    )
                if row.get("error") and (
                    "too large" in row["a"].lower() or "413" in row["a"]
                ):
                    s["rotate"] = True
                s.update(status="", busy=False)
                self.save()
                if time.monotonic() - self.seen > 2 and not self.cancel:
                    subprocess.Popen(
                        [
                            "notify-send",
                            "-a",
                            "Bun",
                            "-i",
                            str(ROOT / "Bun.jpeg"),
                            "Bun",
                            "Reply ready. Type ?? in KRunner to reopen.",
                        ]
                    )


if __name__ == "__main__":
    os.umask(0o077)
    dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
    server = Bridge(dbus.SessionBus())
    GLib.MainLoop().run()
