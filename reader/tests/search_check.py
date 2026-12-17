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
    ("/web search engines", "search engines"),
    ("/web google maps", "google maps"),
    ("/web", ""),
]:
    assert live_lookup.intent(prompt) == expected, prompt
print("Explicit web requests and opt-outs passed")


async def empty_pages():
    tools = Mock()
    tools.web_extract_tool = AsyncMock(return_value='{"results":[]}')
    tools.web_search_tool.return_value = json.dumps({"data": {"web": list(sources.values())}})
    with (
        patch.dict(sys.modules, {"tools.web_tools": tools}),
        patch.object(live_lookup, "google", return_value=[{"url": "https://example.org/empty"}]),
    ):
        result = await live_lookup.fallback("public question", root)
        assert result.get("engine") == "Hermes", result
        assert result["docs"][0]["snippet"] == "verified link"
        tools.web_search_tool.assert_called_once()
        # A useful BrowserOS snippet should avoid the last lookup.
        with patch.object(live_lookup, "google", return_value=list(sources.values())):
            result = await live_lookup.fallback("public question", root)
            assert result["engine"] == "Google"
            tools.web_search_tool.assert_called_once()


asyncio.run(empty_pages())
print("Empty browser results fall through to Hermes, useful results stop the chain")

previous = live_lookup.intent("/web what does neap mean")
for repeat in ("sources?", "look it up", "search again"):
    assert live_lookup.intent(repeat, previous) == previous, repeat
    assert not live_lookup.intent(repeat, "what does my password mean")
for public in ("hello world programming", "how do I measure tides"):
    assert live_lookup.intent("/web " + public) == public
for sensitive in ("how do I check my account", "how do I change my password", "offline"):
    assert not live_lookup.intent("/web " + sensitive)
for historical in ("who was the first president of India", "first prime minister of Japan"):
    assert live_lookup.intent("/web " + historical) == historical
assert live_lookup.intent("who is the president of France").startswith("current ")
print("Explicit questions, history and repeated public lookups passed")


async def mixed_results():
    # One incomplete hit should not discard an otherwise useful search.
    with patch.dict(sys.modules, {"tools.web_tools": Mock()}):
        hits = [None, {"url": None}, {"url": url, "description": "   "},
                {"url": url, "description": "Useful summary"}]
        result = await live_lookup.documents(hits, "Alibaba")
        assert result["docs"][0]["snippet"] == "Useful summary"


asyncio.run(mixed_results())

office = live_lookup.intent("who is the president of France")
for follow, expected in (
    ("what about Germany?", "president of Germany"),
    ("what about the prime minister?", "prime minister of France"),
    ("what about the prime minister of Canada?", "prime minister of Canada"),
    ("and the president of India?", "president of India"),
):
    topic = live_lookup.intent(follow, office)
    assert expected in topic and ("France" in expected or "France" not in topic), topic
print("Follow-ups retain only the relevant office and location")


def replay_provider(items, images=False):
    """Exercise the real event parser using synthetic tool and message events."""
    from types import SimpleNamespace as Obj
    from unittest.mock import MagicMock

    client = MagicMock()
    stream = client.responses.create.return_value
    stream.__enter__.return_value = [Obj(type="response.output_item.done", item=i) for i in items]
    provider = {"base_url": plan["ENDPOINT"], "api_key": "fixture"}
    modules = {
        "hermes_constants": Mock(get_hermes_home=lambda: Path.home() / ".hermes/profiles/daily"),
        "gateway.session_local": Mock(load_profile_config=lambda _: {"model": {"default": "fixture"}}),
        "hermes_cli.runtime_provider": Mock(resolve_runtime_provider=lambda **kw: provider),
        "openai": Mock(OpenAI=MagicMock(return_value=MagicMock(__enter__=Mock(return_value=client)))),
    }
    with patch.dict(sys.modules, modules):
        return plan["lookup"]("tides", images=images)


def provider_checks():
    from types import SimpleNamespace as Obj
    body = json.dumps([{"url": url, "description": "Source summary"}, {"url": "https://other.example/"}])
    message = Obj(type="message", content=[Obj(type="output_text", text=body)])
    action = Obj(type="web_search_call", action=Obj(sources=[Obj(url=url)]))
    expected = [{"url": url, "description": "Source summary"}]
    assert replay_provider([action, message]) == expected
    assert replay_provider([message, action]) == expected
    assert replay_provider([action, Obj(type="message", content=[]), message]) == expected
    assert not replay_provider([message])
    assert replay_provider([
        Obj(type="web_search_call", action=None), Obj(type="message", content=None),
        action, message,
    ]) == expected
    images = [
        Obj(type="web_search_image_call", output=payload)
        for payload in ("[]", "bad data", json.dumps([{"url": url, "title": "Tides"}]))
    ]
    assert replay_provider(images, images=True) == [{"url": url, "title": "Tides"}]
    more = [{"url": url}] * 15 + [{"url": url + str(i)} for i in range(20)]
    images.append(Obj(type="web_search_image_call", output=json.dumps(more)))
    hits = replay_provider(images, images=True)
    assert len(hits) == len({item["url"] for item in hits}) == 12
    assert hits[0]["title"] == "Tides" and hits[-1]["url"] == url + "10"


provider_checks()
print("Provider event ordering, empty results and source attribution passed")
