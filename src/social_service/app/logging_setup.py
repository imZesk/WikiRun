"""JSON-lines logging (one object per line, extra fields merged)."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime

reserved = set(logging.makeLogRecord({}).__dict__) | {"message", "asctime"}


class json_formatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {"ts": datetime.fromtimestamp(record.created, UTC).isoformat(), "level": record.levelname.lower(),
                 "logger": record.name, "msg": record.getMessage()}
        for key, value in record.__dict__.items():
            if key not in reserved:
                entry[key] = value if isinstance(value, (str, int, float, bool, type(None))) else str(value)
        if record.exc_info:
            entry["exc"] = self.formatException(record.exc_info)
        return json.dumps(entry, ensure_ascii=False)


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(json_formatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())
