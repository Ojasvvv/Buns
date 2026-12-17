class PublicText:
    """Hold back a leading provider reasoning envelope, including split tag boundaries."""

    def __init__(self):
        self.prefix = ""
        self.end = None
        self.visible = False
        self.image_query = None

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
            # A gallery request is metadata only at the start of a segment.
            # Wait for split delimiters without buffering ordinary answers.
            marker = "[[images:"
            if marker.startswith(start.lower()):
                return ""
            if start.lower().startswith(marker):
                query, end, rest = start[len(marker):].partition("]]")
                if end and "\n" not in query:
                    # Repeated markers are still metadata. Only fetch the
                    # first nonempty topic, even across split tokens.
                    self.image_query = self.image_query or query.strip()
                    self.prefix = rest
                    continue
                if "\n" not in query and len(query) <= 120:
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
                # Preserve Markdown indentation, even when whitespace and the
                # first token arrive separately. Drop blank envelope lines.
                return self.prefix.lstrip("\r\n")

    def finish(self):
        """Release ambiguous punctuation only after the stream has ended."""
        if self.visible or self.end:
            return ""
        literal = self.prefix.strip()
        if literal.startswith("<") or literal in ("[", "[["):
            return literal
        return ""
