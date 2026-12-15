"""social_service: profiles, follows, stats, streaks, XP, achievements, missions, medals, feed, leaderboards, geo and media."""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import update
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException

from app.config import get_settings
from app.db import get_engine, init_engine, session_scope
from app.deps import check_internal_token, internal_token_header
from app.logging_setup import configure_logging
from app.models import create_schema, profile
from app.routers.me_router import me_router
from app.routers.profiles_router import profiles_router
from app.routers.social_router import social_router
from app.routers.system_router import system_router

logger = logging.getLogger("social_service.main")

http_error_names = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    411: "length_required",
    413: "payload_too_large",
    415: "unsupported_media_type",
    422: "validation_error",
    500: "internal_server_error",
    503: "service_unavailable",
}

upload_paths = ("/internal/me/avatar", "/internal/me/banner")
open_paths_prefixes = ("/internal/health", "/internal/media/")


def _error(status_code: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status_code,
                        content={"status_code": status_code, "error": http_error_names.get(status_code, "error"), "message": message})


def _prepare(attempts: int = 15, delay_s: float = 2.0) -> None:
    settings = get_settings()
    for attempt in range(1, attempts + 1):
        try:
            create_schema(get_engine())
            break
        except Exception as error:
            if attempt == attempts:
                raise
            logger.warning("database_not_ready", extra={"attempt": attempt, "error": error.__class__.__name__})
            time.sleep(delay_s)
    from app.clock import utc_now
    from app.domain.progression import recount_practice_played, settle_all_expired_missions

    with session_scope() as session:
        corrected = recount_practice_played(session)
        now = utc_now()
        credited = settle_all_expired_missions(session, now.date(), now)
    if corrected or credited:
        logger.info("data_migrations_applied", extra={"practice_played_corrected": corrected, "mission_xp_credited": credited})
    verified = sorted(settings.verified_set())
    if verified:
        with session_scope() as session:
            session.execute(update(profile).where(profile.nickname_key.in_(verified)).values(is_verified=True))
    try:
        Path(settings.media_dir).mkdir(parents=True, exist_ok=True)
    except OSError:
        logger.warning("media_dir_unavailable", extra={"media_dir": settings.media_dir})


def create_app(database_url: str | None = None) -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        init_engine(database_url or settings.social_db_url)
        await run_in_threadpool(_prepare)
        logger.info("social_service_started", extra={"media_dir": settings.media_dir})
        try:
            yield
        finally:
            get_engine().dispose()

    app = FastAPI(
        title="WikiRun social_service",
        version="3.0.0",
        description="Private service behind the gateway. Caller identity comes from the X-User-Id header set by the gateway "
        "after JWT verification; every public /api/<path> maps to /internal/<path>. Domain events from game_service arrive "
        "on POST /internal/events (outbox, idempotent by event_id).",
        lifespan=lifespan,
    )
    app.include_router(system_router)
    app.include_router(profiles_router)
    app.include_router(me_router)
    app.include_router(social_router)

    @app.middleware("http")
    async def guard_and_log(request: Request, call_next):  # noqa: ANN001, ANN202
        request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
        path = request.url.path
        if path.startswith("/internal") and not path.startswith(open_paths_prefixes):
            if not check_internal_token(request.headers.get(internal_token_header)):
                return _error(401, "internal token required")
        if request.method == "POST" and path in upload_paths:
            declared = request.headers.get("content-length")
            limit = get_settings().max_upload_bytes + 64 * 1024
            if declared is not None and declared.isdigit() and int(declared) > limit:
                return _error(413, f"file is larger than {get_settings().max_upload_bytes // (1024 * 1024)} MB")
        started = time.perf_counter()
        response = await call_next(request)
        response.headers["x-request-id"] = request_id
        if path != "/internal/health":
            logger.info("http_request", extra={"request_id": request_id, "method": request.method, "path": path,
                                               "status_code": response.status_code,
                                               "duration_ms": round((time.perf_counter() - started) * 1000, 1)})
        return response

    # starlette's base class: also covers unmatched routes / methods (404/405) in the uniform error shape
    @app.exception_handler(HTTPException)
    async def http_error_handler(_request: Request, error: HTTPException) -> JSONResponse:
        return _error(error.status_code, str(error.detail))

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_request: Request, error: RequestValidationError) -> JSONResponse:
        details = "; ".join(
            f"{'.'.join(str(part) for part in item['loc'] if part != 'body')}: {item['msg']}" for item in error.errors()
        )
        return _error(422, details or "invalid request")

    @app.exception_handler(Exception)
    async def unexpected_error_handler(request: Request, _error: Exception) -> JSONResponse:
        logger.exception("unexpected_error", extra={"path": request.url.path})
        return _error(500, "unexpected error")

    app.add_middleware(body_limit_middleware, paths=upload_paths)
    return app


class body_too_large(Exception):
    pass


class body_limit_middleware:
    """Pure ASGI guard: stops reading an upload body (chunked or not) once it exceeds the limit, before multipart parsing finishes."""

    def __init__(self, app, paths: tuple[str, ...]) -> None:  # noqa: ANN001
        self.app = app
        self.paths = paths

    async def __call__(self, scope, receive, send) -> None:  # noqa: ANN001
        if scope["type"] != "http" or scope.get("path") not in self.paths:
            await self.app(scope, receive, send)
            return
        limit = get_settings().max_upload_bytes + 64 * 1024
        state = {"received": 0, "too_large": False, "replaced": False}
        rejection = _error(413, f"file is larger than {get_settings().max_upload_bytes // (1024 * 1024)} MB")

        async def limited_receive():  # noqa: ANN202
            message = await receive()
            if message["type"] == "http.request":
                state["received"] += len(message.get("body", b""))
                if state["received"] > limit:
                    state["too_large"] = True
                    raise body_too_large()
            return message

        async def guarded_send(message) -> None:  # noqa: ANN001
            # whatever error the app produced for the aborted body is swapped for a 413
            if state["too_large"]:
                if not state["replaced"] and message["type"] == "http.response.start":
                    state["replaced"] = True
                    await rejection(scope, receive, send)
                return
            await send(message)

        try:
            await self.app(scope, limited_receive, guarded_send)
        except body_too_large:
            if not state["replaced"]:
                state["replaced"] = True
                await rejection(scope, receive, send)

app = create_app()
