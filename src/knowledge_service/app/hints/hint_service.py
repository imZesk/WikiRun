"""Practice-mode hints (v2: Wikipedia race).

Grounding: the current article's race-valid links (and the section each one sits in), the target's summary,
which current links are backlinks of the target (one click from the target) and the next step of a known short path.
If DEEPSEEK_API_KEY is configured, DeepSeek (OpenAI-compatible chat completions API) turns that grounding into a short,
spoiler-light hint. On a missing key, an API error, an empty answer or a timeout we fall back to a deterministic
heuristic hint. Hints point to a theme or a section and never reveal the route.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import httpx
import lxml.html
from sqlalchemy import select

from app.db import session_scope
from app.models import verified_pair_model
from app.wiki.article_service import article_not_found_error, article_service
from app.wiki.titles import normalise_title
from app.wiki.wikipedia_client import wikipedia_unavailable_error

logger = logging.getLogger("knowledge_service.hint_service")

default_llm_base_url = "https://api.deepseek.com"
max_links_in_prompt = 60
max_bridges_in_prompt = 12
backlink_cache_ttl_s = 3600.0

hint_system_prompt = """You write hints for WikiRun, a race across English Wikipedia: the player starts on one \
article and must reach a target article only by clicking links inside the article text (no search, no back button).

You receive the article the player is on, the target (with its description and summary), the sections of the current \
article, whether the target is linked on this page, and "stepping stones": links on this page whose articles link \
straight to the target, with the section where each one appears.

Write ONE or TWO short sentences (max 40 words) that nudge the player in the right direction.

Rules:
- Spoiler-light: point to a theme or to a section of the current article. Never name the stepping-stone article \
and never reveal the whole route.
- Stay factual and only rely on the information given.
- Plain text only: no lists, no markdown, no emoji, no preamble."""


@dataclass(frozen=True, slots=True)
class hint_result:
    hint_text: str
    source: str  # "llm" | "heuristic"


@dataclass(slots=True)
class hint_grounding:
    current_title: str
    target_title: str
    target_description: str | None = None
    target_extract: str | None = None
    direct_section: str | None = None  # set when the target is linked on the current page
    bridges: list[tuple[str, str]] = field(default_factory=list)  # (title, section phrase)
    known_next: tuple[str, str] | None = None  # next step of a known short path (title, section phrase)
    known_remaining: int | None = None  # hops left after known_next
    sections: list[str] = field(default_factory=list)
    links: list[str] = field(default_factory=list)
    route_titles: list[str] = field(default_factory=list)


# ---------------------------------------------------------------- html helpers


def link_locations(article_html: str) -> tuple[dict[str, str], list[str]]:
    """({race target: section phrase of its first occurrence}, [section headings in order])."""
    locations: dict[str, str] = {}
    sections: list[str] = []
    if not article_html:
        return locations, sections
    root = lxml.html.fragment_fromstring(article_html, create_parent="div")
    current_section = "the introduction"
    for element in root.iter():
        tag = element.tag if isinstance(element.tag, str) else ""
        if tag in ("h2", "h3"):
            heading = " ".join(element.text_content().split())
            if heading:
                if tag == "h2":
                    sections.append(heading)
                current_section = f"the “{heading}” section"
            continue
        if tag != "a" or element.get("class") != "wr_link":
            continue
        target = element.get("data-wr_target")
        if not target or target in locations:
            continue
        phrase = current_section
        for ancestor in element.iterancestors():
            classes = (ancestor.get("class") or "").split()
            if "infobox" in classes:
                phrase = "the infobox"
                break
            if "navbox" in classes or "navbox-inner" in classes:
                phrase = "the navigation boxes at the bottom of the page"
                break
            if "hatnote" in classes:
                phrase = "the notes at the very top"
                break
        locations[target] = phrase
    return locations, sections


# ---------------------------------------------------------------- grounding


class grounding_builder:
    def __init__(self, articles: article_service) -> None:
        self.articles = articles
        self._backlink_cache: dict[str, tuple[float, set[str], list[str]]] = {}
        self._lock = threading.Lock()

    def _target_backlinks(self, target_title: str) -> tuple[set[str], list[str]]:
        """(pages linking to the target, redirect titles of the target), cached for an hour per target."""
        now = time.monotonic()
        with self._lock:
            cached = self._backlink_cache.get(target_title)
            if cached is not None and now - cached[0] < backlink_cache_ttl_s:
                return cached[1], cached[2]
        try:
            linkers, aliases = self.articles.client.backlinks(target_title, max_links=1000)
        except wikipedia_unavailable_error:
            return set(), []
        result = set(linkers)
        with self._lock:
            if len(self._backlink_cache) > 256:
                self._backlink_cache.clear()
            self._backlink_cache[target_title] = (now, result, aliases)
        return result, aliases

    def _known_next(self, current_title: str, target_title: str) -> tuple[str, int] | None:
        with session_scope() as session:
            paths = session.scalars(
                select(verified_pair_model.path).where(verified_pair_model.target_title == target_title)
            ).all()
        best: tuple[str, int] | None = None
        for path in paths:
            if current_title in path[:-1]:
                index = path.index(current_title)
                remaining = len(path) - index - 2
                if best is None or remaining < best[1]:
                    best = (path[index + 1], remaining)
        return best

    def build(self, current_title: str, target_title: str, route_titles: list[str], utc_date: date | None) -> hint_grounding:
        current = self.articles.get_article(current_title, utc_date)
        try:
            target = self.articles.resolve(target_title).title
        except (article_not_found_error, wikipedia_unavailable_error):
            target = normalise_title(target_title) or target_title
        grounding = hint_grounding(current_title=current.title, target_title=target, route_titles=list(route_titles))
        try:
            summary = self.articles.summary(target)
            grounding.target_description = summary.description
            grounding.target_extract = summary.extract
        except (article_not_found_error, wikipedia_unavailable_error):
            pass
        locations, grounding.sections = link_locations(current.html)
        grounding.links = list(current.links)
        backlinks, aliases = self._target_backlinks(target)
        direct = self.articles.links_to(current, target, aliases)
        if direct:
            grounding.direct_section = locations.get(direct[0], "this article")
            return grounding
        visited = {normalise_title(title) for title in route_titles} | {current.title}
        grounding.bridges = [
            (link, locations.get(link, "this article")) for link in current.links if link in backlinks and link not in visited
        ]
        known = self._known_next(current.title, target)
        if known is not None and known[0] in current.links:
            grounding.known_next = (known[0], locations.get(known[0], "this article"))
            grounding.known_remaining = known[1]
        return grounding


# ---------------------------------------------------------------- heuristic + prompt


def heuristic_hint(grounding: hint_grounding) -> hint_result:
    target = grounding.target_title
    if grounding.direct_section is not None:
        return hint_result(f"{target} is linked right on this page - look carefully in {grounding.direct_section}.", "heuristic")
    if grounding.bridges:
        _title, section = grounding.bridges[0]
        return hint_result(
            f"Look in {section}: one of the links there leads to an article that links straight to {target}.",
            "heuristic",
        )
    if grounding.known_next is not None:
        _title, section = grounding.known_next
        remaining = grounding.known_remaining or 0
        plural = "click" if remaining == 1 else "clicks"
        return hint_result(
            f"A known short route continues from {section}; the right link there leaves you {remaining} {plural} "
            f"away from {target}.",
            "heuristic",
        )
    if grounding.target_description:
        return hint_result(
            f"Remember what {target} is ({grounding.target_description.rstrip('.')}). Look for a broader topic on this "
            "page connected to that - a place, a field or a period - and narrow down from there.",
            "heuristic",
        )
    return hint_result(
        f"Head for a broad topic first (a country, a science or a century often links almost everywhere), "
        f"then narrow down towards {target}.",
        "heuristic",
    )


def build_prompt(grounding: hint_grounding) -> str:
    payload: dict[str, Any] = {
        "current_article": grounding.current_title,
        "target_article": {
            "title": grounding.target_title,
            "description": grounding.target_description,
            "summary": (grounding.target_extract or "")[:600] or None,
        },
        "current_article_sections": grounding.sections[:30],
        "target_linked_on_this_page": grounding.direct_section is not None,
        "target_link_location": grounding.direct_section,
        "stepping_stones": [
            {"article": title, "location": section} for title, section in grounding.bridges[:max_bridges_in_prompt]
        ],
        "known_short_route_next_step": (
            {"article": grounding.known_next[0], "location": grounding.known_next[1], "clicks_left_after_it": grounding.known_remaining}
            if grounding.known_next
            else None
        ),
        "some_links_on_this_page": grounding.links[:max_links_in_prompt],
        "articles_already_visited": grounding.route_titles[-15:],
    }
    return "Write the hint for this race state:\n" + json.dumps(payload, ensure_ascii=False, indent=2)


def leaks_spoiler(text: str, grounding: hint_grounding) -> bool:
    """Reject LLM answers that name a stepping stone outright (the target itself may be named)."""
    lowered = text.lower()
    names = [title for title, _ in grounding.bridges[:max_bridges_in_prompt]]
    if grounding.known_next:
        names.append(grounding.known_next[0])
    return any(len(name) > 3 and name.lower() in lowered and name.lower() not in grounding.target_title.lower() for name in names)


max_hint_chars = 400


def truncate_at_word(text: str, limit: int) -> str:
    """At most `limit` characters, cut at the last word boundary (with an ellipsis) instead of mid-word."""
    text = text.strip()
    if len(text) <= limit:
        return text
    cut = text[: limit - 1]
    boundary = cut.rfind(" ")
    if boundary >= limit // 2:
        cut = cut[:boundary]
    return cut.rstrip(" ,;:-") + "…"


class hint_service:
    def __init__(
        self,
        api_key: str,
        model: str,
        timeout_s: float = 8.0,
        client: Any | None = None,
        base_url: str = default_llm_base_url,
    ) -> None:
        self._model = model
        self._timeout_s = timeout_s
        if client is not None:
            self._client = client
        elif api_key:
            self._client = httpx.AsyncClient(
                base_url=base_url,
                headers={"Authorization": f"Bearer {api_key}"},
                timeout=timeout_s,
            )
        else:
            self._client = None

    @property
    def llm_enabled(self) -> bool:
        return self._client is not None

    async def hint(self, grounding: hint_grounding) -> hint_result:
        fallback = heuristic_hint(grounding)
        if self._client is None:
            return fallback
        try:
            text = await asyncio.wait_for(self._ask_llm(grounding), timeout=self._timeout_s)
        except TimeoutError:
            logger.warning("llm_hint_timeout", extra={"timeout_s": self._timeout_s})
            return fallback
        except httpx.HTTPStatusError as error:
            logger.warning("llm_hint_api_error", extra={"status": error.response.status_code})
            return fallback
        except httpx.HTTPError as error:
            logger.warning("llm_hint_connection_error", extra={"error": error.__class__.__name__})
            return fallback
        except Exception:  # never let the optional LLM break the game
            logger.exception("llm_hint_unexpected_error")
            return fallback
        if not text:
            logger.warning("llm_hint_rejected", extra={"reason": "empty_answer"})
            return fallback
        if leaks_spoiler(text, grounding):
            logger.info("llm_hint_rejected", extra={"reason": "names_the_next_step"})
            return fallback
        return hint_result(text, "llm")

    async def _ask_llm(self, grounding: hint_grounding) -> str | None:
        # deepseek-flash is a reasoning model: reasoning tokens count against max_tokens,
        # so keep effort low and leave plenty of room or the visible answer comes back empty.
        response = await self._client.post(
            "/chat/completions",
            json={
                "model": self._model,
                "max_tokens": 1024,
                "reasoning_effort": "low",
                "messages": [
                    {"role": "system", "content": hint_system_prompt},
                    {"role": "user", "content": build_prompt(grounding)},
                ],
            },
        )
        response.raise_for_status()
        choice = response.json()["choices"][0]
        if choice.get("finish_reason") == "content_filter":
            logger.warning("llm_hint_content_filter")
            return None
        text = (choice.get("message", {}).get("content") or "").strip()
        return truncate_at_word(text, max_hint_chars) or None
