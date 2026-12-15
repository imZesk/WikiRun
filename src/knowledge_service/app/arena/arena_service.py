"""Arena (1v1 ranked races): match pairs, cheap proximity and the WikiBot opponent.

- Pair: a random render-verified pair (any theme, or one theme) from verified_pair, the same pool dailies fall back to
  and practice races use, minus pairs that are today's (or tomorrow's) daily. Articles are pinned per UTC date, so both players see the same revisions.
- Proximity (no BFS per move): the target's backlinks (MediaWiki list=backlinks, namespace 0, up to 500 = one request)
  are cached in knowledge_db per pinned target revision. For the article a player is on:
  `arrived` (it is the target), `one_click` (it links to the target), `two_clicks` (one of its links is a backlink of
  the target), else `far`.
- WikiBot: takes the target when it is linked; otherwise asks DeepSeek (OpenAI-compatible API, same settings as the
  practice hints) to choose among a shortlist of the page's links (backlinks of the target first). Invalid answers,
  API errors and timeouts fall back to a backlink link, else a random unvisited link. Lower skill adds detours.
"""

from __future__ import annotations

import asyncio
import json
import logging
import random
import re
import threading
from dataclasses import dataclass
from datetime import date
from typing import Any

import httpx
from sqlalchemy import delete, select

from app.challenge.themes import default_theme, is_theme
from app.db import session_scope, upsert
from app.models import arena_backlinks_model, not_a_live_daily, utc_now, verified_pair_model
from app.wiki.article_service import article_not_found_error, article_service, today_utc
from app.wiki.titles import normalise_title
from app.wiki.wikipedia_client import wikipedia_unavailable_error

logger = logging.getLogger("knowledge_service.arena_service")

max_backlinks = 500
max_shortlist = 150
detour_weight = 0.35
min_pair_hops = 2
max_pair_hops = 4

bot_system_prompt = """You are WikiBot, an AI playing WikiRun: a race across English Wikipedia where you start on one \
article and must reach a target article only by clicking links inside the article text.

You receive the article you are on, the target (title and description), the articles you already visited and a list \
of links on the current page. Links marked as "links_to_target" lead to articles that link straight to the target.

Choose the ONE link that most likely gets you to the target in the fewest clicks. Never choose an article you already \
visited. Answer with JSON only: {"choice": "<exact link title from the list>", "reason": "<at most 20 words>"}"""


class arena_error(Exception):
    pass


@dataclass(frozen=True, slots=True)
class arena_pair:
    start_title: str
    target_title: str
    shortest_hops: int
    shortest_path: list[str]
    theme: str


@dataclass(frozen=True, slots=True)
class bot_move_result:
    choice: str
    reason: str
    source: str  # "llm" | "fallback" | "direct"


@dataclass(slots=True)
class bot_context:
    current_title: str
    target_title: str
    target_description: str | None
    links: list[str]  # unvisited race links of the current page
    shortlist: list[str]
    bridges: set[str]  # links that are backlinks of the target
    direct: str | None  # link leading to the target, when present
    visited: list[str]


class arena_service:
    def __init__(self, articles: article_service) -> None:
        self.articles = articles
        self._lock = threading.Lock()
        self._memory: dict[tuple[str, int], tuple[frozenset[str], tuple[str, ...]]] = {}

    # ------------------------------------------------------------------ pairs

    def pick_pair(self, theme: str | None = None, rng: random.Random | None = None) -> arena_pair:
        """Random verified pair (2..4 hops). theme None = any theme; a theme without pairs falls back to general."""
        rng = rng or random.Random()
        if theme is not None and not is_theme(theme):
            raise ValueError(f"unknown theme: {theme}")
        choices = [None] if theme is None else list(dict.fromkeys((theme, default_theme)))
        today = today_utc()
        for skip_live_dailies in (True, False):
            for pick_theme in choices:
                with session_scope() as session:
                    query = select(verified_pair_model).where(
                        verified_pair_model.hops >= min_pair_hops, verified_pair_model.hops <= max_pair_hops
                    )
                    if pick_theme is not None:
                        query = query.where(verified_pair_model.theme == pick_theme)
                    if skip_live_dailies:  # today's (and tomorrow's pregenerated) daily routes are never arena pairs
                        query = query.where(not_a_live_daily(today))
                    pairs = session.scalars(
                        query.order_by(verified_pair_model.theme, verified_pair_model.start_title, verified_pair_model.target_title)
                    ).all()
                if pairs:
                    if not skip_live_dailies:
                        logger.warning("arena_only_live_daily_pairs_available", extra={"theme": theme})
                    pair = rng.choice(pairs)
                    return arena_pair(pair.start_title, pair.target_title, pair.hops, list(pair.path), pair.theme)
        raise arena_error("no verified pair is available")

    # ------------------------------------------------------------------ backlinks

    def target_backlinks(self, target_title: str, utc_date: date | None = None) -> tuple[str, frozenset[str], tuple[str, ...]]:
        """(canonical target, pages linking to it, its redirect titles) for the target revision pinned on utc_date.

        One cached row per (target, revision); a miss costs one Action API request (+ the target article if it is not
        pinned yet). When Wikipedia is unavailable an older cached revision of the same target is used, else empty."""
        utc_date = utc_date or today_utc()
        target = self.articles.get_article(target_title, utc_date)
        key = (target.title, target.revision_id)
        with self._lock:
            cached = self._memory.get(key)
        if cached is not None:
            return target.title, cached[0], cached[1]
        with session_scope() as session:
            row = session.get(arena_backlinks_model, (self.articles.lang, target.title, target.revision_id))
            if row is None:
                row = session.scalars(
                    select(arena_backlinks_model)
                    .where(arena_backlinks_model.lang == self.articles.lang, arena_backlinks_model.target_title == target.title)
                    .order_by(arena_backlinks_model.target_revision.desc())
                    .limit(1)
                ).first()
                stale = row
                row = None
            else:
                stale = None
        if row is not None:
            result = (frozenset(row.backlinks or []), tuple(row.aliases or []))
        else:
            try:
                linkers, aliases = self.articles.client.backlinks(target.title, max_links=max_backlinks)
            except wikipedia_unavailable_error:
                if stale is not None:
                    return target.title, frozenset(stale.backlinks or []), tuple(stale.aliases or [])
                raise
            linkers = [normalise_title(title) or title for title in linkers][:max_backlinks]
            with session_scope() as session:
                upsert(
                    session,
                    arena_backlinks_model,
                    [{
                        "lang": self.articles.lang, "target_title": target.title, "target_revision": target.revision_id,
                        "backlinks": linkers, "aliases": list(aliases), "fetched_at": utc_now(),
                    }],
                    ["lang", "target_title", "target_revision"],
                )
            logger.info("arena_backlinks_cached", extra={"target": target.title, "count": len(linkers)})
            result = (frozenset(linkers), tuple(aliases))
        with self._lock:
            if len(self._memory) > 512:
                self._memory.clear()
            self._memory[key] = result
        return target.title, result[0], result[1]

    def prune(self, keep: int = 3) -> int:
        """Keep the newest `keep` cached revisions per target."""
        with session_scope() as session:
            rows = session.execute(
                select(arena_backlinks_model.lang, arena_backlinks_model.target_title, arena_backlinks_model.target_revision)
                .order_by(arena_backlinks_model.target_title, arena_backlinks_model.target_revision.desc())
            ).all()
            seen: dict[tuple[str, str], int] = {}
            removed = 0
            for lang, title, revision in rows:
                count = seen.get((lang, title), 0) + 1
                seen[(lang, title)] = count
                if count > keep:
                    session.execute(
                        delete(arena_backlinks_model).where(
                            arena_backlinks_model.lang == lang,
                            arena_backlinks_model.target_title == title,
                            arena_backlinks_model.target_revision == revision,
                        )
                    )
                    removed += 1
            return removed

    # ------------------------------------------------------------------ proximity

    def proximity(self, title: str, target_title: str, utc_date: date | None = None) -> str:
        utc_date = utc_date or today_utc()
        current = self.articles.get_article(title, utc_date)
        target, backlinks, aliases = self.target_backlinks(target_title, utc_date)
        if current.title == target:
            return "arrived"
        if self.articles.links_to(current, target, list(aliases)):
            return "one_click"
        if any(link in backlinks for link in current.links):
            return "two_clicks"
        return "far"

    # ------------------------------------------------------------------ bot

    def bot_context(self, current_title: str, target_title: str, target_description: str | None, visited: list[str],
                    utc_date: date | None = None) -> bot_context:
        utc_date = utc_date or today_utc()
        current = self.articles.get_article(current_title, utc_date)
        try:
            target, backlinks, aliases = self.target_backlinks(target_title, utc_date)
        except (article_not_found_error, wikipedia_unavailable_error):
            target, backlinks, aliases = normalise_title(target_title) or target_title, frozenset(), ()
        direct = self.articles.links_to(current, target, list(aliases))
        seen = {normalise_title(title) or title for title in visited} | {current.title}
        # page links are raw titles: a redirect ("USA") of a visited article ("United States") is a revisit too
        canonical = self.articles.cached_canonical_titles([*current.links, *seen])
        seen |= {canonical.get(title, title) for title in seen}
        links = [link for link in dict.fromkeys(current.links) if link not in seen and canonical.get(link, link) not in seen]
        bridges = {link for link in links if link in backlinks}
        shortlist = ([link for link in links if link in bridges] + [link for link in links if link not in bridges])[:max_shortlist]
        if target_description is None:
            try:
                target_description = self.articles.summary(target).description
            except (article_not_found_error, wikipedia_unavailable_error):
                target_description = None
        return bot_context(current.title, target, target_description, links, shortlist, bridges,
                           direct[0] if direct else None, list(visited))


def fallback_move(context: bot_context, rng: random.Random) -> bot_move_result:
    if context.bridges:
        ordered = [link for link in context.shortlist if link in context.bridges]
        return bot_move_result(rng.choice(ordered[:10]), "This page links straight to the target", "fallback")
    if context.links:
        return bot_move_result(rng.choice(context.links), "No obvious lead here, exploring", "fallback")
    raise arena_error(f"'{context.current_title}' has no unvisited links")


def build_bot_prompt(context: bot_context) -> str:
    payload: dict[str, Any] = {
        "current_article": context.current_title,
        "target": {"title": context.target_title, "description": context.target_description},
        "visited": context.visited[-20:],
        "links": [
            {"title": link, "links_to_target": True} if link in context.bridges else {"title": link}
            for link in context.shortlist
        ],
    }
    return "Pick the next link:\n" + json.dumps(payload, ensure_ascii=False)


def parse_bot_answer(text: str, context: bot_context) -> tuple[str, str] | None:
    """(choice, reason) when the answer names an unvisited link of the shortlist (or of the page)."""
    if not text:
        return None
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    raw_choice = str(data.get("choice") or "").strip()
    reason = " ".join(str(data.get("reason") or "").split())
    by_key = {link.casefold(): link for link in context.links}
    choice = by_key.get(raw_choice.casefold()) or by_key.get((normalise_title(raw_choice) or "").casefold())
    if choice is None:
        return None
    words = reason.split()
    if len(words) > 20:
        reason = " ".join(words[:20])
    return choice, (reason[:200] or "Looked like the closest link")


class bot_mover:
    """Chooses WikiBot's next link: direct > noise > DeepSeek > fallback."""

    def __init__(
        self,
        arena: arena_service,
        api_key: str,
        model: str,
        timeout_s: float = 8.0,
        client: Any | None = None,
        base_url: str = "https://api.deepseek.com",
        max_tokens: int = 2048,
        rng: random.Random | None = None,
    ) -> None:
        self.arena = arena
        self._model = model
        self._timeout_s = timeout_s
        self._max_tokens = max_tokens
        self._rng = rng or random.Random()
        if client is not None:
            self._client = client
        elif api_key:
            self._client = httpx.AsyncClient(
                base_url=base_url, headers={"Authorization": f"Bearer {api_key}"}, timeout=timeout_s + 2
            )
        else:
            self._client = None

    @property
    def llm_enabled(self) -> bool:
        return self._client is not None

    async def move(self, context: bot_context, skill: float) -> bot_move_result:
        if context.direct is not None:
            return bot_move_result(context.direct, "The target is linked right here", "direct")
        if not context.links:
            raise arena_error(f"'{context.current_title}' has no unvisited links")
        skill = min(1.0, max(0.0, skill))
        if self._rng.random() < (1.0 - skill) * detour_weight:
            return bot_move_result(self._rng.choice(context.links), "Took a detour", "fallback")
        if self._client is None:
            return fallback_move(context, self._rng)
        try:
            text = await asyncio.wait_for(self._ask_llm(context), timeout=self._timeout_s)
        except TimeoutError:
            logger.warning("arena_bot_llm_timeout", extra={"timeout_s": self._timeout_s})
            return fallback_move(context, self._rng)
        except httpx.HTTPStatusError as error:
            logger.warning("arena_bot_llm_api_error", extra={"status": error.response.status_code})
            return fallback_move(context, self._rng)
        except httpx.HTTPError as error:
            logger.warning("arena_bot_llm_connection_error", extra={"error": error.__class__.__name__})
            return fallback_move(context, self._rng)
        except Exception:  # the optional LLM must never break a match
            logger.exception("arena_bot_llm_unexpected_error")
            return fallback_move(context, self._rng)
        parsed = parse_bot_answer(text or "", context)
        if parsed is None:
            logger.warning("arena_bot_llm_rejected", extra={"answer": (text or "")[:120]})
            return fallback_move(context, self._rng)
        return bot_move_result(parsed[0], parsed[1], "llm")

    async def _ask_llm(self, context: bot_context) -> str | None:
        # deepseek-flash is a reasoning model: reasoning tokens count against max_tokens, keep effort low and the
        # budget generous or the visible answer comes back empty.
        response = await self._client.post(
            "/chat/completions",
            json={
                "model": self._model,
                "max_tokens": self._max_tokens,
                "reasoning_effort": "low",
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": bot_system_prompt},
                    {"role": "user", "content": build_bot_prompt(context)},
                ],
            },
        )
        response.raise_for_status()
        choice = response.json()["choices"][0]
        return (choice.get("message", {}).get("content") or "").strip() or None
