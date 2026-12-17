"""Offline checks of native source attribution and fallback."""

import asyncio
import json
import runpy
import sys
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

root = Path(__file__).resolve().parents[2] / "miso"
sys.path.insert(0, str(root))
import live_lookup

plan = runpy.run_path(str(root / "bun-web-research/plan_search.py"))
url = "https://example.org/source"
sources = {url: {"url": url}}
plan["add_summaries"](
    sources,
    json.dumps(
        [
            dict(url="https://other.example/unverified", description="ignore"),
            dict(url=url, description="verified link"),
        ]
    ),
)
assert list(sources) == [url]
assert sources[url]["description"] == "verified link"


async def check():
    with (
        patch.dict(sys.modules, {"tools.web_tools": Mock()}),
        patch.object(
            live_lookup, "plan_search", return_value=list(sources.values())
        ) as native,
        patch.object(
            live_lookup, "fallback", new=AsyncMock(return_value={})
        ) as fallback,
    ):
        docs = await live_lookup.fetch("public question", root)
        assert docs["engine"] == "Alibaba"
        assert docs["docs"][0]["snippet"] == "verified link"
        fallback.assert_not_called()
        native.side_effect = TimeoutError
        await live_lookup.fetch("public question", root)
        fallback.assert_awaited_once()


asyncio.run(check())
print("Native web sources, rejection of unreturned links and fallback passed")

for prompt, expected in [
    ("/web explain spring tides", "explain spring tides"),
    ("look up how does a tide gauge work", "how does a tide gauge work"),
    ("/web what does a tide gauge measure", "what does a tide gauge measure"),
    ("explain spring tides", ""),
    ("look up tides without searching the web", ""),
    ("/web explain my private notes", ""),
    ("/web", ""),
]:
    assert live_lookup.intent(prompt) == expected, prompt
print("Explicit web requests and opt-outs passed")
