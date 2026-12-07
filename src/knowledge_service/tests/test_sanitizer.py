"""The rendered html is injected into the SPA: every classic XSS vector must be neutralised."""

import re

import pytest

from app.wiki.html_renderer import render_article, sanitise_fragment
from tests.conftest import parsoid_page

xss_vectors = [
    "<script>alert(1)</script>",
    '<img src="x" onerror="alert(1)">',
    '<img src="https://upload.wikimedia.org/ok.png" onerror="alert(1)">',
    '<img src="data:image/svg+xml;base64,PHN2Zz4=">',
    '<a href="javascript:alert(1)">click</a>',
    '<a rel="mw:WikiLink" href="javascript:alert(1)" title="X">click</a>',
    '<a rel="mw:WikiLink" href="./Foo" onclick="alert(1)" title="Foo">Foo</a>',
    '<a href="#/wiki/Evil" class="wr_link" data-wr_target="Evil" onmouseover="alert(1)">fake race link</a>',
    '<span class="wr_link" data-wr_target="Evil">fake</span>',
    '<iframe src="https://evil.example"></iframe>',
    '<object data="evil.swf"></object><embed src="evil.swf">',
    '<form action="https://evil.example"><input name="password"><button>go</button></form>',
    '<svg onload="alert(1)"><a xlink:href="javascript:alert(1)">x</a></svg>',
    '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
    '<div style="background:url(https://evil.example/track.png)">bg</div>',
    '<div style="position:fixed;top:0;left:0;width:100%;height:100%;z-index:9999">overlay</div>',
    '<p style="color:red;behavior:url(evil.htc);width:expression(alert(1))">expr</p>',
    '<base href="https://evil.example/">',
    '<meta http-equiv="refresh" content="0;url=https://evil.example">',
    '<link rel="stylesheet" href="https://evil.example/x.css">',
    '<style>body{background:url(https://evil.example)}</style>',
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></p></noscript>',
    "<template><img src=x onerror=alert(1)></template>",
    '<table background="javascript:alert(1)"><tr><td onclick="alert(1)">cell</td></tr></table>',
    '<div id="content" name="login">clobber</div>',
    '<img srcset="https://evil.example/a.png 2x" src="https://upload.wikimedia.org/a.png">',
    "<!-- <script>alert(1)</script> -->",
    '<a href="https://evil.example" target="_top">external</a>',
    '<video src="https://evil.example/v.mp4" poster="x" onplay="alert(1)"></video>',
]


@pytest.mark.parametrize("vector", xss_vectors)
def test_vector_neutralised(vector):
    html = render_article(parsoid_page("Test", "<p>before</p>" + vector + "<p>after</p>"), "Test").html
    lowered = html.lower()
    assert "<p>before</p>" in html and "<p>after</p>" in html
    for needle in ("<script", "<iframe", "<object", "<embed", "<form", "<input", "<svg", "<math", "<base", "<meta",
                   "<link", "<style", "<noscript", "<template", "<video", "javascript:", "data:", "url(", "expression(",
                   "evil.example", "position", "z-index", "<!--", ' id="', ' name="'):
        assert needle not in lowered, (needle, html)
    assert not re.search(r"\son[a-z]+\s*=", lowered), html
    for anchor_href in re.findall(r'<a [^>]*href="([^"]*)"', html):
        assert anchor_href.startswith("#/wiki/")


def test_fake_race_links_are_not_race_links():
    body = (
        '<a href="#/wiki/Evil" class="wr_link" data-wr_target="Evil">fake</a>'
        '<span class="wr_link" data-wr_target="Evil2">fake</span>'
        + '<a rel="mw:WikiLink" href="./Real_article" title="Real article">real</a>'
    )
    article = render_article(parsoid_page("Test", body), "Test")
    assert article.links == ["Real article"]
    assert html_count(article.html, 'class="wr_link"') == 1


def html_count(html, needle):
    return html.count(needle)


def test_hidden_elements_and_their_links_are_dropped():
    body = '<div style="display:none"><a rel="mw:WikiLink" href="./Hidden" title="Hidden">h</a></div>' \
           '<a rel="mw:WikiLink" href="./Shown" title="Shown">s</a>'
    article = render_article(parsoid_page("Test", body), "Test")
    assert article.links == ["Shown"]


def test_safe_styles_survive():
    body = '<table class="wikitable" style="float:right;width:22em;background:#f9f9f9;text-align:center"><tr><td>x</td></tr></table>'
    html = render_article(parsoid_page("Test", body), "Test").html
    assert 'class="wikitable"' in html
    assert "float:right" in html and "width:22em" in html and "text-align:center" in html


def test_final_gate_alone_blocks_vectors():
    """Even if the structural pass were bypassed, nh3 alone must not let these through."""
    raw = ('<a href="javascript:alert(1)" onclick="x()">a</a><img src="https://evil.example/x.png" onerror="x()">'
           '<script>alert(1)</script><a href="#/wiki/Ok" class="wr_link" data-wr_target="Ok">ok</a>')
    html = sanitise_fragment(raw)
    assert "javascript:" not in html and "onclick" not in html and "onerror" not in html and "<script" not in html
    assert "evil.example" not in html
    assert '<a href="#/wiki/Ok" class="wr_link" data-wr_target="Ok">ok</a>' in html


@pytest.mark.parametrize(
    "vector",
    [
        '<iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe>',
        '<div style="background-image:u\\72l(javascript:alert(1))">esc</div>',
        '<details open ontoggle="alert(1)">x</details>',
        '<img src="https://upload.wikimedia.org.evil.example/a.png">',
        '<img src="https://user@upload.wikimedia.org/a.png">',
        '<a href="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;">d</a>',
    ],
)
def test_more_vectors_neutralised(vector):
    html = render_article(parsoid_page("Test", "<p>k</p>" + vector), "Test").html.lower()
    for needle in ("srcdoc", "<iframe", "ontoggle", "javascript:", "data:", "evil.example", "user@", "\\"):
        assert needle not in html, (needle, html)


def test_attribute_breaking_titles_stay_quoted():
    """A quote inside a link title must not break out of data-wr_target / title / href."""
    body = (
        '<a rel="mw:WikiLink" href="./Foo%22%20onmouseover%3D%22alert(1)">enc</a>'
        '<span title="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">t</span>'
    )
    html = render_article(parsoid_page("Test", body), "Test").html
    assert "<script" not in html
    assert not re.search(r'"\s+onmouseover=', html)
    assert 'data-wr_target="Foo&quot; onmouseover=&quot;alert(1)"' in html
    assert 'href="#/wiki/Foo%22_onmouseover%3D%22alert(1)"' in html
