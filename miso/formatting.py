class PublicText:
    """Hold back a leading provider reasoning envelope, including split tag boundaries."""

    def __init__(self):
        self.prefix = ""
        self.end = None
        self.visible = False

    def feed(self, delta):
        if self.visible:
            return delta
        self.prefix += delta
        while True:
            if self.end:
                pos = self.prefix.lower().find(self.end)
                if pos < 0:
                    self.prefix = self.prefix[-len(self.end) :]
                    return ""
                self.prefix = self.prefix[pos + len(self.end) :]
                self.end = None
            start = self.prefix.lstrip()
            if not start:
                return ""
            for tag in ("analysis", "think", "thinking", "reasoning"):
                opener = "<" + tag + ">"
                if opener.startswith(start.lower()) and len(start) < len(opener):
                    return ""
                if start[: len(opener)].lower() == opener:
                    self.end = "</" + tag + ">"
                    self.prefix = start[len(opener) :]
                    break
            else:
                self.visible = True
                return start
