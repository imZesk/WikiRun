from datetime import date

import pytest

from app.wiki.article_service import article_not_found_error, extract_display_title
from app.wiki.wikipedia_client import wikipedia_unavailable_error
from tests.conftest import fake_page, load_fixture, parsoid_page, wiki_link

day_one = date(2026, 12, 1)
day_two = date(2026, 12, 2)


def test_article_is_rendered_and_pinned(articles, race_world):
    article = articles.get_article("minecraft", day_one)
    assert article.title == "Minecraft"
    assert article.revision_id == 101
    assert article.links == ["Mojang Studios", "Sweden", "Nintendo Switch", "Microsoft", "UK"]
    assert "<link" not in article.html
    assert article.source_url == "https://en.wikipedia.org/w/index.php?title=Minecraft&oldid=101"
    assert article.history_url.endswith("title=Minecraft&action=history")
    calls = race_world.api_calls
    assert articles.get_article("Minecraft", day_one).revision_id == 101
    assert race_world.api_calls == calls  # served from knowledge_db, Wikipedia not touched


def test_pin_is_per_day(articles, race_world):
    assert articles.get_article("Sweden", day_one).revision_id == 105
    # Sweden gets edited: day one keeps the pinned revision, day two pins the new one
    race_world.add_simple("Sweden", 205, ["Stockholm", "Japan"], "country in northern Europe")
    assert articles.get_article("Sweden", day_one).revision_id == 105
    assert "Japan" not in articles.get_article("Sweden", day_one).links
    second = articles.get_article("Sweden", day_two)
    assert second.revision_id == 205 and "Japan" in second.links


def test_redirect_resolution(articles, race_world):
    article = articles.get_article("UK", day_one)
    assert article.title == "United Kingdom"
    assert articles.resolve("UK").title == "United Kingdom"
    calls = race_world.api_calls
    assert articles.get_article("UK", day_one).title == "United Kingdom"  # cached redirect + pin
    assert race_world.api_calls == calls


def test_missing_and_non_article_titles(articles, race_world):
    with pytest.raises(article_not_found_error):
        articles.get_article("Does not exist", day_one)
    with pytest.raises(article_not_found_error):
        articles.get_article("Category:Video games", day_one)
    with pytest.raises(article_not_found_error):
        articles.get_article("bad|title", day_one)


def test_outage_serves_cached_and_fails_uncached(articles, race_world):
    articles.get_article("Minecraft", day_one)
    race_world.down = True
    assert articles.get_article("Minecraft", day_one).title == "Minecraft"
    with pytest.raises(wikipedia_unavailable_error):
        articles.get_article("Japan", day_one)


def test_validate_link(articles, race_world):
    ok = articles.validate_link("Minecraft", "Sweden", day_one)
    assert ok.valid and ok.canonical_title == "Sweden" and ok.display_title == "Sweden"
    via_redirect = articles.validate_link("Minecraft", "UK", day_one)
    assert via_redirect.valid and via_redirect.canonical_title == "United Kingdom"
    underscores = articles.validate_link("Minecraft", "nintendo_Switch", day_one)
    assert underscores.valid and underscores.canonical_title == "Nintendo Switch"
    assert articles.validate_link("Minecraft", "Japan", day_one).reason == "link_not_in_article"
    # in prop=links but not in the rendered html: not clickable, so not valid
    assert articles.validate_link("Minecraft", "Category:Games", day_one).valid is False
    assert articles.validate_link("Minecraft", "Minecraft", day_one).valid is False
    assert articles.validate_link("Minecraft", "a|b", day_one).reason == "invalid_title"


def test_validate_link_target_missing(articles, race_world):
    race_world.add(fake_page("Lonely", 300, parsoid_page("Lonely", "<p>" + wiki_link("Ghost page") + "</p>")))
    result = articles.validate_link("Lonely", "Ghost page", day_one)
    assert not result.valid and result.reason == "target_missing"


def test_validate_link_outage_on_destination_raises(articles, race_world):
    articles.get_article("Minecraft", day_one)
    race_world.down = True
    with pytest.raises(wikipedia_unavailable_error):
        articles.validate_link("Minecraft", "Sweden", day_one)


def test_summary_cached_and_thumbnail_rewritten(articles, race_world):
    summary = articles.summary("Japan")
    assert summary.title == "Japan"
    assert summary.description == "island country in East Asia"
    assert summary.thumbnail_url.startswith("https://upload.wikimedia.org/")
    race_world.down = True
    assert articles.summary("Japan").extract == "Japan is a test article."


def test_real_fixture_pins(articles, wiki):
    wiki.add(fake_page("Mercury", 1387325808, load_fixture("Mercury")))
    article = articles.get_article("Mercury", day_one)
    assert article.revision_id == 1387325808
    assert "Mercury (planet)" in article.links


def test_extract_display_title():
    lowercase = '<span data-mw=\'{"parts":[{"template":{"target":{"wt":"Lowercase title","href":"./Template:Lowercase_title"}}}]}\'></span>'
    assert extract_display_title(lowercase, "IPhone") == "iPhone"
    meta = '<meta property="mw:PageProp/displaytitle" content="&lt;i&gt;Minecraft&lt;/i&gt;"/>'
    assert extract_display_title(meta, "Minecraft") == "Minecraft"
    assert extract_display_title("<p>x</p>", "Japan") == "Japan"


def test_prune_keeps_recent_pins(articles, race_world):
    articles.get_article("Minecraft", date(2020, 1, 1))
    articles.get_article("Japan")
    assert articles.cached_article_count() == 2
    removed = articles.prune(retention_days=14)
    assert removed == 1 and articles.cached_article_count() == 1


def test_pinned_revision_refetch_failure_serves_the_older_render(articles, race_world, monkeypatch):
    from app.db import session_scope
    from app.models import article_revision_model

    assert articles.get_article("Sweden", day_one).revision_id == 105
    with session_scope() as session:  # the stored render predates the current renderer
        session.get(article_revision_model, ("en", 105)).render_version = 0
    race_world.add_simple("Sweden", 205, ["Stockholm", "Japan"], "country in northern Europe")

    def unavailable(*_args, **_kwargs):
        raise wikipedia_unavailable_error("throttled")

    monkeypatch.setattr(articles.client, "revision_html", unavailable)
    article = articles.get_article("Sweden", day_one)
    assert article.revision_id == 105 and "Japan" not in article.links


def test_cached_canonical_titles(articles, race_world):
    articles.get_article("UK", day_one)
    assert articles.cached_canonical_titles(["UK", "Nowhere"]) == {"UK": "United Kingdom"}
