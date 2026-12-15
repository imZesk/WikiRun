"""In-service jobs (APScheduler): daily Wikidata candidate-pool import, daily cache pruning, pre-generation of
tomorrow's themed daily challenges (all five themes, one after the other with a pause in between so the Wikimedia
rate limit is never hit by several BFS runs at once; a start-up after the pregeneration time catches up on the themes
still missing), Wikipedia probe."""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import date, datetime, timedelta, timezone

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.date import DateTrigger
from apscheduler.triggers.interval import IntervalTrigger

from app.importer.run_import import import_running_error, run_import
from app.challenge.challenge_generator import challenge_generator
from app.challenge.themes import theme_ids
from app.wiki.article_service import article_service, today_utc

logger = logging.getLogger("knowledge_service.scheduler")

probe_interval_s = 300
# start-up catch-up waits a little so the service is fully up (and the first probe ran) before the BFS traffic
startup_pregeneration_delay_s = 60.0


def pregeneration_due(now: datetime, hour: int, minute: int) -> bool:
    """True once today's pregeneration time (UTC) has passed."""
    now = now.astimezone(timezone.utc) if now.tzinfo else now.replace(tzinfo=timezone.utc)
    return (now.hour, now.minute) >= (hour, minute)


def missing_daily_themes(
    pregenerator: challenge_generator, day: date, themes: tuple[str, ...] = theme_ids
) -> tuple[str, ...]:
    """Themes whose daily for `day` has no live-generated cache row yet (a fallback pick is never cached)."""
    from app.db import session_scope
    from app.models import generated_challenge_model

    missing: list[str] = []
    with session_scope() as session:
        for theme in themes:
            row = session.get(generated_challenge_model, pregenerator.cache_key(day.isoformat(), 2, 4, theme))
            if row is None or row.source != "wikidata":
                missing.append(theme)
    return tuple(missing)


async def pregenerate_themes(
    pregenerator: challenge_generator | None, gap_s: float, themes: tuple[str, ...] = theme_ids
) -> list[str]:
    """Seed = tomorrow's date and the theme, exactly what game_service sends; pins are taken for tomorrow's date.
    Themes run sequentially (general first) with `gap_s` seconds between them; a failure only skips that theme
    (game_service then falls back to the theme's verified pairs). Returns the themes that were generated."""
    assert pregenerator is not None
    tomorrow = today_utc() + timedelta(days=1)
    done: list[str] = []
    for index, theme in enumerate(themes):
        if index and gap_s > 0:
            await asyncio.sleep(gap_s)
        try:
            result = await asyncio.to_thread(pregenerator.generate, tomorrow.isoformat(), 2, 4, tomorrow, theme)
            done.append(theme)
            logger.info(
                "daily_pregenerated",
                extra={"utc_date": tomorrow.isoformat(), "theme": theme, "start": result.start_title,
                       "target": result.target_title, "hops": result.shortest_hops, "source": result.source},
            )
        except Exception:
            logger.exception("daily_pregeneration_failed", extra={"theme": theme})
    return done


def build_scheduler(
    articles: article_service,
    hour: int,
    minute: int,
    retention_days: int,
    pregenerator: challenge_generator | None = None,
    pregenerate_hour: int = 22,
    pregenerate_minute: int = 30,
    pregenerate_theme_gap_s: float = 180.0,
    now: datetime | None = None,
) -> AsyncIOScheduler:
    scheduler = AsyncIOScheduler(timezone="UTC")
    pregeneration_lock = asyncio.Lock()  # the cron run and the start-up catch-up never overlap

    async def pregenerate_daily() -> None:
        async with pregeneration_lock:
            await pregenerate_themes(pregenerator, pregenerate_theme_gap_s)

    async def pregenerate_missing() -> None:
        """Start-up catch-up: the service (re)started after today's pregeneration time, so the cron run was missed
        (misfire_grace_time cannot help a process that was not running). Only themes still missing are generated."""
        async with pregeneration_lock:
            tomorrow = today_utc() + timedelta(days=1)
            try:
                missing = await asyncio.to_thread(missing_daily_themes, pregenerator, tomorrow)
            except Exception:
                logger.exception("daily_pregeneration_check_failed")
                return
            if not missing:
                return
            logger.info("daily_pregeneration_catch_up", extra={"utc_date": tomorrow.isoformat(), "themes": list(missing)})
            await pregenerate_themes(pregenerator, pregenerate_theme_gap_s, missing)

    async def daily_import() -> None:
        try:
            snapshot_id = await asyncio.to_thread(run_import)
            logger.info("scheduled_import_done", extra={"snapshot_id": snapshot_id})
        except import_running_error:
            logger.info("scheduled_import_skipped")
        except Exception:
            # The previous active pool keeps serving; the failed snapshot is marked "failed".
            logger.exception("scheduled_import_failed")

    async def daily_prune() -> None:
        try:
            removed = await asyncio.to_thread(articles.prune, retention_days)
            logger.info("article_cache_pruned", extra={"removed_revisions": removed})
            from app.arena.arena_service import arena_service

            arena_removed = await asyncio.to_thread(arena_service(articles).prune)
            logger.info("arena_backlinks_pruned", extra={"removed_rows": arena_removed})
        except Exception:
            logger.exception("article_cache_prune_failed")

    async def wikipedia_probe() -> None:
        client = articles.client
        last = max(client.last_success_at or 0, client.last_failure_at or 0)
        if time.monotonic() - last >= probe_interval_s:
            await asyncio.to_thread(client.probe)

    scheduler.add_job(
        daily_import,
        CronTrigger(hour=hour, minute=minute, timezone="UTC"),
        id="daily_candidate_import",
        max_instances=1,
        coalesce=True,
        misfire_grace_time=3600,
    )
    scheduler.add_job(
        daily_prune,
        CronTrigger(hour=(hour + 1) % 24, minute=minute, timezone="UTC"),
        id="daily_article_prune",
        max_instances=1,
        coalesce=True,
    )
    if pregenerator is not None:
        scheduler.add_job(
            pregenerate_daily,
            CronTrigger(hour=pregenerate_hour, minute=pregenerate_minute, timezone="UTC"),
            id="daily_challenge_pregeneration",
            max_instances=1,
            coalesce=True,
            misfire_grace_time=3600,
        )
        started_at = now or datetime.now(timezone.utc)
        if pregeneration_due(started_at, pregenerate_hour, pregenerate_minute):
            scheduler.add_job(
                pregenerate_missing,
                DateTrigger(run_date=started_at + timedelta(seconds=startup_pregeneration_delay_s), timezone="UTC"),
                id="daily_challenge_pregeneration_startup",
                max_instances=1,
                misfire_grace_time=3600,
            )
    scheduler.add_job(
        wikipedia_probe, IntervalTrigger(seconds=probe_interval_s), id="wikipedia_probe", max_instances=1, coalesce=True
    )
    return scheduler
