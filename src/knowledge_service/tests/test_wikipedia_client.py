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
    assert seen[0].headers["user-agent"] == "WikiRunStudentProject/1.0 (https://github.com/imzesk; educational project) httpx"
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


def test_parse_retry_after_seconds_and_http_date():
    from email.utils import format_datetime
    from datetime import datetime, timezone

    from app.wiki.wikipedia_client import parse_retry_after

    assert parse_retry_after("120") == 120.0
    assert parse_retry_after(None) is None and parse_retry_after("soon") is None
    now = datetime(2026, 12, 2, 10, 0, 0, tzinfo=timezone.utc)
    later = format_datetime(datetime(2026, 12, 2, 10, 1, 30, tzinfo=timezone.utc), usegmt=True)
    assert parse_retry_after(later, now=now.timestamp()) == 90.0
    earlier = format_datetime(datetime(2026, 12, 2, 9, 0, 0, tzinfo=timezone.utc), usegmt=True)
    assert parse_retry_after(earlier, now=now.timestamp()) == 0.0


def test_rate_limit_with_http_date_retry_after_blocks_the_gate():
    from email.utils import format_datetime
    from datetime import datetime, timedelta, timezone

    calls = []

    def handler(request):
        calls.append(request)
        when = format_datetime(datetime.now(timezone.utc) + timedelta(seconds=60), usegmt=True)
        return httpx.Response(429, headers={"Retry-After": when})

    client, sleeps = make_client(handler, max_wait_s=4.0)
    with pytest.raises(wikipedia_unavailable_error, match="rate limited"):
        client.page_html("Japan")
    assert len(calls) == 1 and client.rate_limited_for_s > 50


def test_long_503_retry_after_closes_the_gate():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(503, headers={"Retry-After": "120"})

    client, sleeps = make_client(handler, max_retries=3, max_wait_s=4.0)
    with pytest.raises(wikipedia_unavailable_error):
        client.page_html("Japan")
    assert len(calls) == 1 and sleeps == [10.0]  # backed off the cap, then the gate refused to hammer
    assert client.rate_limited_for_s > 100


def test_probe_respects_the_rate_limit_gate_and_extends_it():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(429, headers={"Retry-After": "30"})

    client, _ = make_client(handler)
    assert client.probe() is True  # throttled still means reachable
    assert len(calls) == 1 and client.rate_limited_for_s > 20
    assert client.probe() is True
    assert len(calls) == 1  # no request while blocked


def test_probe_waits_for_a_free_request_slot():
    import threading

    from app.wiki import wikipedia_client as module

    client, _ = make_client(lambda request: httpx.Response(200))
    for _ in range(module.max_concurrent_requests):
        client._in_flight.acquire()
    done = threading.Event()
    worker = threading.Thread(target=lambda: (client.probe(), done.set()), daemon=True)
    worker.start()
    assert not done.wait(0.2)  # all slots busy: the probe does not jump the queue
    client._in_flight.release()
    assert done.wait(2)
    for _ in range(module.max_concurrent_requests - 1):
        client._in_flight.release()
