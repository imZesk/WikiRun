"""Small, polite Wikidata SPARQL client (User-Agent, timeouts, retries with backoff, pacing)."""

from __future__ import annotations

import logging
import time

import httpx

logger = logging.getLogger("knowledge_service.sparql_client")


class sparql_error(Exception):
    pass


class sparql_client:
    def __init__(
        self,
        endpoint_url: str,
        user_agent: str,
        timeout_s: float = 65.0,
        max_retries: int = 3,
        min_interval_s: float = 1.0,
    ) -> None:
        self._endpoint_url = endpoint_url
        self._timeout_s = timeout_s
        self._max_retries = max_retries
        self._min_interval_s = min_interval_s
        self._last_request_at = 0.0
        self._http = httpx.Client(
            headers={"User-Agent": user_agent, "Accept": "application/sparql-results+json"},
            timeout=httpx.Timeout(timeout_s, connect=10.0),
        )
        self.queries: list[str] = []

    def close(self) -> None:
        self._http.close()

    def __enter__(self) -> sparql_client:
        return self

    def __exit__(self, *_args) -> None:  # noqa: ANN002
        self.close()

    def select(self, query: str) -> list[dict[str, str]]:
        """Run a SELECT query and return rows as {variable: value} dicts."""
        self.queries.append(query)
        attempt = 0
        while True:
            wait = self._min_interval_s - (time.monotonic() - self._last_request_at)
            if wait > 0:
                time.sleep(wait)
            self._last_request_at = time.monotonic()
            try:
                response = self._http.post(self._endpoint_url, data={"query": query, "format": "json"})
            except httpx.HTTPError as error:
                status, retry_after, detail = None, None, str(error)
            else:
                if response.status_code == 200:
                    payload = response.json()
                    return [
                        {name: cell["value"] for name, cell in binding.items()}
                        for binding in payload["results"]["bindings"]
                    ]
                status = response.status_code
                retry_after = response.headers.get("Retry-After")
                detail = response.text[:300]
            retryable = status is None or status == 429 or status >= 500
            attempt += 1
            if not retryable or attempt > self._max_retries:
                raise sparql_error(f"SPARQL request failed (status={status}): {detail}")
            delay = float(retry_after) if retry_after and retry_after.isdigit() else 2.0 * 2 ** (attempt - 1)
            logger.warning("sparql_retry", extra={"status": status, "attempt": attempt, "delay_s": delay})
            time.sleep(min(delay, 60.0))
