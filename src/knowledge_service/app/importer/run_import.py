"""Wikidata candidate-pool import entry point (also run daily by the in-service scheduler).

    python -m app.importer.run_import                                   # import into KNOWLEDGE_DB_URL and activate
    python -m app.importer.run_import --skip_db --export_path app/seed/candidate_pool.json   # regenerate the seed
"""

from __future__ import annotations

import argparse
import logging
import sys
import threading
from pathlib import Path

from app.config import get_settings
from app.importer.candidate_importer import build_candidates, source_query_hash, write_pool_file
from app.importer.sparql_client import sparql_client
from app.logging_setup import configure_logging

logger = logging.getLogger("knowledge_service.run_import")
import_lock = threading.Lock()


class import_running_error(Exception):
    pass


def run_import(export_path: Path | None = None, skip_db: bool = False) -> str | None:
    """Fetch the pool from Wikidata and activate it. Returns the new snapshot_id (None with skip_db)."""
    settings = get_settings()
    if not import_lock.acquire(blocking=False):
        raise import_running_error("an import is already running")
    try:
        logger.info("import_started")
        with sparql_client(settings.wikidata_sparql_url, settings.wikidata_user_agent) as client:
            candidates = build_candidates(client, settings.candidate_min_sitelinks)
        query_hash = source_query_hash(settings.candidate_min_sitelinks)
        logger.info("import_fetched", extra={"candidate_count": len(candidates)})
        if export_path is not None:
            write_pool_file(export_path, candidates, query_hash)
            logger.info("import_exported", extra={"path": str(export_path)})
        if skip_db:
            return None
        from app.db import get_engine
        from app.importer.candidate_store import persist_and_activate
        from app.models import create_schema

        create_schema(get_engine())
        return persist_and_activate(
            candidates, "wikidata", query_hash, settings.import_min_candidates, settings.retained_snapshots
        )
    finally:
        import_lock.release()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import the WikiRun candidate pool from Wikidata")
    parser.add_argument("--export_path", type=Path, default=None, help="write the pool to this JSON file")
    parser.add_argument("--skip_db", action="store_true", help="do not write to the database")
    args = parser.parse_args(argv)
    configure_logging(get_settings().log_level)
    try:
        snapshot_id = run_import(args.export_path, args.skip_db)
    except Exception:
        logger.exception("import_failed")
        return 1
    logger.info("import_finished", extra={"snapshot_id": snapshot_id})
    return 0


if __name__ == "__main__":
    sys.exit(main())
