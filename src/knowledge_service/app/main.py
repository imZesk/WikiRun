"""knowledge_service: Wikipedia articles (pinned, sanitised, link-rewritten) for the race."""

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

from app.config import get_settings
from app.db import get_engine, init_engine
from app.logging_setup import configure_logging
from app.models import create_schema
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


def _prepare_database(attempts: int = 15, delay_s: float = 2.0) -> None:
    for attempt in range(1, attempts + 1):
        try:
            create_schema(get_engine())
            break
        except Exception as error:
            if attempt == attempts:
                raise
            logger.warning("database_not_ready", extra={"attempt": attempt, "error": error.__class__.__name__})
            time.sleep(delay_s)


def create_app(
    database_url: str | None = None,
    wiki: wikipedia_client | None = None,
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
        await run_in_threadpool(_prepare_database)
        logger.info(
            "knowledge_service_started", extra={"wiki_lang": client.lang}
        )
        try:
            yield
        finally:
            get_engine().dispose()

    app = FastAPI(
        title="WikiRun knowledge_service",
        version="0.1.0",
        description="Private service: pinned + sanitised Wikipedia articles with race links.",
        lifespan=lifespan,
    )
    app.state.articles = articles

    @app.get("/internal/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "knowledge_service"}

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
