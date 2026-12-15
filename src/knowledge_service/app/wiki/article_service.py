"""Article fetching with daily revision pins, redirect resolution, summaries and link validation.

Fairness: the first fetch of a canonical title on a UTC date pins its latest revision for that date; everybody gets
the same rendered HTML (and the same link set) for that title on that date.
Resilience: a pinned article is served from knowledge_db without touching Wikipedia; only uncached titles need
Wikipedia, and if it is unreachable they fail with wikipedia_unavailable_error (HTTP 503).
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import delete, func, select

from app.db import insert_ignore, session_scope, upsert
from app.models import article_pin_model, article_revision_model, article_summary_model, redirect_model, utc_now
from app.wiki.html_renderer import render_article, render_version, rewrite_image_url
from app.wiki.titles import is_article_title, normalise_title, title_to_url_segment
from app.wiki.wikipedia_client import (
    request_budget,
    strip_tags,
    wikipedia_client,
    wikipedia_not_found_error,
    wikipedia_unavailable_error,
)

logger = logging.getLogger("knowledge_service.article_service")

license_name = "CC BY-SA 4.0"
license_url = "https://creativecommons.org/licenses/by-sa/4.0/"

display_title_meta = re.compile(r'<meta[^>]+property="mw:PageProp/displaytitle"[^>]+content="([^"]*)"')
lowercase_title_template = re.compile(r'"wt":"(?:Lowercase title|Lowercase|Lowercasetitle|Lc title)"', re.I)


def extract_display_title(raw_html: str, title: str) -> str:
    """DISPLAYTITLE / {{Lowercase title}} from Parsoid HTML ('IPhone' -> 'iPhone'), else the title itself."""
    head = raw_html[:200_000]
    match = display_title_meta.search(head)
    if match:
        shown = strip_tags(match.group(1))
        if shown and shown.replace(" ", "_").lower() == title.replace(" ", "_").lower():
            return shown
    if lowercase_title_template.search(head) and title:
        return title[0].lower() + title[1:]
    return title


class article_not_found_error(Exception):
    pass


@dataclass(frozen=True, slots=True)
class resolved_title:
    title: str
    display_title: str


@dataclass(frozen=True, slots=True)
class article_record:
    title: str
    display_title: str
    revision_id: int
    html: str
    links: list[str]
    lang: str

    @property
    def base_url(self) -> str:
        return f"https://{self.lang}.wikipedia.org"

    @property
    def source_url(self) -> str:
        return f"{self.base_url}/w/index.php?title={title_to_url_segment(self.title)}&oldid={self.revision_id}"

    @property
    def history_url(self) -> str:
        return f"{self.base_url}/w/index.php?title={title_to_url_segment(self.title)}&action=history"


@dataclass(frozen=True, slots=True)
class link_validation:
    valid: bool
    reason: str | None = None
    canonical_title: str | None = None
    display_title: str | None = None


@dataclass(frozen=True, slots=True)
class article_summary:
    title: str
    display_title: str
    description: str | None
    extract: str | None
    thumbnail_url: str | None


def today_utc() -> date:
    return datetime.now(timezone.utc).date()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


class article_service:
    def __init__(
        self,
        client: wikipedia_client,
        redirect_ttl: timedelta = timedelta(hours=72),
        summary_ttl: timedelta = timedelta(hours=72),
    ) -> None:
        self.client = client
        self.lang = client.lang
        self.redirect_ttl = redirect_ttl
        self.summary_ttl = summary_ttl

    # ------------------------------------------------------------------ titles / redirects

    @staticmethod
    def require_title(raw: str) -> str:
        title = normalise_title(raw)
        if title is None or not is_article_title(title):
            raise article_not_found_error(f"'{raw}' is not a valid article title")
        return title

    def _store_resolution(self, canonical: str, display_title: str, sources: list[str]) -> None:
        now = utc_now()
        rows = [
            {"lang": self.lang, "from_title": source, "to_title": canonical, "display_title": display_title, "fetched_at": now}
            for source in {canonical, *sources}
            if source
        ]
        with session_scope() as session:
            upsert(session, redirect_model, rows, ["lang", "from_title"])

    def cached_resolution(self, title: str) -> redirect_model | None:
        with session_scope() as session:
            return session.get(redirect_model, (self.lang, title))

    def cached_canonical_titles(self, titles: list[str], chunk_size: int = 500) -> dict[str, str]:
        """title -> canonical title for every title whose redirect resolution is cached (no Wikipedia request).
        Titles without a cached resolution are left out (callers treat them as canonical)."""
        mapping: dict[str, str] = {}
        unique = list(dict.fromkeys(title for title in titles if title))
        with session_scope() as session:
            for index in range(0, len(unique), chunk_size):
                chunk = unique[index:index + chunk_size]
                rows = session.execute(
                    select(redirect_model.from_title, redirect_model.to_title).where(
                        redirect_model.lang == self.lang, redirect_model.from_title.in_(chunk)
                    )
                ).all()
                mapping.update({from_title: to_title for from_title, to_title in rows})
        return mapping

    def resolve(self, raw_title: str, budget: request_budget | None = None) -> resolved_title:
        """Normalise + follow redirects to the canonical main-namespace title (cached in the redirect table).

        A cache miss fetches (and pins for today) the article itself: one request, and the article is usually
        needed right after anyway."""
        title = self.require_title(raw_title)
        cached = self.cached_resolution(title)
        if cached is not None and utc_now() - _aware(cached.fetched_at) < self.redirect_ttl:
            return resolved_title(cached.to_title, cached.display_title or cached.to_title)
        try:
            article = self.get_article(title, today_utc(), budget)
        except wikipedia_unavailable_error:
            if cached is not None:
                return resolved_title(cached.to_title, cached.display_title or cached.to_title)
            raise
        return resolved_title(article.title, article.display_title)

    # ------------------------------------------------------------------ articles

    def _load_pinned(self, title: str, utc_date: date) -> article_revision_model | None:
        with session_scope() as session:
            pin = session.get(article_pin_model, (self.lang, title, utc_date))
            if pin is None:
                return None
            return session.get(article_revision_model, (self.lang, pin.revision_id))

    def _record(self, revision: article_revision_model) -> article_record:
        return article_record(
            title=revision.title,
            display_title=revision.display_title,
            revision_id=int(revision.revision_id),
            html=revision.html,
            links=list(revision.links or []),
            lang=self.lang,
        )

    def get_article(
        self, raw_title: str, utc_date: date | None = None, budget: request_budget | None = None
    ) -> article_record:
        """Pinned, rendered article for (title, UTC date). Raises article_not_found_error / wikipedia_unavailable_error.

        Cached pin: zero requests. Otherwise one REST request (two when the title is a redirect)."""
        utc_date = utc_date or today_utc()
        title = self.require_title(raw_title)

        cached = self.cached_resolution(title)
        stale = self._load_pinned(cached.to_title if cached is not None else title, utc_date)
        if stale is not None and stale.render_version == render_version:
            return self._record(stale)

        try:
            page = self.client.page_html(title, budget)
        except wikipedia_not_found_error as error:
            raise article_not_found_error(str(error)) from error
        except wikipedia_unavailable_error:
            if stale is not None:  # old renderer output is better than nothing during an outage
                return self._record(stale)
            raise
        canonical = normalise_title(page.title) or page.title
        if not is_article_title(canonical):
            raise article_not_found_error(f"'{title}' is not an encyclopedia article")
        display_title = extract_display_title(page.html, canonical)
        self._store_resolution(canonical, display_title, [title, *page.redirected_from])

        with session_scope() as session:
            pin = session.get(article_pin_model, (self.lang, canonical, utc_date))
            revision_id = int(pin.revision_id) if pin is not None else page.revision_id
            revision = session.get(article_revision_model, (self.lang, revision_id))
        if revision is None or revision.render_version != render_version:
            if revision_id == page.revision_id:
                raw_html = page.html
            else:
                try:
                    raw_html = self.client.revision_html(revision_id, budget)
                except wikipedia_not_found_error as error:
                    raise article_not_found_error(str(error)) from error
                except wikipedia_unavailable_error:
                    # the pinned revision could not be re-fetched: an older render of it (or of today's pin) is
                    # better than a 503, and keeps everybody on the pinned revision
                    if revision is not None:
                        return self._record(revision)
                    if stale is not None:
                        return self._record(stale)
                    raise
            revision = self._store_revision(canonical, display_title, revision_id, raw_html)

        if pin is None:
            with session_scope() as session:
                insert_ignore(
                    session,
                    article_pin_model,
                    [{"lang": self.lang, "title": canonical, "utc_date": utc_date, "revision_id": revision_id, "pinned_at": utc_now()}],
                )
            with session_scope() as session:
                pin = session.get(article_pin_model, (self.lang, canonical, utc_date))
                if pin is not None and int(pin.revision_id) != revision_id:  # lost a race: someone pinned first
                    winner = session.get(article_revision_model, (self.lang, pin.revision_id))
                    if winner is not None:
                        revision = winner
        return self._record(revision)

    def _store_revision(self, title: str, display_title: str, revision_id: int, raw_html: str) -> article_revision_model:
        rendered = render_article(raw_html, title)
        row = {
            "lang": self.lang,
            "revision_id": revision_id,
            "title": title,
            "display_title": display_title,
            "html": rendered.html,
            "links": rendered.links,
            "render_version": render_version,
            "fetched_at": utc_now(),
        }
        with session_scope() as session:
            upsert(session, article_revision_model, [row], ["lang", "revision_id"])
        logger.info(
            "article_rendered",
            extra={"title": title, "revision_id": revision_id, "link_count": len(rendered.links), "bytes": len(rendered.html)},
        )
        return article_revision_model(**row)

    # ------------------------------------------------------------------ moves

    def validate_link(self, from_title: str, to_title: str, utc_date: date | None = None) -> link_validation:
        """valid iff to_title is a race link of the pinned from_title; then resolve it and make sure it can be served."""
        utc_date = utc_date or today_utc()
        source = self.get_article(from_title, utc_date)
        target = normalise_title(to_title)
        if target is None or not is_article_title(target):
            return link_validation(False, "invalid_title")
        if target not in set(source.links):
            return link_validation(False, "link_not_in_article")
        try:
            destination = self.get_article(target, utc_date)  # resolves redirects; 503 here keeps game state intact
        except article_not_found_error:
            return link_validation(False, "target_missing")
        return link_validation(True, None, destination.title, destination.display_title)

    def links_to(self, source: article_record, target_title: str, aliases: list[str]) -> list[str]:
        """Race links of source that lead to target (directly or through one of its redirect titles)."""
        wanted = {target_title, *aliases}
        return [link for link in source.links if link in wanted]

    # ------------------------------------------------------------------ summaries

    def summary(self, raw_title: str) -> article_summary:
        title = self.require_title(raw_title)
        cached_resolution = self.cached_resolution(title)
        canonical_guess = cached_resolution.to_title if cached_resolution is not None else title
        with session_scope() as session:
            cached = session.get(article_summary_model, (self.lang, canonical_guess))
        if cached is not None and utc_now() - _aware(cached.fetched_at) < self.summary_ttl:
            return _summary(cached)
        try:
            data = self.client.summary(title)
        except wikipedia_unavailable_error:
            if cached is not None:
                return _summary(cached)
            raise
        if data is None or data["namespace"] != 0:
            raise article_not_found_error(f"article '{title}' does not exist")
        row = {
            "lang": self.lang,
            "title": data["title"],
            "display_title": data["display_title"],
            "description": data["description"],
            "extract": (data["extract"] or "")[:1200] or None,
            "thumbnail_url": rewrite_image_url(data["thumbnail_url"]),
            "fetched_at": utc_now(),
        }
        with session_scope() as session:
            upsert(session, article_summary_model, [row], ["lang", "title"])
            upsert(
                session,
                redirect_model,
                [
                    {"lang": self.lang, "from_title": source, "to_title": data["title"], "display_title": data["display_title"], "fetched_at": row["fetched_at"]}
                    for source in {title, data["title"]}
                ],
                ["lang", "from_title"],
            )
        return article_summary(row["title"], row["display_title"], row["description"], row["extract"], row["thumbnail_url"])

    # ------------------------------------------------------------------ maintenance

    def cached_article_count(self) -> int:
        with session_scope() as session:
            return int(session.scalar(select(func.count()).select_from(article_revision_model)) or 0)

    def prune(self, retention_days: int) -> int:
        """Drop pins older than retention_days and revisions no pin references any more."""
        cutoff = today_utc() - timedelta(days=retention_days)
        with session_scope() as session:
            session.execute(delete(article_pin_model).where(article_pin_model.utc_date < cutoff))
            still_pinned = (
                select(article_pin_model.revision_id)
                .where(
                    article_pin_model.lang == article_revision_model.lang,
                    article_pin_model.revision_id == article_revision_model.revision_id,
                )
                .exists()
            )
            result = session.execute(delete(article_revision_model).where(~still_pinned))
            return int(result.rowcount or 0)


def _summary(row: article_summary_model) -> article_summary:
    return article_summary(row.title, row.display_title, row.description, row.extract, row.thumbnail_url)
