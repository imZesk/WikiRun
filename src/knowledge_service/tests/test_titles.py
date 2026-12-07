import pytest

from app.wiki.titles import is_article_title, namespace_prefix, normalise_title, title_from_href, title_to_url_segment


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Albert_Einstein", "Albert Einstein"),
        ("albert einstein", "Albert einstein"),
        ("  Japan#History ", "Japan"),
        ("iPhone", "IPhone"),
        ("New__York   City", "New York City"),
        (":Japan", "Japan"),
        ("Ærø", "Ærø"),
        ("ß-test", "ß-test"),  # 'ß'.upper() is two characters: left alone
        ("", None),
        ("   ", None),
        ("#History", None),
        ("a|b", None),
        ("Foo[bar]", None),
        ("<script>", None),
        ("x" * 256, None),
        (None, None),
    ],
)
def test_normalise_title(raw, expected):
    assert normalise_title(raw) == expected


def test_namespaces():
    assert namespace_prefix("Category:Video games") == "Category"
    assert namespace_prefix("file:Foo.png") == "file"
    assert namespace_prefix("Help talk:Contents") == "Help talk"
    assert namespace_prefix("Star Wars: Episode IV") is None
    assert namespace_prefix("T: The New York Times Style Magazine") is None
    assert is_article_title("Minecraft: Story Mode")
    assert not is_article_title("Wikipedia:Manual of Style")
    assert not is_article_title("Special:BookSources/123")


def test_title_from_href():
    assert title_from_href("./Albert_Einstein") == "Albert Einstein"
    assert title_from_href("./Caf%C3%A9#History") == "Café"
    assert title_from_href("./100%25_(song)") == "100% (song)"
    assert title_from_href("./Foo?action=edit&redlink=1") == "Foo"
    assert title_from_href("https://example.com/") is None
    assert title_from_href("./") is None


def test_title_to_url_segment():
    assert title_to_url_segment("Albert Einstein") == "Albert_Einstein"
    assert title_to_url_segment('Markus "Notch" Persson') == "Markus_%22Notch%22_Persson"
    assert title_to_url_segment("AC/DC") == "AC/DC"
    assert title_to_url_segment("What?") == "What%3F"


@pytest.mark.parametrize(
    "raw",
    [".", "..", "../", "./Foo", "../../etc/passwd", "A/../../b", "A/./b", "Foo/..", "%2e%2e%2f", "Caf%C3%A9", "~~~~"],
)
def test_normalise_title_rejects_relative_paths_and_escapes(raw):
    """Such titles are invalid on MediaWiki and could collapse into another API path (SSRF-style)."""
    assert normalise_title(raw) is None


def test_title_like_urls_stay_inside_the_wikipedia_api():
    from app.wiki.wikipedia_client import title_segment

    for raw in ["http://evil.example/x", "//evil.example", "@evil.example"]:
        title = normalise_title(raw)
        assert title is not None
        segment = title_segment(title)
        assert "/" not in segment and ":" not in segment and "@" not in segment


def test_dot_titles_still_allowed_inside_words():
    assert normalise_title("AC/DC") == "AC/DC"
    assert normalise_title("Mr. Bean") == "Mr. Bean"
    assert normalise_title("...And Justice for All (album)") == "...And Justice for All (album)"
    assert normalise_title("100% (song)") == "100% (song)"
