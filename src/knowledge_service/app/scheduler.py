"""In-service jobs (APScheduler): daily Wikidata candidate-pool import, daily cache pruning, pre-generation of
tomorrow's daily challenge, Wikipedia probe."""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import timedelta

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from app.importer.run_import import import_running_error, run_import
from app.challenge.challenge_generator import challenge_generator
from app.wiki.article_service import article_service, today_utc

logger = logging.getLogger("knowledge_service.scheduler")

probe_interval_s = 300


def build_scheduler(
    articles: article_service,
    hour: int,
    minute: int,
    retention_days: int,
    pregenerator: challenge_generator | None = None,
    pregenerate_hour: int = 22,
    pregenerate_minute: int = 30,
) -> AsyncIOScheduler:
    scheduler = AsyncIOScheduler(timezone="UTC")

    async def pregenerate_daily() -> None:
        """Seed = tomorrow's date, exactly what game_service sends; pins are taken for tomorrow's date."""
        assert pregenerator is not None
        tomorrow = today_utc() + timedelta(days=1)
        try:
            result = await asyncio.to_thread(pregenerator.generate, tomorrow.isoformat(), 2, 4, tomorrow)
            logger.info(
                "daily_pregenerated",
                extra={"utc_date": tomorrow.isoformat(), "start": result.start_title, "target": result.target_title,
                       "hops": result.shortest_hops, "source": result.source},
            )
        except Exception:
            logger.exception("daily_pregeneration_failed")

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
    scheduler.add_job(
        wikipedia_probe, IntervalTrigger(seconds=probe_interval_s), id="wikipedia_probe", max_instances=1, coalesce=True
    )
    return scheduler
