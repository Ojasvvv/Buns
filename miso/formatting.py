"""Task-specific format selection. Evidence and model history stay in Hermes."""

import re, json


def topic(text):
    if re.search(
        r"\b(brief|short (?:answer|reply|explanation)|only|no (?:visual|chart|diagram|code)|plain text|one sentence|one line|no example)\b",
        text,
        re.I,
    ):
        return ""
    if not re.search(
        r"\b(explain|learn|teach|understand|visuali[sz]e|walk me through|how does|show me how)\b",
        text,
        re.I,
    ):
        return ""
    return next(
        (
            key
            for key in ("merge_sort", "binary_search", "virtual_memory", "eigenvalue")
            if key.replace("_", " ") in text.lower()
        ),
        "",
    )


def guide(text):
    t = topic(text)
    if not t:
        return ""
    if t == "virtual_memory":
        focus = 'Give a worked address translation, a page table, physical memory and virtual page differences. Include a bun block like {"v":1,"type":"memory_visualization","cells":[{"address":"VPN 0","value":"Frame 3"},{"address":"VPN 1","value":"Not present"}]}.'
    elif t == "eigenvalue":
        focus = (
            "Include a worked 2x2 example with matrices in LaTeX and a bun block such as "
            + json.dumps(
                dict(
                    v=1,
                    type="equation_derivation",
                    steps=[dict(tex=r"\det(A-\lambda I)=0", why="Find the roots.")],
                )
            )
        )
    else:
        focus = (
            "Use a runnable Python fence for implementation. For a playable trace use exactly this built-in example syntax, never invent a visualization API.\n```bun\n"
            + json.dumps(
                dict(v=1, type="interactive_example", mode=t, values=[8, 3, 6, 1])
            )
            + "\n```"
        )
    return (
        "\n\nReader guidance for this explanation. "
        + focus
        + " Deliver all parts of my question before finishing. Keep diagrams small (3–6 nodes)."
    )


def block(kind, **fields):
    return (
        "\n\n```bun\n"
        + json.dumps(
            dict(v=1, type=kind, **fields), ensure_ascii=False, separators=(",", ":")
        )
        + "\n```\n"
    )


def supplement(question, answer):
    """Append independent local practice material when a lesson omitted a usable widget."""
    subject = topic(question)
    if not subject or not answer or len(answer) < 150 or answer.count("```") % 2:
        return ""
    blocks = []
    for match in re.finditer(
        r"^```bun\n((?:(?!^```).){1,120000}?)\n```\s*$", answer, re.S | re.M
    ):
        try:
            value = json.loads(match[1])
            if isinstance(value, dict) and value.get("v") == 1:
                blocks.append(value)
        except ValueError, RecursionError:
            pass
    kinds = [b.get("type") for b in blocks]
    extra = ""
    if subject == "virtual_memory":
        if "memory_visualization" not in kinds:
            cells = [
                dict(
                    address="VPN " + str(i),
                    value="Frame " + str(j) if j is not None else "Absent",
                    note="Add the page offset to " + str(j * 4096) + " bytes."
                    if j is not None
                    else "A fault requires the OS to check this mapping.",
                )
                for i, j in enumerate([5, 3, None, 8])
            ]
            extra += "Consider a separate toy page table with 4 KiB pages. Select a cell to inspect its mapping."
            extra += block(
                "memory_visualization",
                title="Virtual page → physical frame",
                cells=cells,
            )
            extra += r"""
For address **5000**, page 1 maps to frame 3. The low 12 bits stay unchanged.

$$
\begin{aligned}
5000 &= 1\cdot4096 + 904\\
\text{Physical address} &= 3\cdot4096 + 904 = 13192
\end{aligned}
$$
"""
        if not any(b.get("mode") == "paging" for b in blocks):
            extra += "\nAdjust the frame for the selected page to see which part of the address changes."
            extra += block(
                "interactive_example", title="Try a translation", mode="paging"
            )
    if subject in ("merge_sort", "binary_search"):
        if not any(b.get("mode") == subject for b in blocks):
            extra += block(
                "interactive_example",
                title="Try your own input",
                mode=subject,
                values=[8, 3, 6, 1],
            )
        if not any(
            k in kinds
            for k in ("flowchart", "diagram", "decision_tree", "sequence_diagram")
        ):
            labels, edges = (
                (
                    [
                        "8, 3, 6, 1",
                        "8, 3",
                        "6, 1",
                        "8 and 3",
                        "6 and 1",
                        "3, 8",
                        "1, 6",
                        "1, 3, 6, 8",
                    ],
                    [
                        (0, 1, "split"),
                        (0, 2, "split"),
                        (1, 3, "split"),
                        (2, 4, "split"),
                        (3, 5, "merge"),
                        (4, 6, "merge"),
                        (5, 7, "merge"),
                        (6, 7, "merge"),
                    ],
                )
                if subject == "merge_sort"
                else (
                    [
                        "Sorted range",
                        "Empty?",
                        "No match",
                        "Compare midpoint",
                        "Found",
                        "Search left half",
                        "Search right half",
                    ],
                    [
                        (0, 1, ""),
                        (1, 2, "yes"),
                        (1, 3, "no"),
                        (3, 4, "equal"),
                        (3, 5, "target smaller"),
                        (3, 6, "target larger"),
                        (5, 1, ""),
                        (6, 1, ""),
                    ],
                )
            )
            extra += block(
                "flowchart",
                title="Split and combine"
                if subject == "merge_sort"
                else "Shrink the interval",
                nodes=[dict(id="n" + str(i), label=l) for i, l in enumerate(labels)],
                edges=[
                    {
                        "from": "n" + str(x),
                        "to": "n" + str(y),
                        **({"label": l} if l else {}),
                    }
                    for x, y, l in edges
                ],
            )
    if subject == "eigenvalue" and "equation_derivation" not in kinds:
        extra += block(
            "equation_derivation",
            title="A second example with a symmetric matrix",
            steps=[
                dict(
                    tex=r"A=\begin{pmatrix}2&1\\1&2\end{pmatrix}",
                    why="Start with a matrix that treats both coordinates symmetrically.",
                ),
                dict(
                    tex=r"\det(A-\lambda I)=(2-\lambda)^2-1=(1-\lambda)(3-\lambda)",
                    why="The determinant vanishes at 1 and 3.",
                ),
                dict(
                    tex=r"A\binom{1}{-1}=\binom{1}{-1},\quad A\binom{1}{1}=3\binom{1}{1}",
                    why="Direct multiplication confirms both eigenpairs.",
                ),
            ],
        )
    return "\n\n## Reader practice\n\n" + extra if extra else ""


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
