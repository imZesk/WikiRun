import httpx
import pytest

from app.wiki.wikipedia_client import (
    _title_from_location,
    budget_exhausted_error,
    request_budget,
    wikipedia_client,
    wikipedia_not_found_error,
    wikipedia_unavailable_error,
)


def make_client(handler, **kwargs):
    sleeps = []
    client = wikipedia_client("en", transport=httpx.MockTransport(handler), sleep=sleeps.append, **kwargs)
    return client, sleeps


def test_user_agent_and_maxlag_are_sent():
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json={"query": {}})

    client, _ = make_client(handler)
    client.action({"action": "query", "titles": "Japan"})
    assert seen[0].headers["user-agent"] == "WikiRunStudentProject/1.0 (educational project)"
    assert seen[0].url.params["maxlag"] == "5" and seen[0].url.params["format"] == "json"


def test_retries_5xx_with_backoff():
    answers = iter([httpx.Response(503), httpx.Response(502), httpx.Response(200, json={"query": {}})])
    client, sleeps = make_client(lambda request: next(answers), max_retries=3)
    assert client.action({"action": "query"}) == {"query": {}}
    assert sleeps == [0.5, 1.0]


def test_maxlag_is_retried():
    answers = iter([
        httpx.Response(200, json={"error": {"code": "maxlag", "info": "lagged"}}, headers={"Retry-After": "2"}),
        httpx.Response(200, json={"query": {"ok": True}}),
    ])
    client, sleeps = make_client(lambda request: next(answers))
    assert client.action({"action": "query"})["query"]["ok"] is True
    assert sleeps == [2.0]


def test_rate_limit_gate_fails_fast_for_interactive_calls():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(429, headers={"Retry-After": "40"}, text="You are making too many requests")

    client, sleeps = make_client(handler, max_wait_s=4.0)
    with pytest.raises(wikipedia_unavailable_error, match="rate limited"):
        client.page_html("Japan")
    assert len(calls) == 1 and sleeps == []  # no hammering while blocked
    assert client.rate_limited_for_s > 30
    with pytest.raises(wikipedia_unavailable_error):
        client.page_html("France")
    assert len(calls) == 1
    assert client.reachable is True  # throttled is not down


def test_rate_limit_gate_waits_for_short_retry_after():
    answers = iter([httpx.Response(429, headers={"Retry-After": "2"}), httpx.Response(200, json={"query": {}})])
    client, sleeps = make_client(lambda request: next(answers), max_wait_s=4.0)
    assert client.action({"action": "query"}) == {"query": {}}
    assert len(sleeps) == 1 and 1.0 < sleeps[0] <= 2.0


def test_budget_is_enforced():
    client, _ = make_client(lambda request: httpx.Response(200, json={"query": {}}))
    budget = request_budget(1, deadline=10**12)
    client.action({"action": "query"}, budget)
    with pytest.raises(budget_exhausted_error):
        client.action({"action": "query"}, budget)


def test_network_errors_become_unavailable():
    def handler(request):
        raise httpx.ConnectError("down", request=request)

    client, _ = make_client(handler, max_retries=2)
    with pytest.raises(wikipedia_unavailable_error):
        client.page_html("Japan")
    assert client.reachable is False


def test_page_html_follows_redirects_and_reads_revision():
    def handler(request):
        if request.url.path == "/api/rest_v1/page/html/UK":
            return httpx.Response(307, headers={"location": "/w/rest.php/v1/page/United_Kingdom/html?redirect=no"})
        if request.url.path == "/api/rest_v1/page/html/United_Kingdom":
            assert not request.url.params  # no query string: keeps the request CDN-cacheable
            return httpx.Response(200, text="<html></html>", headers={"content-revision-id": "42"})
        return httpx.Response(404)

    client, _ = make_client(handler)
    page = client.page_html("UK")
    assert (page.title, page.revision_id, page.redirected_from) == ("United Kingdom", 42, ["UK"])
    with pytest.raises(wikipedia_not_found_error):
        client.page_html("Nope")


def test_title_from_location():
    assert _title_from_location("/w/rest.php/v1/page/United_Kingdom/html?redirect=no") == "United Kingdom"
    assert _title_from_location("/w/rest.php/v1/page/AC%2FDC/html") == "AC/DC"
    assert _title_from_location("/api/rest_v1/page/html/United_Kingdom") == "United Kingdom"
    assert _title_from_location("United_Kingdom") == "United Kingdom"


def test_backlinks_include_links_through_redirects():
    payload = {"query": {"backlinks": [
        {"ns": 0, "title": "Sweden"},
        {"ns": 0, "title": "UK", "redirect": True, "redirlinks": [{"ns": 0, "title": "London"}, {"ns": 2, "title": "User:X"}]},
    ]}}
    client, _ = make_client(lambda request: httpx.Response(200, json=payload))
    assert client.backlinks("United Kingdom") == (["Sweden", "London"], ["UK"])
