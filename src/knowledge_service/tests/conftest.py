"""Shared fixtures: in-memory SQLite, a fake Wikipedia (httpx.MockTransport, no network) and real Parsoid fixtures."""

from __future__ import annotations

import gzip
import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote

os.environ["IMPORT_SCHEDULE_ENABLED"] = "false"
os.environ["SEED_ENABLED"] = "false"
os.environ["DEEPSEEK_API_KEY"] = ""
os.environ["LOG_LEVEL"] = "WARNING"

import httpx  # noqa: E402
import pytest  # noqa: E402

from app.db import init_engine  # noqa: E402
from app.models import create_schema  # noqa: E402
from app.wiki.article_service import article_service  # noqa: E402
from app.wiki.wikipedia_client import wikipedia_client  # noqa: E402

fixture_dir = Path(__file__).parent / "fixtures"


def load_fixture(name: str) -> str:
    with gzip.open(fixture_dir / f"{name.lower()}.html.gz", "rt", encoding="utf-8") as handle:
        return handle.read()


def parsoid_page(title: str, body: str) -> str:
    """Minimal Parsoid-shaped document (head with a stylesheet, sections in body)."""
    return (
        '<!DOCTYPE html><html><head><meta charset="utf-8"/><title>' + title + "</title>"
        '<link rel="stylesheet" href="/w/load.php?modules=site.styles"/></head>'
        '<body class="mw-parser-output"><section data-mw-section-id="0" id="mwAQ">' + body + "</section></body></html>"
    )


def wiki_link(title: str, text: str | None = None, extra: str = "") -> str:
    href = title.replace(" ", "_")
    return f'<a rel="mw:WikiLink" href="./{href}" title="{title}"{extra}>{text or title}</a>'


@dataclass
class fake_page:
    title: str
    revision_id: int
    html: str
    links: list[str] = field(default_factory=list)  # prop=links answer (may differ from the html on purpose)
    description: str | None = None
    extract: str | None = None
    namespace: int = 0


class fake_wikipedia:
    """Answers the handful of MediaWiki endpoints the service uses."""

    def __init__(self) -> None:
        self.pages: dict[str, fake_page] = {}
        self.redirects: dict[str, str] = {}
        self.down = False
        self.requests: list[httpx.Request] = []

    # ---- setup
    def add(self, page: fake_page) -> fake_page:
        self.pages[page.title] = page
        return page

    def add_simple(self, title: str, revision_id: int, links: list[str], description: str | None = None,
                   html_links: list[str] | None = None, extra_html: str = "") -> fake_page:
        shown = links if html_links is None else html_links
        body = "<p>" + " ".join(wiki_link(link) for link in shown) + "</p>" + extra_html
        return self.add(fake_page(title, revision_id, parsoid_page(title, body), list(links), description,
                                  f"{title} is a test article."))

    # ---- helpers
    def _resolve(self, title: str) -> str:
        title = title.replace("_", " ")
        if title and title[0].islower():
            title = title[0].upper() + title[1:]
        return self.redirects.get(title, title)

    def backlinks_of(self, title: str) -> list[str]:
        return sorted(page.title for page in self.pages.values() if title in page.links)

    @property
    def api_calls(self) -> int:
        return len(self.requests)

    # ---- transport
    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.down:
            raise httpx.ConnectError("simulated outage", request=request)
        path = request.url.path
        if path.startswith("/api/rest_v1/page/html/"):
            title = unquote(path[len("/api/rest_v1/page/html/"):]).replace("_", " ")
            if title in self.redirects:
                target = self.redirects[title].replace(" ", "_")
                return httpx.Response(307, headers={"location": f"/w/rest.php/v1/page/{target}/html?redirect=no"})
            page = self.pages.get(title)
            if page is None:
                return httpx.Response(404, json={"httpCode": 404})
            return httpx.Response(200, text=page.html, headers={"content-revision-id": str(page.revision_id)})
        if path.startswith("/api/rest_v1/page/summary/"):
            title = self._resolve(unquote(path[len("/api/rest_v1/page/summary/"):]))
            page = self.pages.get(title)
            if page is None:
                return httpx.Response(404, json={"type": "https://mediawiki.org/wiki/HyperSwitch/errors/not_found"})
            return httpx.Response(200, json={
                "type": "standard", "title": page.title, "displaytitle": page.title,
                "namespace": {"id": page.namespace}, "titles": {"canonical": page.title.replace(" ", "_"), "display": page.title},
                "description": page.description, "extract": page.extract,
                "thumbnail": {"source": f"https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/{page.title.replace(' ', '_')}.png/320px-x.png?utm_source=x"},
            })
        if path.startswith("/w/rest.php/v1/revision/"):
            revision_id = int(path.split("/")[5])
            for page in self.pages.values():
                if page.revision_id == revision_id:
                    return httpx.Response(200, text=page.html, headers={"content-revision-id": str(revision_id)})
            return httpx.Response(404, json={"httpCode": 404})
        if path == "/w/api.php":
            return httpx.Response(200, json=self._action(dict(request.url.params)))
        return httpx.Response(404, text="unknown endpoint")

    def _action(self, params: dict[str, str]) -> dict:
        if params.get("meta") == "siteinfo":
            return {"query": {"general": {"sitename": "Wikipedia"}}}
        if params.get("list") == "backlinks":
            target = self._resolve(params["bltitle"])
            items: list[dict] = [{"ns": 0, "title": title} for title in self.backlinks_of(target)]
            for alias, canonical in sorted(self.redirects.items()):
                if canonical == target:
                    items.append({"ns": 0, "title": alias, "redirect": True,
                                  "redirlinks": [{"ns": 0, "title": t} for t in self.backlinks_of(alias)]})
            return {"query": {"backlinks": items}}
        if params.get("generator") == "links":
            source = self.pages.get(self._resolve(params["titles"]))
            wanted = set(params.get("pltitles", "").split("|"))
            result = []
            for link in sorted(set(source.links if source else [])):
                page = self.pages.get(self._resolve(link))
                if page is None:
                    continue
                hits = sorted(wanted & set(page.links))
                item: dict = {"ns": page.namespace, "title": page.title}
                if hits:
                    item["links"] = [{"ns": 0, "title": hit} for hit in hits]
                result.append(item)
            return {"query": {"pages": result}}
        titles = params.get("titles", "").split("|")
        prop = params.get("prop", "")
        query: dict = {"pages": [], "redirects": [], "normalized": []}
        for raw in titles:
            normalised = raw.replace("_", " ")
            if normalised and normalised[0].islower():
                normalised = normalised[0].upper() + normalised[1:]
                query["normalized"].append({"from": raw, "to": normalised})
            canonical = normalised
            if normalised in self.redirects and params.get("redirects"):
                canonical = self.redirects[normalised]
                query["redirects"].append({"from": normalised, "to": canonical})
            page = self.pages.get(canonical)
            if page is None:
                query["pages"].append({"ns": 0, "title": canonical, "missing": True})
                continue
            item: dict = {"pageid": page.revision_id, "ns": page.namespace, "title": page.title}
            if "info" in prop:
                item.update({"lastrevid": page.revision_id, "displaytitle": f"<i>{page.title}</i>" if page.title == "Minecraft" else page.title})
            if "description" in prop and page.description:
                item["description"] = page.description
            if "extracts" in prop and page.extract:
                item["extract"] = page.extract
            if "pageimages" in prop:
                item["thumbnail"] = {"source": f"https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/{page.title.replace(' ', '_')}.png/320px-x.png"}
            if prop == "links":
                item["links"] = [{"ns": 0, "title": link} for link in sorted(page.links)]
            if prop == "redirects":
                item["redirects"] = [{"ns": 0, "title": alias} for alias, target in sorted(self.redirects.items()) if target == page.title]
            query["pages"].append(item)
        return {"batchcomplete": True, "query": query}


@pytest.fixture
def database():
    engine = init_engine("sqlite://")
    create_schema(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def wiki() -> fake_wikipedia:
    return fake_wikipedia()


@pytest.fixture
def client(wiki: fake_wikipedia) -> wikipedia_client:
    instance = wikipedia_client("en", transport=httpx.MockTransport(wiki.handler), max_retries=1, sleep=lambda _s: None)
    yield instance
    instance.close()


@pytest.fixture
def articles(database, client: wikipedia_client) -> article_service:  # noqa: ANN001
    return article_service(client)


@pytest.fixture
def race_world(wiki: fake_wikipedia) -> fake_wikipedia:
    """A tiny Wikipedia: Minecraft -> Sweden -> Stockholm, Minecraft -> Microsoft -> United States -> ...

    Shortest Minecraft -> Japan is 2 hops through Nintendo Switch (html) / Sweden->Japan is not linked.
    """
    wiki.add_simple("Minecraft", 101, ["Mojang Studios", "Sweden", "Nintendo Switch", "Microsoft", "Category:Games"],
                    "2011 video game",
                    html_links=["Mojang Studios", "Sweden", "Nintendo Switch", "Microsoft"],
                    extra_html='<h2 id="Platforms">Platforms</h2><p>See also ' + wiki_link("UK", "the UK") + "</p>")
    wiki.pages["Minecraft"].links.append("UK")
    wiki.add_simple("Mojang Studios", 102, ["Sweden", "Microsoft", "Minecraft"], "Swedish video game developer")
    wiki.add_simple("Nintendo Switch", 103, ["Nintendo", "Japan"], "hybrid video game console")
    wiki.add_simple("Nintendo", 104, ["Japan", "Kyoto"], "Japanese video game company")
    wiki.add_simple("Sweden", 105, ["Stockholm", "Norway", "Europe"], "country in northern Europe")
    wiki.add_simple("Stockholm", 106, ["Sweden"], "capital of Sweden")
    wiki.add_simple("Japan", 107, ["Tokyo", "Kyoto", "Asia"], "island country in East Asia")
    wiki.add_simple("Microsoft", 108, ["United States", "Xbox"], "American technology company")
    wiki.add_simple("United States", 109, ["Washington, D.C.", "Japan"], "country in North America")
    wiki.add_simple("United Kingdom", 110, ["London", "Europe"], "country in Europe")
    wiki.add_simple("Norway", 111, ["Sweden", "Oslo"], "country in northern Europe")
    wiki.redirects["UK"] = "United Kingdom"
    wiki.redirects["Nippon"] = "Japan"
    return wiki


@pytest.fixture(autouse=True)
def fresh_candidate_cache():
    from app.importer.candidate_store import invalidate_cache

    invalidate_cache()
    yield
    invalidate_cache()
