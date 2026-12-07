# knowledge_service

Private Python 3.12 + FastAPI service of WikiRun (port 8000, never published). It owns `knowledge_db` (PostgreSQL)
and is the only component that talks to Wikipedia, Wikidata and DeepSeek:

- **Articles**: full English Wikipedia articles as Parsoid HTML (MediaWiki core REST API), sanitised and with every
  race-valid link rewritten to `<a class="wr_link" href="#/wiki/Title" data-wr_target="Title">`; every inert link
  (external, citation, in-page anchor, File:/Category:/Help:/... namespaces, red link, interwiki, self link) becomes
  `<span class="wr_inert" title="reason">` with its text kept.
- **Fairness**: the first fetch of a title on a UTC date pins its revision (`article_pin`); everybody gets the same HTML
  and the same link set for that title on that date.
- **Link validation**: a move is valid iff the target is in the race-link set extracted from the *final* HTML of the
  pinned revision; redirects are then resolved to the canonical title.
- **Wikidata candidate pool** (Web of Data): scheduled + manual SPARQL import of well-known topics (13 categories,
  sitelinks >= 50, English article required).
- **Challenge generation**: deterministic per seed; exact two-hop probe + bounded bidirectional BFS, then every step is
  re-checked against the rendered HTML link sets; offline fallback to committed pre-verified pairs.
- **Hints** (practice): DeepSeek (OpenAI-compatible chat completions) grounded on the current article's links and
  sections, the target summary and the target's backlinks; deterministic heuristic fallback.

```mermaid
flowchart LR
    game_service["game_service"] -->|"/internal/*"| ks["knowledge_service :8000"]
    ks --> db[("knowledge_db<br/>candidate_snapshot · candidate · article_revision<br/>article_pin · redirect · verified_pair")]
    ks -->|"/w/rest.php/v1, /api/rest_v1 (Parsoid HTML)<br/>/w/api.php (links, backlinks, redirects, summaries)"| wp[(en.wikipedia.org)]
    ks -->|"SPARQL, daily 03:15 UTC + manual"| wd[(query.wikidata.org)]
    ks -->|"POST /chat/completions"| ds[(DeepSeek)]
```

OpenAPI docs: `http://localhost:8000/docs`.

## Internal API

| method | path | notes |
|---|---|---|
| GET | `/internal/health` | `{status, candidate_count, cached_articles, wikipedia_reachable}` |
| GET | `/internal/articles/{title}?utc_date=YYYY-MM-DD` | `{title, display_title, revision_id, html, link_count, source_url, license, license_url, history_url}` |
| GET | `/internal/articles/{title}/summary` | `{title, display_title, description, extract, thumbnail_url}` |
| POST | `/internal/validate_link` | `{from_title, to_title, utc_date}` -> `{valid, reason?, canonical_title?, display_title?}` |
| POST | `/internal/generate_challenge` | `{seed, min_hops: 2, max_hops: 4}` -> `{start_title, target_title, shortest_hops, shortest_path, source}` |
| POST | `/internal/hint` | `{current_title, target_title, route_titles, utc_date}` -> `{hint_text, source}` |
| POST | `/internal/candidates/import` | 202, starts a manual Wikidata import in the background |

Titles may use spaces or underscores and may contain `/` (`/internal/articles/AC/DC`); callers should
`encodeURIComponent` them. `reason` values of validate_link: `link_not_in_article`, `invalid_title`, `target_missing`.
Errors use `{status_code, error, message}`: 404 unknown article, 422 validation, 503 Wikipedia unreachable/rate limited
for data that is not cached yet (cached pinned articles keep working during an outage).

## Sanitiser (security-critical: the HTML is injected into the SPA)

Two passes: an lxml structural pass (drops head/script/style/link/meta/iframe/object/form/svg/math/audio/video, hidden
`display:none` elements and COinS metadata; rewrites links and images; filters inline styles) and the nh3 (ammonia)
allowlist sanitiser as the final gate: allowlisted tags only, no `on*` attributes, `<a>` keeps only `href` starting
with `#/wiki/`, `class="wr_link"` and `data-wr_target`; `<img>` only `https://upload.wikimedia.org/` `src`/`srcset`
(thumb.wikimedia.org is rewritten to upload.wikimedia.org, `loading="lazy"`); inline styles limited to layout/colour
properties without `url()`, `expression()` or escapes; no `id`/`name` (no DOM clobbering); TemplateStyles are
dropped (the web client provides the MonoBook-style CSS for infoboxes, navboxes, references...).

## Wikipedia usage and rate limits

User-Agent `WikiRunStudentProject/1.0 (educational project)`, timeouts, retries with backoff on 5xx, `maxlag=5`.
Wikimedia throttles anonymous uncached requests hard (measured on 2026-12-01: about 10 cache misses per ~45 s, then
429 + `Retry-After`). The client honours `Retry-After` with a process-wide gate: interactive calls fail fast with 503
instead of hammering; budgeted/offline work waits. An uncached article costs one REST request (two if the title is a
redirect); everything is cached in `knowledge_db`. Tomorrow's daily challenge (seed = `YYYY-MM-DD`) is generated ahead
of time at 22:30 UTC with a generous budget, so game_service's call is normally a cache hit.

## Run natively

```bash
cd src/knowledge_service
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements_dev.txt
export KNOWLEDGE_DB_URL=postgresql://wikirun:wikirun_dev_password@localhost:5432/knowledge_db   # default
uvicorn app.main:app --reload --port 8000
```

On first start the committed seeds are loaded: `app/seed/candidate_pool.json` (764 candidates generated by the importer
from Wikidata on 2026-12-01) and `app/seed/verified_pairs.json` (36 pairs found live by the generator on 2026-12-01).

## Seeds and imports

```bash
python -m app.importer.run_import                                                    # import + activate
python -m app.importer.run_import --skip_db --export_path app/seed/candidate_pool.json   # regenerate pool seed
python -m app.tools.generate_verified_pairs --count 36 --db_url sqlite:////tmp/pairs.db  # regenerate pair seed (slow: rate limits)
```

## Licensing

Article HTML and images come from Wikipedia / Wikimedia Commons under CC BY-SA 4.0 (images: their own licences). Every article response carries `license`, `license_url`, `source_url` and `history_url` so the client can show the attribution. The candidate pool is derived from Wikidata (CC0).

## Tests

```bash
pytest      # network is mocked (httpx.MockTransport); real Parsoid fixtures live in tests/fixtures/
```

## Environment variables

| variable | default |
|---|---|
| `KNOWLEDGE_DB_URL` | `postgresql://wikirun:wikirun_dev_password@localhost:5432/knowledge_db` |
| `WIKI_LANG` | `en` (only `en` is supported) |
| `WIKIPEDIA_API_BASE_URL` | empty (= `https://{WIKI_LANG}.wikipedia.org`; override only for outage drills or a proxy) |
| `WIKIPEDIA_USER_AGENT` | `WikiRunStudentProject/1.0 (educational project)` |
| `WIKIPEDIA_TIMEOUT_S` / `WIKIPEDIA_MAX_RETRIES` | `15` / `3` |
| `ARTICLE_RETENTION_DAYS` | `14` (older pins and unreferenced revisions are pruned daily) |
| `GENERATE_TIMEOUT_S` / `GENERATE_REQUEST_BUDGET` / `GENERATE_MAX_PAIR_ATTEMPTS` | `20` / `60` / `6` |
| `PRACTICE_LIVE_GENERATION` | `false` (practice seeds pick a random verified pair; daily `YYYY-MM-DD` seeds always try live generation first) |
| `PREGENERATE_DAILY_ENABLED` / `PREGENERATE_HOUR` / `PREGENERATE_MINUTE` | `true` / `22` / `30` (UTC) |
| `DEEPSEEK_API_KEY` | empty (heuristic hints) |
| `LLM_BASE_URL` / `LLM_MODEL` / `LLM_TIMEOUT_S` | `https://api.deepseek.com` / `deepseek-flash` / `8` |
| `IMPORT_SCHEDULE_ENABLED` | `true` |
| `IMPORT_CRON_HOUR` / `IMPORT_CRON_MINUTE` | `3` / `15` (UTC) |
| `CANDIDATE_MIN_SITELINKS` / `IMPORT_MIN_CANDIDATES` | `50` / `150` |
| `SEED_ENABLED` | `true` |
| `LOG_LEVEL` | `INFO` |
