"""Private REST API consumed by game_service (never exposed publicly)."""

from __future__ import annotations

import logging
import threading
from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query, Request
from starlette.concurrency import run_in_threadpool

from app.challenge.challenge_generator import challenge_generator, no_challenge_error
from app.hints.hint_service import grounding_builder, hint_service
from sqlalchemy import func, select

from app.challenge.themes import in_theme, themes
from app.db import session_scope
from app.importer.candidate_store import active_candidates, candidate_count
from app.models import verified_pair_model
from app.arena.arena_service import arena_error, arena_service, bot_mover
from app.schemas import (
    arena_bot_move_request,
    arena_bot_move_response,
    arena_pair_request,
    arena_pair_response,
    arena_proximity_request,
    arena_proximity_response,
    article_response,
    error_response,
    generate_challenge_request,
    generate_challenge_response,
    health_response,
    hint_request,
    hint_response,
    import_response,
    summary_response,
    theme_item,
    themes_response,
    validate_link_request,
    validate_link_response,
)
from app.wiki.article_service import article_not_found_error, article_service, license_name, license_url
from app.wiki.wikipedia_client import wikipedia_unavailable_error

logger = logging.getLogger("knowledge_service.internal_router")

error_responses = {404: {"model": error_response}, 503: {"model": error_response}}
internal_router = APIRouter(prefix="/internal", tags=["internal"], responses=error_responses)

title_path = Annotated[str, Path(min_length=1, max_length=300, description="Article title (spaces or underscores)")]


def _articles(request: Request) -> article_service:
    return request.app.state.articles


def _call(function, *args):  # noqa: ANN001, ANN002, ANN202
    """Map domain errors to HTTP errors."""
    try:
        return function(*args)
    except article_not_found_error as error:
        raise HTTPException(404, str(error)) from error
    except wikipedia_unavailable_error as error:
        logger.warning("wikipedia_unavailable", extra={"error": str(error)[:200]})
        raise HTTPException(503, "Wikipedia is unreachable and this article is not cached yet") from error


@internal_router.get("/health", response_model=health_response, summary="Service health")
def health(request: Request) -> health_response:
    articles = _articles(request)
    try:
        candidates = candidate_count()
        cached = articles.cached_article_count()
    except Exception as error:  # database unreachable
        raise HTTPException(503, f"database unavailable: {error.__class__.__name__}") from error
    reachable = bool(articles.client.reachable)
    return health_response(
        status="ok" if candidates > 0 else "degraded",
        candidate_count=candidates,
        cached_articles=cached,
        wikipedia_reachable=reachable,
    )


# The summary route is declared first: {title:path} is greedy and titles may contain "/" (e.g. "AC/DC").
@internal_router.get("/articles/{title:path}/summary", response_model=summary_response, summary="Short article summary")
def get_summary(request: Request, title: title_path) -> summary_response:
    summary = _call(_articles(request).summary, title)
    return summary_response(
        title=summary.title,
        display_title=summary.display_title,
        description=summary.description,
        extract=summary.extract,
        thumbnail_url=summary.thumbnail_url,
    )


@internal_router.get(
    "/articles/{title:path}",
    response_model=article_response,
    summary="Full sanitised article html of the revision pinned for the UTC date (race links rewritten)",
)
def get_article(
    request: Request, title: title_path, utc_date: date | None = Query(default=None, description="YYYY-MM-DD, default today")
) -> article_response:
    article = _call(_articles(request).get_article, title, utc_date)
    return article_response(
        title=article.title,
        display_title=article.display_title,
        revision_id=article.revision_id,
        html=article.html,
        link_count=len(article.links),
        source_url=article.source_url,
        license=license_name,
        license_url=license_url,
        history_url=article.history_url,
    )


@internal_router.post(
    "/validate_link", response_model=validate_link_response, summary="Is to_title a race link of the pinned from_title?"
)
def validate_link(request: Request, body: validate_link_request) -> validate_link_response:
    result = _call(_articles(request).validate_link, body.from_title, body.to_title, body.utc_date)
    return validate_link_response(
        valid=result.valid, reason=result.reason, canonical_title=result.canonical_title, display_title=result.display_title
    )


@internal_router.post(
    "/generate_challenge",
    response_model=generate_challenge_response,
    summary="Deterministic, render-verified start/target pair for a seed",
)
def generate_challenge(request: Request, body: generate_challenge_request) -> generate_challenge_response:
    generator: challenge_generator = request.app.state.generator
    try:
        result = _call(generator.generate, body.seed, body.min_hops, body.max_hops, None, body.theme, body.allow_live)
    except no_challenge_error as error:
        raise HTTPException(503, str(error)) from error
    return generate_challenge_response(
        start_title=result.start_title,
        target_title=result.target_title,
        shortest_hops=result.shortest_hops,
        shortest_path=result.shortest_path,
        source=result.source,
        theme=result.theme,
    )


@internal_router.get("/themes", response_model=themes_response, summary="Theme catalog with pool and verified-pair sizes")
def list_themes() -> themes_response:
    _snapshot_id, rows = active_candidates()
    with session_scope() as session:
        pair_counts = dict(
            session.execute(select(verified_pair_model.theme, func.count()).group_by(verified_pair_model.theme)).all()
        )
    items = [
        theme_item(
            theme=item.theme,
            label=item.label,
            description=item.description,
            categories=sorted(item.categories),
            candidate_count=sum(1 for row in rows if in_theme(item.theme, row["category"])),
            verified_pair_count=int(pair_counts.get(item.theme, 0)),
        )
        for item in themes
    ]
    return themes_response(items=items)


@internal_router.post("/hint", response_model=hint_response, summary="Spoiler-light hint (LLM with heuristic fallback)")
async def create_hint(request: Request, body: hint_request) -> hint_response:
    builder: grounding_builder = request.app.state.grounding
    grounding = await run_in_threadpool(_call, builder.build, body.current_title, body.target_title, body.route_titles, body.utc_date)
    service: hint_service = request.app.state.hint_service
    result = await service.hint(grounding)
    return hint_response(hint_text=result.hint_text, source=result.source)


@internal_router.post(
    "/candidates/import", response_model=import_response, status_code=202, summary="Start a manual Wikidata pool import"
)
def start_import() -> import_response:
    from app.importer.run_import import import_lock, run_import

    if import_lock.locked():
        return import_response(status="already_running")

    def worker() -> None:
        try:
            run_import()
        except Exception:
            logger.exception("manual_import_failed")

    threading.Thread(target=worker, name="manual_import", daemon=True).start()
    return import_response(status="started")


# ---------------------------------------------------------------- arena (1v1 ranked)


def _arena(request: Request) -> arena_service:
    return request.app.state.arena


@internal_router.post("/arena/pair", response_model=arena_pair_response, summary="Random verified pair for an arena match")
def arena_pair(request: Request, body: arena_pair_request) -> arena_pair_response:
    arena = _arena(request)
    try:
        pair = arena.pick_pair(body.theme)
    except arena_error as error:
        raise HTTPException(503, str(error)) from error
    if body.warm:
        def warm() -> None:
            try:
                arena.target_backlinks(pair.target_title, body.utc_date)
            except Exception as error:  # best effort: proximity retries on demand
                logger.warning("arena_warm_failed", extra={"target": pair.target_title, "error": str(error)[:200]})

        threading.Thread(target=warm, name="arena_warm", daemon=True).start()
    return arena_pair_response(
        start_title=pair.start_title, target_title=pair.target_title, shortest_hops=pair.shortest_hops,
        shortest_path=pair.shortest_path, theme=pair.theme,
    )


@internal_router.post(
    "/arena/proximity", response_model=arena_proximity_response, summary="far / two_clicks / one_click / arrived"
)
def arena_proximity(request: Request, body: arena_proximity_request) -> arena_proximity_response:
    proximity = _call(_arena(request).proximity, body.title, body.target, body.utc_date)
    return arena_proximity_response(proximity=proximity)


@internal_router.post("/arena/bot_move", response_model=arena_bot_move_response, summary="WikiBot's next link (LLM + fallback)")
async def arena_bot_move(request: Request, body: arena_bot_move_request) -> arena_bot_move_response:
    context = await run_in_threadpool(
        _call, _arena(request).bot_context, body.current_title, body.target_title, body.target_description, body.visited,
        body.utc_date,
    )
    mover: bot_mover = request.app.state.bot_mover
    try:
        result = await mover.move(context, body.skill)
    except arena_error as error:
        raise HTTPException(409, str(error)) from error
    return arena_bot_move_response(choice=result.choice, reason=result.reason, source=result.source)
