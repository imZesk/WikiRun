"""knowledge_service: Wikipedia articles (pinned, sanitised, link-rewritten), link validation, Wikidata candidate
pool, render-verified challenge generation and practice hints."""

from __future__ import annotations

import logging
import threading
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from app.arena.arena_service import arena_service, bot_mover
from app.challenge.challenge_generator import challenge_generator
from app.config import get_settings
from app.db import get_engine, init_engine
from app.hints.hint_service import grounding_builder, hint_service
from app.logging_setup import configure_logging
from app.models import create_schema
from app.routers.internal_router import internal_router
from app.wiki.article_service import article_service
from app.wiki.wikipedia_client import wikipedia_client

logger = logging.getLogger("knowledge_service.main")

http_error_names = {
    400: "bad_request",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    422: "unprocessable_entity",
    500: "internal_server_error",
    503: "service_unavailable",
}


def _prepare_database(seed_enabled: bool, attempts: int = 15, delay_s: float = 2.0) -> None:
    for attempt in range(1, attempts + 1):
        try:
            create_schema(get_engine())
            break
        except Exception as error:
            if attempt == attempts:
                raise
            logger.warning("database_not_ready", extra={"attempt": attempt, "error": error.__class__.__name__})
            time.sleep(delay_s)
    if seed_enabled:
        from app.seed.seed_loader import ensure_candidate_pool, ensure_verified_pairs

        from app.importer.candidate_importer import source_query_hash

        snapshot_id = ensure_candidate_pool(current_query_hash=source_query_hash(get_settings().candidate_min_sitelinks))
        pair_count = ensure_verified_pairs()
        logger.info("seed_ready", extra={"candidate_snapshot_id": snapshot_id, "seed_pairs": pair_count})


def create_app(
    database_url: str | None = None,
    seed_enabled: bool | None = None,
    scheduler_enabled: bool | None = None,
    hints: hint_service | None = None,
    wiki: wikipedia_client | None = None,
    bot: bot_mover | None = None,
) -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    client = wiki or wikipedia_client(
        settings.wiki_lang,
        settings.wikipedia_user_agent,
        settings.wikipedia_timeout_s,
        settings.wikipedia_max_retries,
        api_base_url=settings.wikipedia_api_base_url,
    )
    articles = article_service(
        client,
        redirect_ttl=timedelta(hours=settings.redirect_ttl_hours),
        summary_ttl=timedelta(hours=settings.summary_ttl_hours),
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        init_engine(database_url or settings.knowledge_db_url)
        await run_in_threadpool(_prepare_database, settings.seed_enabled if seed_enabled is None else seed_enabled)
        scheduler = None
        if settings.import_schedule_enabled if scheduler_enabled is None else scheduler_enabled:
            from app.scheduler import build_scheduler

            pregenerator = (
                challenge_generator(articles, timeout_s=300.0, request_budget_size=100, max_pair_attempts=10)
                if settings.pregenerate_daily_enabled
                else None
            )
            scheduler = build_scheduler(
                articles,
                settings.import_cron_hour,
                settings.import_cron_minute,
                settings.article_retention_days,
                pregenerator,
                settings.pregenerate_hour,
                settings.pregenerate_minute,
                settings.pregenerate_theme_gap_s,
            )
            scheduler.start()
            threading.Thread(target=client.probe, name="wikipedia_probe", daemon=True).start()
            logger.info(
                "scheduler_started",
                extra={"hour_utc": settings.import_cron_hour, "minute_utc": settings.import_cron_minute},
            )
        logger.info(
            "knowledge_service_started", extra={"llm_hints": app.state.hint_service.llm_enabled, "wiki_lang": client.lang}
        )
        try:
            yield
        finally:
            if scheduler is not None:
                scheduler.shutdown(wait=False)
            get_engine().dispose()

    app = FastAPI(
        title="WikiRun knowledge_service",
        version="2.0.0",
        description="Private service: pinned + sanitised Wikipedia articles with race links, link validation, "
        "redirects, summaries, Wikidata candidate pool, render-verified challenge generation (bidirectional BFS) "
        "and practice hints (DeepSeek LLM with heuristic fallback).",
        lifespan=lifespan,
    )
    app.state.articles = articles
    app.state.generator = challenge_generator(
        articles,
        settings.generate_timeout_s,
        settings.generate_request_budget,
        settings.generate_max_pair_attempts,
        live_for_practice=settings.practice_live_generation,
    )
    app.state.grounding = grounding_builder(articles)
    app.state.hint_service = hints or hint_service(
        settings.deepseek_api_key, settings.llm_model, settings.llm_timeout_s, base_url=settings.llm_base_url
    )
    app.state.arena = arena_service(articles)
    app.state.bot_mover = bot or bot_mover(
        app.state.arena,
        settings.deepseek_api_key,
        settings.llm_model,
        settings.arena_bot_llm_timeout_s,
        base_url=settings.llm_base_url,
        max_tokens=settings.arena_bot_max_tokens,
    )
    app.include_router(internal_router)

    @app.middleware("http")
    async def request_logging(request: Request, call_next):  # noqa: ANN001, ANN202
        request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("request_failed", extra={"request_id": request_id, "path": request.url.path})
            raise
        duration_ms = round((time.perf_counter() - started) * 1000, 1)
        response.headers["x-request-id"] = request_id
        if request.url.path != "/internal/health":
            logger.info(
                "http_request",
                extra={
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "duration_ms": duration_ms,
                },
            )
        return response

    @app.exception_handler(HTTPException)
    async def http_error_handler(_request: Request, error: HTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=error.status_code,
            content={
                "status_code": error.status_code,
                "error": http_error_names.get(error.status_code, "error"),
                "message": str(error.detail),
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_request: Request, error: RequestValidationError) -> JSONResponse:
        details = "; ".join(
            f"{'.'.join(str(part) for part in item['loc'] if part != 'body')}: {item['msg']}" for item in error.errors()
        )
        return JSONResponse(
            status_code=422,
            content={"status_code": 422, "error": "validation_error", "message": details or "invalid request"},
        )

    @app.exception_handler(Exception)
    async def unexpected_error_handler(_request: Request, _error: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content={"status_code": 500, "error": "internal_server_error", "message": "unexpected error"},
        )

    return app


app = create_app()
