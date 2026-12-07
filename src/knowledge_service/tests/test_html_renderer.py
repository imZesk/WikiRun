"""Link extraction + inert classification on saved real Parsoid HTML (en.wikipedia.org, 2026-12-01)."""

import re

import lxml.html
import pytest

from app.wiki.html_renderer import (
    extract_links,
    reason_external,
    reason_red,
    render_article,
    rewrite_image_url,
    rewrite_srcset,
)
from tests.conftest import load_fixture

fixture_titles = {"Minecraft": "Minecraft", "Japan": "Japan", "Albert_Einstein": "Albert Einstein", "Mercury": "Mercury"}


@pytest.fixture(scope="module")
def rendered():
    return {name: render_article(load_fixture(name), title) for name, title in fixture_titles.items()}


def anchors(html):
    root = lxml.html.fragment_fromstring(html, create_parent="div")
    return root, list(root.iter("a"))


@pytest.mark.parametrize("name", list(fixture_titles))
def test_every_anchor_is_a_race_link(rendered, name):
    root, links = anchors(rendered[name].html)
    assert links, "real articles have race links"
    for anchor in links:
        assert anchor.get("class") == "wr_link"
        assert anchor.get("href").startswith("#/wiki/")
        assert anchor.get("data-wr_target")
        assert set(anchor.attrib) <= {"class", "href", "data-wr_target", "title"}
    targets = {anchor.get("data-wr_target") for anchor in links}
    assert targets == set(rendered[name].links)
    assert len(rendered[name].links) == len(targets)  # deduplicated


@pytest.mark.parametrize("name", list(fixture_titles))
def test_no_dangerous_markup(rendered, name):
    html = rendered[name].html
    lowered = html.lower()
    for needle in ("<script", "<style", "<link", "<meta", "<iframe", "<object", "<form", "<audio", "<video",
                   "javascript:", "data-mw", "about=", "typeof=", " id=", "url("):
        assert needle not in lowered, needle
    assert not re.search(r"\son[a-z]+\s*=", lowered)
    hosts = set(re.findall(r'(?:src|srcset)="https://([^/"]+)/', html))
    assert hosts <= {"upload.wikimedia.org"}
    assert "thumb.wikimedia.org" not in html
    assert 'loading="lazy"' in html or "<img" not in html


def test_minecraft_links(rendered):
    article = rendered["Minecraft"]
    links = set(article.links)
    assert {"Mojang Studios", "Markus Persson", "Microsoft", "Sandbox game"} <= links
    assert 'Markus "Notch" Persson' in links  # mw-redirect links are race links (resolved on validation)
    assert "Minecraft" not in links  # self links are inert
    assert not any(link.split(":")[0] in ("Category", "File", "Help", "Wikipedia", "Template", "Special", "Portal") for link in links)
    assert len(links) > 500
    assert article.links[0] == "Minecraft (franchise)"  # first appearance order (hatnote at the top)
    # sections, infobox, references and navboxes are kept
    html = article.html
    assert 'class="infobox' in html and "<h2" in html and "mw-references" in html and "navbox" in html
    assert 'class="wr_inert" title="' + reason_external + '"' in html


def test_red_links_are_inert(rendered):
    japan = rendered["Japan"]
    assert "UN Protocol and Liaison Service" not in japan.links
    assert f'<span class="wr_inert" title="{reason_red}">' in japan.html
    einstein = rendered["Albert_Einstein"]
    assert "Marie Winteler" not in einstein.links
    assert "Template talk:Albert Einstein series" not in einstein.links
    assert {"Ulm", "Princeton, New Jersey", "Special relativity"} <= set(einstein.links)


def test_disambiguation_page(rendered):
    mercury = rendered["Mercury"]
    assert {"Mercury (planet)", "Mercury (element)", "Mercury (mythology)"} <= set(mercury.links)
    assert "Link to another wiki - not part of the race" in mercury.html  # Wiktionary box


def test_citations_and_in_page_anchors_are_inert(rendered):
    html = rendered["Minecraft"].html
    root = lxml.html.fragment_fromstring(html, create_parent="div")
    refs = root.find_class("mw-ref")
    assert refs
    for ref in refs[:20]:
        assert ref.find(".//a") is None
        assert ref.find_class("wr_inert")


def test_images_rewritten():
    assert rewrite_image_url("//thumb.wikimedia.org/wikipedia/commons/thumb/a/b/X.jpg/250px-X.jpg?utm_source=x") == (
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/b/X.jpg/250px-X.jpg"
    )
    assert rewrite_image_url("https://upload.wikimedia.org/a.png") == "https://upload.wikimedia.org/a.png"
    assert rewrite_image_url("https://evil.example/a.png") is None
    assert rewrite_image_url("javascript:alert(1)") is None
    assert rewrite_image_url("https://user@upload.wikimedia.org/a.png") is None
    assert rewrite_srcset("//upload.wikimedia.org/a.png 1.5x, //thumb.wikimedia.org/b.png 2x") == (
        "https://upload.wikimedia.org/a.png 1.5x, https://upload.wikimedia.org/b.png 2x"
    )
    assert rewrite_srcset("//upload.wikimedia.org/a.png 2x, https://evil.example/b.png 3x") is None


def test_extract_links_unescapes_and_dedupes():
    html = '<a class="wr_link" href="#/wiki/A" data-wr_target="Markus &quot;Notch&quot; Persson">x</a>' * 2
    assert extract_links(html) == ['Markus "Notch" Persson']


def test_render_is_deterministic(rendered):
    again = render_article(load_fixture("Mercury"), "Mercury")
    assert again == rendered["Mercury"]
