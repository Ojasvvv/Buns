"""One local desktop conversation shared between KRunner and Overview."""

from voice import Voice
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
    except (OSError, ValueError, KeyError, TypeError, AttributeError, yaml.YAMLError):
        return False


def groq_limit(model):
    if "gpt-oss-120b" not in model:
        return False
    try:
        config = yaml.safe_load((profile / "config.yaml").read_text())["model"]
        return urlparse(config.get("base_url") or "").hostname == "api.groq.com"
    except (OSError, ValueError, KeyError, TypeError, AttributeError, yaml.YAMLError):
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


def load_state(path):
    state = fresh()
    if not path.exists():
        return state
    try:
        saved = json.loads(path.read_text())
        if not isinstance(saved, dict) or not isinstance(saved.get("turns", []), list):
            raise ValueError("Invalid chat history")
        for row in saved.get("turns", []):
            if not isinstance(row, dict) or not all(
                isinstance(row.get(field, ""), str) for field in ("q", "a")
            ):
                raise ValueError("Invalid chat entry")
            row.setdefault("q", "")
            row.setdefault("a", "")
    except ValueError:
        # Preserve the original bytes before the next successful save.
        backup = path.with_suffix(f".{uuid.uuid4().hex}.bak")
        path.rename(backup)
        print(f"Unreadable Bun history preserved as {backup.name}", file=sys.stderr)
        return state
    state.update(saved)
    turns = state["turns"]
    if state.get("model") == "@cf/zai-org/glm-4.7-flash":
        for turn in turns:
            if turn.get("continued") and "reason" not in turn:
                turn["reason"] = "provider"
                break
    for turn in turns:
        if turn.get("imageStatus") == "loading":
            if turn.get("a"):
                turn["imageStatus"] = "unavailable"
            else:
                turn.pop("imageStatus")
                turn["a"] = "Image search interrupted."
    if state["busy"]:
        state.update(busy=False, status="Disconnected")
        if turns:
            row = turns[-1]
            notice = "Connection interrupted. Check Hermes before repeating this task."
            row.update(error=True, a="\n\n".join(filter(None, (row.get("a"), notice))))
    return state


def public_state(state):
    result = {k: v for k, v in state.items() if k not in ("sid", "pid")}
    result["needsAnswer"] = bool(state.get("pid"))
    return result


def gallery_answer(row):
    if row.get("gallery"):
        return "Related images"
    if row.get("imageStatus") == "loading":
        return ""
    return "No images were available for this request."


def interrupted_answer(partial, detail):
    """Hermes may repeat its last visible paragraph with the failure notice."""
    if not partial or detail.startswith(partial):
        return detail
    before, boundary, last = partial.rpartition("\n\n")
    if last and (detail == last or detail.startswith(last + "\n")):
        return before + boundary + detail
    return partial + "\n\n" + detail


class Bridge(dbus.service.Object):
    save_failed = False

    def __init__(self, bus):
        self.bus = bus
        self.lock = threading.RLock()
        self.proc = None
        self.spare = None
        self.worker_lock = threading.Lock()
        self.waiters = []
        self.flush_pending = False
        self.cancel = False
        self.seen = 0
        self.pending = 0
        self.voice = None
        for shortcut in ("BunHandy", "disableInputCapture"):
            bus.add_signal_receiver(
                self.shortcut_event, dbus_interface="org.kde.kglobalaccel.Component",
                bus_name="org.kde.kglobalaccel", path="/component/kwin",
                member_keyword="event", arg1=shortcut,
            )
        self.capturing = False
        self.drafts = set()
        self.reported = None
        self.reported_answer = ""
        self.state = load_state(FILE)
        super().__init__(
            dbus.service.BusName(NAME, bus=bus, do_not_queue=True), "/Miso"
        )

    def start_worker(self):
        # One process per turn. Import Hermes before the prompt, but wait on
        # stdin before opening a gateway connection or creating a session.
        return subprocess.Popen(
            command(ROOT / "worker.py"), cwd=Path.home(),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True,
        )

    def prepare_worker(self):
        def prepare():
            with self.worker_lock:
                if self.spare is None or self.spare.poll() is not None:
                    try:
                        self.spare = self.start_worker()
                    except OSError:
                        self.spare = None
        threading.Thread(target=prepare, daemon=True).start()

    def notify_change(self):
        # Called with the state lock held. Combine bursts into one UI update.
        if self.waiters and not self.flush_pending:
            self.flush_pending = True
            GLib.timeout_add(16, self.flush_changes)

    def flush_changes(self):
        with self.lock:
            self.flush_pending = False
            waiting, self.waiters = self.waiters, []
        for reply in waiting:
            reply()
        return False

    @dbus.service.method(NAME, in_signature="ss", out_signature="s",
                         async_callbacks=("done", "failed"), sender_keyword="sender")
    def NextState(self, op, revision, done, failed, sender=None):
        if not self.allowed(sender):
            failed(dbus.exceptions.DBusException("Requires KDE desktop"))
            return
        with self.lock:
            raw = self.chat_state(revision, wait=True)
            if raw is not None:
                done(raw)
                return
            def deliver(timeout=False):
                with self.lock:
                    if timeout:
                        if deliver not in self.waiters:
                            return False
                        self.waiters.remove(deliver)
                    else:
                        GLib.source_remove(timer)
                    value = self.chat_state(revision)
                done(value)
                return False
            self.waiters.append(deliver)
            timer = GLib.timeout_add(600, deliver, True)

    @dbus.service.method(NAME, in_signature="ss", out_signature="s",
                         async_callbacks=("done", "failed"), sender_keyword="sender")
    def QuickAsk(self, op, unused, done, failed, sender=None):
        if self.bus.get_name_owner("org.kde.krunner") != sender or op not in ("selection", "screen"):
            failed(dbus.exceptions.DBusException("Requires KRunner"))
            return
        if self.capturing or self.state["busy"] or self.state["pid"]:
            done(json.dumps({"notice": "Finish the current Bun turn first."}))
            return
        self.capturing = True

        def deliver(result):
            self.capturing = False
            self.drafts.update(result.get("images", []))
            done(json.dumps(result, ensure_ascii=False))
            return False

        def collect():
            try:
                import quick
                result = quick.selection() if op == "selection" else quick.screen()
            except Exception:
                result = {"notice": "Bun couldn’t read that input. Try again."}
            GLib.idle_add(deliver, result)

        threading.Thread(target=collect, daemon=True).start()

    def shortcut_event(self, component, shortcut, timestamp, event=None):
        voice = self.voice
        if not voice:
            return
        # With Meta+Shift still held, KWin consumes Escape for its own
        # cancellation action. Honor that action even during transcription.
        if shortcut == "disableInputCapture" and event == "globalShortcutPressed":
            voice.cancel()
            return
        # KWin can generate release/press pairs during auto-repeat.
        if voice.stop.is_set() or shortcut != "BunHandy":
            return
        if voice.release_id:
            GLib.source_remove(voice.release_id)
            voice.release_id = 0
        if event == "globalShortcutReleased":
            def release():
                voice.release_id = 0
                if voice is self.voice:
                    voice.finish()
                return False
            voice.release_id = GLib.timeout_add(100, release)

    def save(self, candidate=None):
        tmp = FILE.with_suffix(".tmp")
        try:
            state = self.state if candidate is None else candidate
            tmp.write_text(json.dumps(state, ensure_ascii=False))
            tmp.replace(FILE)
        except OSError:
            if candidate is None:
                self.save_failed = True
            return False
        self.save_failed = False
        return True

    def asset(self, op, text):
        import media, io, base64
        from PIL import Image

        try:
            val = json.loads(text)
            saved = {i for t in self.state["turns"] for i in t.get("images", [])}
            saved.update(item["id"] for t in self.state["turns"] for item in t.get("gallery", []))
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
            if op == "pasteImage":
                # Only read an image on an explicit paste from KRunner.
                types = (
                    subprocess.check_output(
                        ["wl-paste", "--list-types"],
                        timeout=2,
                        stderr=subprocess.DEVNULL,
                    )
                    .decode()
                    .splitlines()
                )
                mime = next(
                    (
                        t
                        for t in ("image/png", "image/jpeg", "image/webp")
                        if t in types
                    ),
                    None,
                )
                if not mime:
                    return json.dumps(
                        dict(notice="Copy a PNG, JPEG or WebP image first.")
                    )
                import tempfile

                with tempfile.TemporaryFile() as buf:
                    subprocess.run(
                        ["wl-paste", "--no-newline", "--type", mime],
                        stdout=buf,
                        stderr=subprocess.DEVNULL,
                        check=True,
                        timeout=4,
                    )
                    if buf.tell() > media.LIMIT:
                        return json.dumps(dict(notice="Choose an image under 8 MiB."))
                    buf.seek(0)
                    preview = io.BytesIO()
                    uid = media.ingest_bytes(buf.read(), preview)
                self.drafts.add(uid)
                return json.dumps(dict(id=uid, preview=base64.b64encode(preview.getvalue()).decode()))
            if op == "ingest":
                preview = io.BytesIO()
                uid = media.ingest(val, preview)
                self.drafts.add(uid)
                return json.dumps(dict(id=uid, preview=base64.b64encode(preview.getvalue()).decode()))
            if val not in saved | self.drafts:
                raise ValueError()
            if op != "thumb":
                return json.dumps(dict(data=media.read(val)))
            with Image.open(io.BytesIO(media.image_bytes(val))) as im:
                im.draft("RGB", (240, 200))
                im.thumbnail((240, 200))
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=87)
                raw = base64.b64encode(buf.getvalue()).decode()
            return json.dumps(dict(data=raw))
        except Exception:
            return json.dumps(dict(notice="Could not process this file."))

    def chat_state(self, text, wait=False):
        st = self.state
        self.seen = time.monotonic()
        last = st["turns"][-1] if st["turns"] else {}
        rev = str(
            hash(
                (
                    len(st["turns"]),
                    last.get("id"),
                    last.get("a"),
                    bool(last.get("gallery")),
                    last.get("imageStatus"),
                    st["status"],
                    st["busy"],
                    st["used"],
                    bool(st["pid"]),
                    self.save_failed,
                )
            )
        )
        if rev == text:
            return None if wait and st["busy"] else json.dumps(dict(unchanged=True, busy=st["busy"]))
        result = public_state(st)
        if last.get("id") and self.reported == (text, last["id"]):
            result.pop("turns")
            answer = last.get("a") or ""
            if self.reported_answer and answer.startswith(self.reported_answer):
                result["patch"] = {k: v for k, v in last.items() if k != "a"}
                result["append"] = answer[len(self.reported_answer):]
            else:
                result["patch"] = last
        self.reported = (rev, last.get("id"))
        self.reported_answer = last.get("a") or ""
        if self.save_failed:
            result["warning"] = "Bun couldn’t save this conversation. Copy important replies before closing."
        result.update(rev=rev)
        return json.dumps(result, ensure_ascii=False)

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
            selection = screen = False
            via_hot = op == "handoff"
            images = []
            if op == "voice":
                if self.bus.get_name_owner("org.kde.KWin") != sender:
                    raise ValueError()
                if self.voice and self.voice.deadline > time.monotonic():
                    return "{}"
                if self.voice:
                    self.voice.cancel()
                self.voice = Voice()
                self.bus.get_object("org.kde.krunner", "/App", introspect=False).query(
                    "?? " + self.voice.token, dbus_interface="org.kde.krunner.App",
                    reply_handler=lambda: None, error_handler=lambda e: None,
                )
                return "{}"
            if op in ("claimVoice", "voiceResult", "cancelVoice", "voiceRelease"):
                if self.bus.get_name_owner("org.kde.krunner") != sender:
                    raise ValueError()
                voice = self.voice
                if not voice or text != voice.token:
                    return '{"expired":true}'
                if op == "cancelVoice" or time.monotonic() > voice.deadline:
                    voice.cancel()
                    self.voice = None
                    return '{"expired":true}'
                if op == "claimVoice":
                    if not voice.claimed:
                        voice.claimed = True
                        if not voice.stop.is_set():
                            voice.deadline = time.monotonic() + 90
                    return '{"ok":true}'
                if not voice.claimed:
                    return '{"expired":true}'
                if op == "voiceRelease":
                    voice.finish()
                    return "{}"
                # Only voiceResult consumes the outcome. Release and
                # duplicate handoff callbacks ignore the transcript.
                if voice.cancelled:
                    self.voice = None
                    return '{"cancelled":true}'
                if voice.result is None:
                    return json.dumps(dict(waiting=True, transcribing=voice.stop.is_set()))
                self.voice = None
                return json.dumps(voice.result)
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
                if op != "state" and st["busy"]:
                    return json.dumps({"notice": "Bun is still working. Try again shortly."})
                if op == "ask" and len(text.strip()) > 12000:
                    return json.dumps({"notice": "Please shorten this message to 12,000 characters."})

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

                if op == "state":
                    GLib.timeout_add(280, display)
                    return '{"ok":true}'
            if op in ("pasteImage", "ingest", "image", "thumb", "export", "discard"):
                return self.asset(op, text)
            if op == "chatState":
                return self.chat_state(text)
            if op == "askRich":
                import media

                try:
                    data = json.loads(text)
                    images = data["images"]
                    selection = data.get("selection") is True
                    screen = data.get("screen") is True
                    if not isinstance(images, list) or len(images) > media.MAX_COUNT:
                        raise ValueError()
                    if st["pid"] and (images or selection or screen or data.get("retry")):
                        return json.dumps(
                            {
                                "notice": "Answer the pending clarification with text first."
                            }
                        )
                    # Detect an incomplete cache entry before accepting the
                    # question and clearing its draft. The worker checks again.
                    for uid in dict.fromkeys(images):
                        media.image_bytes(uid)
                    text = data["text"]
                    if not isinstance(text, str) or not text.strip():
                        raise ValueError()
                    op = "ask"
                except Exception:
                    return json.dumps(
                        {"notice": "Check the prompt and reattach missing images."}
                    )
            if op in ("ask", "new") and st["busy"]:
                return json.dumps(
                    {
                        "notice": "Still working. Your draft is saved below." if op == "ask"
                        else "Wait for this reply to finish before starting a new chat.",
                        "busy": True,
                    }
                )
            if op == "stop" and st["busy"] and not self.cancel:
                self.cancel = True
                st["status"] = "Stopping"
                self.notify_change()
                worker = self.proc
                if worker and worker.poll() is None:
                    worker.send_signal(signal.SIGINT)

                    def stop_unresponsive():
                        # Never interrupt a replacement process or the shared gateway.
                        with self.lock:
                            if self.cancel and self.proc is worker and worker.poll() is None:
                                self.forced_stop = True
                                worker.kill()
                        return False

                    GLib.timeout_add(5000, stop_unresponsive)
            elif op == "new" and not st["busy"]:
                ready = st.get("ready", 0)
                st = fresh()
                st["ready"] = ready
                if not self.save(st):
                    return json.dumps({"notice": "Couldn’t reset the saved chat. Check available disk space."})
                self.state = st
            elif op == "ask" and text.strip() and not st["busy"]:
                text = str(text).strip()
                if len(text) > 12000:
                    return json.dumps(
                        {"notice": "Please shorten this message to 12,000 characters."}
                    )
                # Prepare a candidate snapshot. Keep the current chat untouched
                # if the write fails, including any active gallery lookup.
                st = dict(st, turns=st["turns"].copy())
                switch = not st["pid"] and switching_to_cloudflare(st)
                if switch:
                    st.update(rotate=True, ready=0, pid="")
                # A clarification can only be answered in the originating session.
                rotate = st["rotate"] and not st["pid"]
                req = dict(
                    text=text,
                    images=images,
                    selection=selection,
                    screen=screen,
                    sid="" if rotate else st["sid"],
                    carry=handoff(st["turns"]) if rotate else "",
                    pid=st["pid"],
                )
                if st["turns"] and not st["turns"][-1].get("error"):
                    from live_lookup import intent

                    last = st["turns"][-1]
                    # Follow-up lookups must respect the previous turn's input source.
                    if not (last.get("images") or last.get("selection") or last.get("screen")):
                        req["previous"] = last.get("topic") or intent(last["q"])
                if st["turns"] and st["turns"][-1].get("imageStatus") == "loading":
                    st["turns"][-1] = dict(st["turns"][-1], imageStatus="superseded")
                st["turns"].append(
                    dict(
                        q=text,
                        id=uuid.uuid4().hex,
                        images=images,
                        selection=selection,
                        screen=screen,
                        a="",
                        continued=rotate,
                        reason="provider" if switch else "limit" if rotate else "",
                    )
                )
                st.update(
                    status="Connecting", busy=True, turns=st["turns"][-60:], pid=""
                )
                if not self.save(st):
                    return json.dumps({"notice": "Bun couldn’t save your question. Check disk space and try again."})
                self.state = st
                self.drafts.difference_update(images)
                self.cancel = False
                threading.Thread(target=self.run, args=(req,), daemon=True).start()
            if via_hot:
                GLib.timeout_add(280, display)
                return '{"ok":true}'
            return json.dumps(
                public_state(st),
                ensure_ascii=False,
            )

    def find_images(self, req, row, query):
        # Only the current turn may receive a late result. Never block the worker.
        try:
            import web_images
            subject = web_images.topic(req, query)
            pictures = web_images.search(subject) if subject else []
        except Exception:
            pictures = []
        with self.lock:
            turns = self.state["turns"]
            if (not turns or turns[-1] is not row or self.cancel
                    or row.get("error") or self.state["pid"]):
                return
            if pictures:
                row["gallery"] = pictures
                row.pop("imageStatus", None)
            else:
                row["imageStatus"] = "unavailable"
            if not self.state["busy"] and not row.get("a"):
                row["a"] = gallery_answer(row)
                row.pop("imageStatus", None)
            self.notify_change()
            if not self.state["busy"]:
                self.save()

    def run(self, req):
        s = self.state
        row = s["turns"][-1]
        result = None
        question = ""
        requested_images = False
        submitted = False
        self.forced_stop = False
        next_checkpoint = 0
        try:
            until = time.monotonic() + min(60, s.get("ready", 0) - time.time())
            while True:
                with self.lock:
                    if self.cancel:
                        return
                    left = math.ceil(until - time.monotonic())
                    if left <= 0:
                        s["status"] = "Connecting"
                        break
                    s["status"] = f"Groq • sending in {left}s"
                time.sleep(0.2)
            with self.worker_lock:
                p, self.spare = self.spare, None
            if p is None or p.poll() is not None:
                p = self.start_worker()
            with self.lock:
                self.proc = p
                cancelled = self.cancel
            if cancelled:
                p.terminate()
                try:
                    p.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()
                return
            p.stdin.write(json.dumps(req) + "\n")
            p.stdin.close()
            submitted = True
            self.prepare_worker()
            for line in p.stdout:
                try:
                    msg = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(msg, dict):
                    continue
                with self.lock:
                    if self.cancel:
                        continue
                    if msg.get("image_query") and not requested_images:
                        requested_images = True
                        row["imageStatus"] = "loading"
                        threading.Thread(
                            target=self.find_images, args=(req, row, msg["image_query"]), daemon=True
                        ).start()
                    if "sid" in msg:
                        s.update(sid=msg["sid"], rotate=False)
                        if msg.get("model"):
                            s["model"] = msg["model"]
                            self.save()
                    if "status" in msg:
                        s["status"] = msg["status"]
                    if msg.get("question"):
                        s["pid"] = msg["pid"]
                        question = msg["question"]
                    if msg.get("delta"):
                        row["a"] += msg["delta"]
                        # Keep restart recovery useful without rewriting the
                        # entire history on every token.
                        now = time.monotonic()
                        if now >= next_checkpoint:
                            next_checkpoint = now + 2
                            self.save()
                    if "code" in msg:
                        result = msg
                    self.notify_change()
            p.wait()
        except Exception:
            print("Bun worker unavailable", file=sys.stderr)
        finally:
            with self.lock:
                self.proc = None
                # A failed launch or Stop before submission leaves the
                # original question waiting in Hermes.
                if not submitted:
                    s["pid"] = req.get("pid", "")
                result = result or dict(
                    code=1,
                    answer="Gateway disconnected. Check Hermes before repeating this task.",
                )
                result.setdefault("answer", "")
                partial = row["a"]
                if self.cancel or result["code"] == 130:
                    if question:
                        s["pid"] = ""
                    notice = ("Bun disconnected. Check Hermes for tasks still running."
                              if self.forced_stop else "Stopped.")
                    row.update(a=notice, error=True)
                elif question:
                    row.update(a=question)
                else:
                    row.update(
                        a=result["answer"] or row["a"] or (
                            gallery_answer(row) if requested_images and not result["code"]
                            else "No answer returned."
                        ),
                        error=bool(result["code"]),
                    )
                if row.get("imageStatus") == "unavailable" and not (result["answer"] or partial):
                    row.pop("imageStatus", None)
                if row.get("error") or question:
                    row.pop("gallery", None)
                    row.pop("imageStatus", None)
                if not row.get("error") and result.get("lookup"):
                    row["lookup"] = result["lookup"]
                    if result.get("topic"):
                        row["topic"] = result["topic"]
                # Optional usage metadata must never prevent a turn settling.
                used, limit = result.get("used"), result.get("limit")
                if type(used) is int and type(limit) is int and used >= 0 and limit > 0:
                    s.update(used=used, limit=limit)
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
                if row.get("error") or question:
                    row["a"] = interrupted_answer(partial, row["a"])
                s.update(status="", busy=False)
                self.notify_change()
                self.save()
                if time.monotonic() - self.seen > 2 and not self.cancel:
                    subprocess.Popen(
                        [
                            "notify-send",
                            "-a",
                            "Bun",
                            "-i",
                            str(ROOT / ("Bun.jpeg" if (ROOT / "Bun.jpeg").is_file() else "default-avatar.jpg")),
                            "Bun",
                            "Reply ready. Type ?? in KRunner to reopen.",
                        ]
                    )


if __name__ == "__main__":
    os.umask(0o077)
    dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
    server = Bridge(dbus.SessionBus())
    server.prepare_worker()
    GLib.MainLoop().run()
