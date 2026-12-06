"""Deterministic challenge generation.

For (seed, active candidate pool, hop bounds) the generator walks a seeded pseudo-random sequence of start/target
pairs taken from two different Wikidata categories. For each pair it:
1. resolves the start title (redirects),
2. runs a bounded bidirectional BFS on Wikipedia's link graph: forward edges are the race links of the rendered,
   pinned articles, backward edges come from list=backlinks (incl. links through redirects),
3. re-checks every step of the best paths against the RENDERED html link sets of the pinned revisions
   (what the player will actually be able to click), discarding pairs that fail.
Generation is bounded by a request budget and a timeout (Wikimedia rate-limits anonymous clients hard).
The first verified pair wins and is cached (generated_challenge) and added to verified_pair.
If Wikipedia is unreachable or the budget runs out, a pair is picked (same seed -> same pick) from verified_pair,
which is preloaded from the committed app/seed/verified_pairs.json.
"""

from __future__ import annotations

import hashlib
import logging
import random
import re
import time
from dataclasses import dataclass
from datetime import date

from sqlalchemy import select

from app.challenge.path_search import bidirectional_search
from app.db import session_scope, upsert
from app.importer.candidate_store import active_candidates
from app.models import generated_challenge_model, utc_now, verified_pair_model
from app.wiki.article_service import article_not_found_error, article_service, today_utc
from app.wiki.wikipedia_client import budget_exhausted_error, request_budget, wikipedia_unavailable_error

logger = logging.getLogger("knowledge_service.challenge_generator")


class no_challenge_error(Exception):
    pass


@dataclass(frozen=True, slots=True)
class generated_challenge:
    start_title: str
    target_title: str
    shortest_hops: int
    shortest_path: list[str]
    source: str  # "wikidata" | "seed"


@dataclass(frozen=True, slots=True)
class pool_item:
    title: str
    category: str


class live_link_graph:
    """link_graph for one generation run, bounded by a request_budget.

    Forward edges are the race links of the RENDERED, pinned article (one REST request per article, and the article
    is then already cached for gameplay); backward edges come from list=backlinks (Action API)."""

    def __init__(self, articles: article_service, budget: request_budget, utc_date: date, max_backlinks: int = 1000) -> None:
        self._articles = articles
        self._budget = budget
        self._utc_date = utc_date
        self._max_backlinks = max_backlinks
        self._backward: dict[str, tuple[list[str], list[str]]] = {}

    def forward(self, title: str) -> list[str]:
        try:
            return self._articles.get_article(title, self._utc_date, self._budget).links
        except article_not_found_error:
            return []

    def backward(self, title: str) -> tuple[list[str], list[str]]:
        if title not in self._backward:
            self._backward[title] = self._articles.client.backlinks(title, self._max_backlinks, self._budget)
        return self._backward[title]


def is_daily_seed(seed: str) -> bool:
    return re.fullmatch(r"\d{4}-\d{2}-\d{2}", seed) is not None


def stable_int(*parts: str) -> int:
    return int(hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:16], 16)


class challenge_generator:
    def __init__(
        self,
        articles: article_service,
        timeout_s: float = 20.0,
        request_budget_size: int = 60,
        max_pair_attempts: int = 6,
        live_for_practice: bool = False,
    ) -> None:
        self.articles = articles
        # practice seeds (anything that is not a "YYYY-MM-DD" daily seed) use the verified-pair pool by default:
        # a live BFS costs dozens of uncached Wikipedia requests and Wikimedia throttles anonymous clients hard,
        # which would leave the player's first article unloadable right after generation.
        self.live_for_practice = live_for_practice
        self.timeout_s = timeout_s
        self.request_budget_size = request_budget_size
        self.max_pair_attempts = max_pair_attempts

    # ------------------------------------------------------------------ public

    def generate(self, seed: str, min_hops: int = 2, max_hops: int = 4, utc_date: date | None = None) -> generated_challenge:
        utc_date = utc_date or today_utc()
        pool_hash, pool = self.load_pool()
        cache_key = self.cache_key(seed, min_hops, max_hops)
        cached = self._cached(cache_key)
        if cached is not None:
            return cached

        result: generated_challenge | None = None
        live_allowed = self.live_for_practice or is_daily_seed(seed)
        if live_allowed and len(pool) >= 2:
            rng = random.Random(stable_int(seed, pool_hash))
            budget = request_budget(self.request_budget_size, time.monotonic() + self.timeout_s)
            try:
                result = self._generate_live(pool, rng, min_hops, max_hops, budget, utc_date)
            except (budget_exhausted_error, wikipedia_unavailable_error) as error:
                logger.warning("live_generation_stopped", extra={"seed": seed, "reason": str(error)})
            if result is not None:
                logger.info(
                    "challenge_generated",
                    extra={"seed": seed, "start": result.start_title, "target": result.target_title,
                           "hops": result.shortest_hops, "requests": budget.used},
                )
        if result is None:
            result = self.fallback(seed, min_hops, max_hops)
        self._store(cache_key, seed, result)
        return result

    def cache_key(self, seed: str, min_hops: int, max_hops: int) -> str:
        return hashlib.sha256(f"{seed}|{min_hops}|{max_hops}|{self.articles.lang}".encode("utf-8")).hexdigest()

    def fallback(self, seed: str, min_hops: int, max_hops: int) -> generated_challenge:
        with session_scope() as session:
            pairs = session.scalars(
                select(verified_pair_model)
                .where(verified_pair_model.hops >= min_hops, verified_pair_model.hops <= max_hops)
                .order_by(verified_pair_model.start_title, verified_pair_model.target_title)
            ).all()
        if not pairs:
            raise no_challenge_error("no verified pair is available and Wikipedia could not be used")
        pair = pairs[stable_int(seed, "fallback") % len(pairs)]
        return generated_challenge(pair.start_title, pair.target_title, pair.hops, list(pair.path), "seed")

    # ------------------------------------------------------------------ live generation

    def load_pool(self) -> tuple[str, list[pool_item]]:
        """(content hash of the pool, items): the pick sequence depends on the pool's content, not on its id."""
        _snapshot_id, rows = active_candidates()
        items = sorted((pool_item(row["enwiki_title"], row["category"]) for row in rows), key=lambda i: (i.category, i.title))
        digest = hashlib.sha256("|".join(f"{i.category}:{i.title}" for i in items).encode("utf-8")).hexdigest()
        return digest, items

    def _generate_live(
        self,
        pool: list[pool_item],
        rng: random.Random,
        min_hops: int,
        max_hops: int,
        budget: request_budget,
        utc_date: date,
    ) -> generated_challenge | None:
        by_category: dict[str, list[str]] = {}
        for item in pool:
            by_category.setdefault(item.category, []).append(item.title)
        categories = sorted(by_category)
        preferred = {item.title for item in pool}
        for _attempt in range(self.max_pair_attempts):
            if len(categories) >= 2:
                start_category, target_category = rng.sample(categories, 2)
            else:
                start_category = target_category = categories[0]
            start = rng.choice(by_category[start_category])
            target = rng.choice(by_category[target_category])
            if start == target:
                continue
            path = self.verify_pair(start, target, min_hops, max_hops, budget, utc_date, preferred)
            if path is not None:
                return generated_challenge(path[0], path[-1], len(path) - 1, path, "wikidata")
        return None

    def verify_pair(
        self,
        start: str,
        target: str,
        min_hops: int,
        max_hops: int,
        budget: request_budget,
        utc_date: date,
        preferred: set[str] | None = None,
    ) -> list[str] | None:
        """Canonical, render-checked shortest-found path from start to target, or None.

        1. start article (rendered, pinned) + redirects of the target; a direct link means "too close";
        2. exact two-hop probe (pages linked from start that link to the target);
        3. otherwise a bounded bidirectional BFS for 3..max_hops.
        Candidate paths are ranked (well-known pool topics first, then short titles) and render-checked."""
        preferred = preferred or set()
        try:
            start_article = self.articles.get_article(start, utc_date, budget)
            target_title = self.articles.require_title(target)  # Wikidata sitelinks are canonical titles
        except article_not_found_error:
            return None
        start_title = start_article.title
        if start_title == target_title:
            return None
        target_aliases = self.articles.client.redirects_to(target_title, budget)
        if self.articles.links_to(start_article, target_title, target_aliases):
            logger.info("pair_too_close", extra={"start": start_title, "target": target_title})
            return None
        order = {title: index for index, title in enumerate(start_article.links)}

        def rank(title: str) -> tuple:
            return (title not in preferred, title not in order, order.get(title, 0), len(title), title)

        candidates: list[list[str]] = []
        if min_hops <= 2 <= max_hops:
            bridges = self.articles.client.two_hop_bridges(start_title, [target_title, *target_aliases], budget=budget)
            candidates = [[start_title, bridge, target_title] for bridge in sorted(bridges, key=rank)[:3] if bridge != target_title]
        if not candidates and max_hops >= 3:
            graph = live_link_graph(self.articles, budget, utc_date)
            paths = bidirectional_search(graph, start_title, target_title, max_hops, rank=rank, max_expansions_per_level=4)
            candidates = [path for path in paths if len(path) - 1 >= max(min_hops, 2)]
        if not candidates:
            logger.info("pair_unreachable", extra={"start": start_title, "target": target_title})
            return None
        for path in candidates:
            checked = self.render_check(path, target_title, target_aliases, budget, utc_date)
            if checked is not None and min_hops <= len(checked) - 1 <= max_hops:
                return checked
        logger.info("pair_failed_render_check", extra={"start": start_title, "target": target_title})
        return None

    def render_check(
        self, path: list[str], target_title: str, target_aliases: list[str], budget: request_budget, utc_date: date
    ) -> list[str] | None:
        """Every step must be a race link in the rendered html of the pinned revision; returns canonical titles."""
        try:
            current = self.articles.get_article(path[0], utc_date, budget)
        except article_not_found_error:
            return None
        if self.articles.links_to(current, target_title, target_aliases) and len(path) > 2:
            return None  # the start links straight to the target: too easy
        canonical = [current.title]
        for raw_next in path[1:-1]:
            if raw_next not in current.links:
                aliases = self.articles.client.redirects_to(raw_next, budget)
                if not self.articles.links_to(current, raw_next, aliases):
                    return None
            try:
                current = self.articles.get_article(raw_next, utc_date, budget)
            except article_not_found_error:
                return None
            if current.title == target_title or current.title in canonical:
                return None
            canonical.append(current.title)
        if not self.articles.links_to(current, target_title, target_aliases):
            return None
        canonical.append(target_title)
        return canonical

    # ------------------------------------------------------------------ persistence

    def _cached(self, cache_key: str) -> generated_challenge | None:
        with session_scope() as session:
            row = session.get(generated_challenge_model, cache_key)
            if row is None:
                return None
            return generated_challenge(row.start_title, row.target_title, row.shortest_hops, list(row.shortest_path), row.source)

    def _store(self, cache_key: str, seed: str, result: generated_challenge) -> None:
        now = utc_now()
        with session_scope() as session:
            upsert(
                session,
                generated_challenge_model,
                [{
                    "cache_key": cache_key, "seed": seed[:200], "start_title": result.start_title,
                    "target_title": result.target_title, "shortest_path": result.shortest_path,
                    "shortest_hops": result.shortest_hops, "source": result.source, "created_at": now,
                }],
                ["cache_key"],
            )
            if result.source == "wikidata":
                upsert(
                    session,
                    verified_pair_model,
                    [{
                        "start_title": result.start_title, "target_title": result.target_title,
                        "path": result.shortest_path, "hops": result.shortest_hops, "verified_at": now,
                    }],
                    ["start_title", "target_title"],
                )
