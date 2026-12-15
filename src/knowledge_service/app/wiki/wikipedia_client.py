"""Polite Wikipedia client: MediaWiki core REST API (Parsoid HTML) + Action API.

- User-Agent identifies the project (no personal data); every request has a timeout.
- Wikimedia rate-limits anonymous, uncached requests hard (measured 2026-12-01: about 10 cache misses per ~45 s per
  client, answered with 429 + Retry-After). The client honours Retry-After with a process-wide gate: while blocked,
  interactive callers fail fast (wikipedia_unavailable_error -> HTTP 503 for uncached data) instead of hammering,
  and offline tools wait (max_wait_s).
- 5xx / network errors are retried with exponential backoff; Action API calls send maxlag=5 and retry on maxlag.
- One request per uncached article: GET /api/rest_v1/page/html/{title} (no query string, so Wikimedia's CDN can
  answer it from cache; the uncacheable /w/rest.php variant is always a "pass" and counts against the throttle)
  returns the latest revision's Parsoid HTML with its revision id (Content-Revision-Id), or a 307 whose location
  names the redirect target, which is then requested through the same cacheable path.
"""

from __future__ import annotations

import html as html_lib
import logging
import re
import threading
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import timezone
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import quote, unquote, urlsplit

import httpx

logger = logging.getLogger("knowledge_service.wikipedia_client")

max_backoff_s = 10.0
max_redirect_hops = 3
# Wikimedia etiquette: never more than this many requests in flight from this process
max_concurrent_requests = 3
default_user_agent = "WikiRunStudentProject/1.0 (https://github.com/imzesk; educational project) httpx"


class wikipedia_unavailable_error(Exception):
    """Wikipedia could not be used right now (network error, rate limited, persistent 5xx)."""


class wikipedia_not_found_error(Exception):
    pass


class budget_exhausted_error(Exception):
    """A bounded operation (challenge generation) ran out of requests or time."""


@dataclass(slots=True)
class request_budget:
    max_requests: int
    deadline: float  # time.monotonic() value
    used: int = 0

    def spend(self) -> None:
        if self.used >= self.max_requests:
            raise budget_exhausted_error(f"request budget of {self.max_requests} exhausted")
        if time.monotonic() > self.deadline:
            raise budget_exhausted_error("time budget exhausted")
        self.used += 1

    @property
    def seconds_left(self) -> float:
        return self.deadline - time.monotonic()


@dataclass(frozen=True, slots=True)
class page_html_result:
    title: str  # canonical title (after following redirects)
    revision_id: int
    html: str
    redirected_from: list[str]


def parse_retry_after(value: str | None, now: float | None = None) -> float | None:
    """Retry-After in seconds: delta-seconds ("120") or an HTTP-date ("Wed, 02 Dec 2026 10:00:00 GMT"). None when
    absent or unparsable; a date in the past gives 0."""
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        return float(value)
    try:
        moment = parsedate_to_datetime(value)
    except (TypeError, ValueError, IndexError):
        return None
    if moment is None:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    current = now if now is not None else time.time()
    return max(0.0, moment.timestamp() - current)


def strip_tags(value: str) -> str:
    return html_lib.unescape(re.sub(r"<[^>]*>", "", value)).strip()


def title_segment(title: str) -> str:
    return quote(title.replace(" ", "_"), safe="")


class wikipedia_client:
    def __init__(
        self,
        lang: str = "en",
        user_agent: str = default_user_agent,
        timeout_s: float = 15.0,
        max_retries: int = 3,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        max_wait_s: float = 4.0,
        api_base_url: str = "",
    ) -> None:
        self.lang = lang
        # public base url (used for source/history links); api_base_url only changes where requests go
        self.base_url = f"https://{lang}.wikipedia.org"
        self.max_wait_s = max_wait_s
        self._max_retries = max_retries
        self._sleep = sleep
        self._http = httpx.Client(
            base_url=api_base_url or self.base_url,
            headers={"User-Agent": user_agent, "Accept-Encoding": "gzip"},
            timeout=httpx.Timeout(timeout_s, connect=min(timeout_s, 8.0)),
            follow_redirects=False,
            transport=transport,
        )
        self._state_lock = threading.Lock()
        self._in_flight = threading.BoundedSemaphore(max_concurrent_requests)
        self._blocked_until = 0.0
        self.last_success_at: float | None = None
        self.last_failure_at: float | None = None
        self.request_count = 0

    def close(self) -> None:
        self._http.close()

    # ------------------------------------------------------------------ state

    def _mark(self, ok: bool) -> None:
        with self._state_lock:
            if ok:
                self.last_success_at = time.monotonic()
            else:
                self.last_failure_at = time.monotonic()

    @property
    def reachable(self) -> bool | None:
        """Last known reachability (None = never tried). Being rate limited still counts as reachable."""
        with self._state_lock:
            if self.last_success_at is None and self.last_failure_at is None:
                return None
            return (self.last_success_at or 0) >= (self.last_failure_at or 0)

    @property
    def rate_limited_for_s(self) -> float:
        with self._state_lock:
            return max(0.0, self._blocked_until - time.monotonic())

    def _block(self, seconds: float) -> None:
        with self._state_lock:
            self._blocked_until = max(self._blocked_until, time.monotonic() + seconds)

    def _wait_for_gate(self, budget: request_budget | None) -> None:
        wait = self.rate_limited_for_s
        if wait <= 0:
            return
        if budget is not None and budget.seconds_left < wait:
            raise budget_exhausted_error(f"rate limited by Wikipedia for {wait:.0f}s")
        if wait > self.max_wait_s and budget is None:
            raise wikipedia_unavailable_error(f"rate limited by Wikipedia, retry in {wait:.0f}s")
        self._sleep(wait)

    # ------------------------------------------------------------------ low level

    def _request(self, path: str, params: dict[str, Any] | None, budget: request_budget | None) -> httpx.Response:
        """GET with the rate-limit gate and retries on network errors, 429, 5xx and maxlag.
        Other statuses (2xx, 3xx, 4xx) are returned to the caller."""
        attempt = 0
        while True:
            self._wait_for_gate(budget)
            if budget is not None:
                budget.spend()
            self.request_count += 1
            status: int | None = None
            retry_after: str | None = None
            try:
                with self._in_flight:
                    response = self._http.get(path, params=params)
            except httpx.HTTPError as error:
                detail = error.__class__.__name__
            else:
                status = response.status_code
                retry_after = response.headers.get("Retry-After")
                detail = ""
                if status == 200 and path.startswith("/w/api.php") and _maxlag_error(response) is not None:
                    status, retry_after = 503, retry_after or "5"
                elif status != 429 and status < 500:
                    self._mark(True)
                    return response
            attempt += 1
            retry_after_s = parse_retry_after(retry_after)
            if status == 429:
                seconds = retry_after_s if retry_after_s is not None else 10.0
                self._block(seconds)
                self._mark(True)  # reachable, just throttled
                logger.warning("wikipedia_rate_limited", extra={"retry_after_s": seconds, "path": path})
                if attempt > self._max_retries:
                    raise wikipedia_unavailable_error(f"rate limited by Wikipedia, retry in {seconds:.0f}s")
                continue  # the gate waits (or fails fast) before the next attempt
            if attempt > self._max_retries:
                self._mark(False)
                raise wikipedia_unavailable_error(f"Wikipedia unreachable after {attempt} attempts (status={status} {detail})")
            if retry_after_s is not None and retry_after_s > max_backoff_s:
                # longer than this loop backs off: close the gate for every caller so the server's wish is honoured
                self._block(retry_after_s)
            delay = min(retry_after_s if retry_after_s is not None else 0.5 * 2 ** (attempt - 1), max_backoff_s)
            if budget is not None and budget.seconds_left < delay:
                raise budget_exhausted_error("time budget exhausted while backing off")
            logger.warning("wikipedia_retry", extra={"status": status, "attempt": attempt, "delay_s": delay, "path": path})
            self._sleep(delay)

    def action(self, params: dict[str, Any], budget: request_budget | None = None) -> dict:
        query = {"format": "json", "formatversion": "2", "maxlag": "5", "errorformat": "plaintext", **params}
        response = self._request("/w/api.php", query, budget)
        if response.status_code != 200:
            raise wikipedia_unavailable_error(f"Action API returned {response.status_code}")
        payload = response.json()
        if "error" in payload or "errors" in payload:
            raise wikipedia_unavailable_error(f"Action API error: {str(payload.get('error') or payload.get('errors'))[:200]}")
        return payload

    def action_continued(
        self, params: dict[str, Any], max_requests: int, budget: request_budget | None = None
    ) -> Iterator[dict]:
        """Yield each page of an Action API query, following 'continue' up to max_requests."""
        cont: dict[str, Any] = {}
        for _ in range(max_requests):
            payload = self.action({**params, **cont}, budget)
            yield payload
            cont = payload.get("continue") or {}
            if not cont:
                return

    # ------------------------------------------------------------------ REST API

    def page_html(self, title: str, budget: request_budget | None = None) -> page_html_result:
        """Latest Parsoid HTML of title, following redirects manually. Raises wikipedia_not_found_error."""
        current = title
        redirected_from: list[str] = []
        for _ in range(max_redirect_hops + 1):
            response = self._request(f"/api/rest_v1/page/html/{title_segment(current)}", None, budget)
            if response.status_code in (301, 302, 303, 307, 308):
                target = _title_from_location(response.headers.get("location", ""))
                if not target or target == current:
                    raise wikipedia_unavailable_error(f"unexpected redirect for {current}")
                redirected_from.append(current)
                current = target
                continue
            if response.status_code == 404:
                raise wikipedia_not_found_error(f"article '{current}' does not exist")
            if response.status_code != 200:
                raise wikipedia_unavailable_error(f"page html returned {response.status_code}")
            revision_id = int(response.headers.get("content-revision-id") or 0)
            if revision_id <= 0:
                match = re.search(r"Special:Redirect/revision/(\d+)", response.text[:4000])
                revision_id = int(match.group(1)) if match else 0
            if revision_id <= 0:
                raise wikipedia_unavailable_error(f"no revision id for {current}")
            return page_html_result(current, revision_id, response.text, redirected_from)
        raise wikipedia_unavailable_error(f"too many redirects for {title}")

    def revision_html(self, revision_id: int, budget: request_budget | None = None) -> str:
        response = self._request(f"/w/rest.php/v1/revision/{int(revision_id)}/html", None, budget)
        if response.status_code == 404:
            raise wikipedia_not_found_error(f"revision {revision_id} not found")
        if response.status_code != 200:
            raise wikipedia_unavailable_error(f"revision html returned {response.status_code}")
        return response.text

    def summary(self, title: str) -> dict | None:
        """REST page summary (follows redirects); Action API fallback if that endpoint misbehaves."""
        response = self._request(f"/api/rest_v1/page/summary/{title_segment(title)}", {"redirect": "true"}, None)
        if response.status_code in (301, 302, 303, 307, 308):
            target = _title_from_location(response.headers.get("location", ""))
            if target and target != title:
                response = self._request(f"/api/rest_v1/page/summary/{title_segment(target)}", None, None)
        if response.status_code == 404:
            return None
        if response.status_code == 200:
            data = response.json()
            if data.get("type") in ("no-extract", "standard", "disambiguation", "mainpage"):
                titles = data.get("titles") or {}
                return {
                    "title": (titles.get("canonical") or data.get("title") or title).replace("_", " "),
                    "namespace": int((data.get("namespace") or {}).get("id", 0)),
                    "display_title": strip_tags(titles.get("display") or data.get("displaytitle") or data.get("title") or title),
                    "description": data.get("description"),
                    "extract": (data.get("extract") or "").strip() or None,
                    "thumbnail_url": (data.get("thumbnail") or {}).get("source"),
                }
        return self._summary_action(title)

    def _summary_action(self, title: str) -> dict | None:
        payload = self.action(
            {
                "action": "query", "titles": title, "redirects": "1", "prop": "extracts|pageimages|description|info",
                "inprop": "displaytitle", "exintro": "1", "explaintext": "1", "exsentences": "3",
                "piprop": "thumbnail", "pithumbsize": "320",
            }
        )
        pages = payload.get("query", {}).get("pages", [])
        if not pages or pages[0].get("missing") or pages[0].get("invalid"):
            return None
        page = pages[0]
        return {
            "title": page["title"],
            "namespace": int(page.get("ns", 0)),
            "display_title": strip_tags(page.get("displaytitle") or page["title"]),
            "description": page.get("description"),
            "extract": (page.get("extract") or "").strip() or None,
            "thumbnail_url": (page.get("thumbnail") or {}).get("source"),
        }

    # ------------------------------------------------------------------ Action API graph helpers

    def backlinks(
        self, title: str, max_links: int = 1000, budget: request_budget | None = None
    ) -> tuple[list[str], list[str]]:
        """(main-namespace pages linking to title, directly or through a redirect; redirect titles of title)."""
        linkers: list[str] = []
        aliases: list[str] = []
        params = {
            "action": "query", "list": "backlinks", "bltitle": title, "blnamespace": "0",
            "bllimit": "max", "blredirect": "1",
        }
        for payload in self.action_continued(params, max_requests=max(1, max_links // 500), budget=budget):
            for item in payload.get("query", {}).get("backlinks", []):
                if item.get("redirect"):
                    aliases.append(item["title"])
                    linkers.extend(sub["title"] for sub in item.get("redirlinks", []) if sub.get("ns", 0) == 0)
                else:
                    linkers.append(item["title"])
            if len(linkers) >= max_links:
                break
        return list(dict.fromkeys(linkers)), aliases

    def two_hop_bridges(
        self, start: str, targets: list[str], max_requests: int = 4, budget: request_budget | None = None
    ) -> list[str]:
        """Main-namespace pages linked from start that themselves link to one of targets (exact 2-hop meet points).

        generator=links enumerates start's links (redirects resolved) and prop=links&pltitles keeps, per page,
        only links to the targets: about one request per 500 links of start."""
        bridges: list[str] = []
        params = {
            "action": "query", "generator": "links", "titles": start, "gplnamespace": "0", "gpllimit": "max",
            "redirects": "1", "prop": "links", "pltitles": "|".join(targets[:50]), "pllimit": "max",
        }
        for payload in self.action_continued(params, max_requests=max_requests, budget=budget):
            for page in payload.get("query", {}).get("pages", []):
                if page.get("links") and page.get("ns", 0) == 0:
                    bridges.append(page["title"])
        return list(dict.fromkeys(bridges))

    def redirects_to(self, title: str, budget: request_budget | None = None) -> list[str]:
        payload = self.action(
            {"action": "query", "titles": title, "prop": "redirects", "rdnamespace": "0", "rdlimit": "max"}, budget
        )
        aliases: list[str] = []
        for page in payload.get("query", {}).get("pages", []):
            aliases.extend(item["title"] for item in page.get("redirects", []))
        return aliases

    def probe(self) -> bool:
        """Cheap reachability check on an edge-cached endpoint (does not use the uncached-request allowance).
        It obeys the same etiquette as every other request: no request while a Retry-After block is active (being
        throttled still means reachable), at most max_concurrent_requests in flight, and a 429 extends the block."""
        if self.rate_limited_for_s > 0:
            return True
        try:
            with self._in_flight:
                response = self._http.get("/w/rest.php/v1/page/Main_Page/bare")
        except httpx.HTTPError:
            self._mark(False)
            return False
        if response.status_code == 429:
            retry_after_s = parse_retry_after(response.headers.get("Retry-After"))
            self._block(retry_after_s if retry_after_s is not None else 10.0)
            self._mark(True)
            return True
        ok = response.status_code < 500
        self._mark(ok)
        return ok

def _title_from_location(location: str) -> str | None:
    """'/w/rest.php/v1/page/United_Kingdom/html?redirect=no' -> 'United Kingdom'."""
    path = urlsplit(location).path
    if path and "/" not in path:  # relative location ("United_Kingdom")
        return unquote(path).replace("_", " ")
    match = re.search(r"/page/(?:summary/|html/)?([^/]+)(?:/html)?/?$", path)
    if not match:
        return None
    return unquote(match.group(1)).replace("_", " ")


def _maxlag_error(response: httpx.Response) -> str | None:
    if "application/json" not in response.headers.get("content-type", ""):
        return None
    try:
        payload = response.json()
    except ValueError:
        return None
    if not isinstance(payload, dict):
        return None
    error = payload.get("error")
    if isinstance(error, dict) and error.get("code") == "maxlag":
        return str(error.get("info", "maxlag"))
    errors = payload.get("errors")
    if isinstance(errors, list) and any(isinstance(e, dict) and e.get("code") == "maxlag" for e in errors):
        return "maxlag"
    return None
