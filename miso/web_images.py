"""Fetch public illustrations only on a model request."""

import ipaddress
import socket
import subprocess
from pathlib import Path
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

import media
from live_lookup import LOCAL, NO

WIKI = "https://en.wikipedia.org"
AGENT = "BunKRunner/1.0 (https://github.com/Ojasvvv/Buns)"
OPT_OUT = re.compile(
    r"\b(?:(?:no|skip|avoid|without|never|do not|don['’]?t)\b.{0,32}\b"
    r"(?:images?|photos?|pictures?|visuals?|diagrams?|gallery|web|online|search\w*|brows\w*)"
    r"|text[ -]only|only text)\b",
    re.I,
)


def topic(req, query):
    """Validate the model's proposed public title. Never derive one from the prompt."""
    if any(req.get(k) for k in ("selection", "screen", "images", "pid")):
        return ""
    # The command is not a path. Keep all checks on the actual message.
    raw = re.sub(r"^\s*/web\s+", "", req["text"], count=1, flags=re.I)
    if not raw.strip():
        return ""
    if LOCAL.search(raw) or NO.search(raw) or OPT_OUT.search(raw) or "`" in raw:
        return ""
    if (
        not isinstance(query, str)
        or not re.fullmatch(r"[\w ’'()&–-]{2,100}", query)
        or "_" in query
        or LOCAL.search(query)
        or not any(c.isalpha() for c in query)
    ):
        return ""
    return query.strip()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def download(url, deadline):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError()
    request = Request(url, headers={"User-Agent": AGENT})
    with build_opener(NoRedirect).open(request, timeout=min(4, remaining)) as response:
        data = response.read(2_000_001)
        if len(data) > 2_000_000:
            raise ValueError("Oversized response")
        return data


def words(text):
    return {
        w.removesuffix("es") if w.endswith("oes") else w.removesuffix("s")
        for w in re.findall(r"[^\W_]+", text.casefold())
        if w not in {"a", "an", "of", "in", "the", "and", "to", "is", "are"}
    }


def candidates(items, terms):
    ranked = []
    seen = set()
    for item in items:
        title = item.get("title", "")
        if (
            item.get("type") != "image"
            or not item.get("showInGallery")
            or not title.startswith("File:")
            or title in seen
            or len(title) > 240
        ):
            continue
        label = title[5:].rsplit(".", 1)[0].replace("_", " ")
        if re.search(
            r"\b(?:logo|icon|flag|portrait|signature|wallpapers?|disambig)\b",
            label,
            re.I,
        ):
            continue
        caption = " ".join((item.get("caption") or {}).get("text", "").split())
        caption = re.split(r"\.mw-|\[\d+\]", caption)[0].strip()
        # Prefer figures whose names or opening captions identify the concept.
        named = terms & words(label)
        described = terms & words(caption[:120])
        if not item.get("leadImage") and (
            len(named | described) < min(2, len(terms))
            or (not named and len(label) > 90)
        ):
            continue
        score = 3 * len(named) + 2 * len(described)
        if re.search(
            r"diagram|schematic|cross.section|illustration|overview|scheme",
            label + " " + caption[:80],
            re.I,
        ):
            score += 3
        score += 4 * bool(item.get("leadImage")) + bool(caption)
        for src in item.get("srcset", []):
            u = urlsplit(src["src"])
            if (
                u.scheme not in ("", "https")
                or u.netloc not in ("thumb.wikimedia.org", "upload.wikimedia.org")
                or not u.path.startswith("/wikipedia/commons/thumb/")
            ):
                continue
            path = re.sub(r"/\d+px-", "/960px-", u.path)
            ranked.append(
                (
                    score,
                    "https://" + u.netloc + path,
                    dict(
                        title=label,
                        caption=caption[:320],
                        source="https://commons.wikimedia.org/wiki/"
                        + quote(title, safe=":"),
                    ),
                )
            )
            seen.add(title)
            break
    return sorted(ranked, key=lambda x: -x[0])[:6]


def wikimedia(subject):
    deadline = time.monotonic() + 10
    query = urlencode({"q": subject, "limit": 5})
    pages = json.loads(download(WIKI + "/w/rest.php/v1/search/page?" + query, deadline))
    terms = words(subject)
    for page in pages["pages"]:
        overlap = terms & words(page["title"])
        if (
            overlap
            and len(overlap) * 2 >= len(terms)
            and "disambiguation" not in page["title"]
        ):
            break
    else:
        return []
    url = WIKI + "/api/rest_v1/page/media-list/" + quote(page["key"], safe="")
    items = json.loads(download(url, deadline))["items"]
    choices = candidates(items, words(page["title"]))

    def fetch(choice):
        _, url, info = choice
        try:
            return dict(info, id=media.ingest_bytes(download(url, deadline)))
        except Exception:
            return None

    found = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for start in (0, 3):
            for result in pool.map(fetch, choices[start : start + 3]):
                if result:
                    found.setdefault(result["id"], result)
                if len(found) == 3:
                    return list(found.values())
            if len(found) >= 2:
                break
    return list(found.values())


def plan_images(subject):
    root = Path(__file__).resolve().parent
    result = subprocess.run(
        [
            "/usr/bin/python3",
            root / "runtime.py",
            root / "bun-web-research/plan_search.py",
        ],
        input=json.dumps(dict(query=subject, images=True)) + "\n",
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=25,
        check=True,
    )
    return json.loads(result.stdout.splitlines()[-1])


def fetch_public(hit):
    """Pin the connection to a public IP. No redirects, credentials or cookies."""
    import urllib3

    url = hit["url"]
    if len(url) > 1600 or re.search(
        r'[\s<>\\"]|(?:token|secret|signature|session|key)=', url, re.I
    ):
        return None
    u = urlsplit(url)
    host = u.hostname
    if (
        u.scheme != "https"
        or not host
        or u.netloc.lower() != host
        or not re.fullmatch(r"[a-z0-9.-]+\.[a-z]+", host)
    ):
        return None
    addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    for address in addresses:
        ip = ipaddress.ip_address(address[4][0])
        if ip.is_global and not ip.is_multicast and not ip.is_reserved:
            break
    else:
        return None
    with urllib3.HTTPSConnectionPool(
        str(ip),
        port=443,
        server_hostname=host,
        assert_hostname=host,
        cert_reqs="CERT_REQUIRED",
        timeout=4,
    ) as pool:
        path = u.path or "/"
        if u.query:
            path += "?" + u.query
        with pool.urlopen(
            "GET",
            path,
            headers={"Host": host, "User-Agent": AGENT},
            redirect=False,
            retries=False,
            preload_content=False,
            decode_content=False,
        ) as response:
            if response.status != 200 or not response.headers.get(
                "Content-Type", ""
            ).startswith("image/"):
                return None
            raw = response.read(3_000_001)
    if len(raw) > 3_000_000:
        return None
    from PIL import Image
    from io import BytesIO

    with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
        if min(im.size) < 100 or max(im.size) < 250:
            return None
    return dict(id=media.ingest_bytes(raw), title=hit["title"], source=url, site=host)


def search(subject):
    try:
        hits = plan_images(subject)
    except Exception:
        hits = []

    def fetch(hit):
        try:
            return fetch_public(hit)
        except Exception:
            return None

    found = {}
    if hits:
        with ThreadPoolExecutor(max_workers=3) as pool:
            for start in range(0, min(len(hits), 12), 3):
                for item in pool.map(fetch, hits[start : start + 3]):
                    if item:
                        found.setdefault(item["id"], item)
                if len(found) >= 2:
                    return list(found.values())[:3]
    try:
        for item in wikimedia(subject):
            found.setdefault(item["id"], item)
    except Exception:
        pass
    return list(found.values())[:3]
