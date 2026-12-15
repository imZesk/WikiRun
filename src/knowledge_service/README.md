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
- **Wikidata candidate pool** (Web of Data): scheduled + manual SPARQL import of well-known topics (34 categories:
  class/occupation queries with sitelinks thresholds, plus curated English-title lists resolved through Wikidata where class
  queries are noisy or thin, e.g. consoles, game characters, actors, superheroes, planets; English article required).
- **Themes** (`app/challenge/themes.py`): `general` (whole pool), `video_games`, `pop_culture`, `science_nature`,
  `history_geography`; a themed challenge takes its start AND target from the theme's categories.
- **Challenge generation**: deterministic per seed; exact two-hop probe + bounded bidirectional BFS, then every step is
  re-checked against the rendered HTML link sets; offline fallback to committed pre-verified pairs. A daily (`YYYY-MM-DD`
  seed) is cached first-write-wins and its pair gets `verified_pair.daily_date`; practice, arena and fallback picks skip pairs
  whose `daily_date` is today or later, so a live daily route is never offered elsewhere. A daily fallback pick is not cached
  (a later call may still go live). If the service starts after the pregeneration time, the themes still missing for
  tomorrow are pregenerated once (60 s after start-up).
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
| POST | `/internal/generate_challenge` | `{seed, min_hops: 2, max_hops: 4, theme: "general", allow_live: true}` -> `{start_title, target_title, shortest_hops, shortest_path, source, theme}` (`allow_live: false` = pick straight from the theme's verified pairs, no Wikipedia traffic) |
| GET | `/internal/themes` | `{items: [{theme, label, description, categories, candidate_count, verified_pair_count}]}` |
| POST | `/internal/hint` | `{current_title, target_title, route_titles, utc_date}` -> `{hint_text, source}` |
| POST | `/internal/arena/pair` | `{theme: theme\|null, utc_date?, warm?}` -> `{start_title, target_title, shortest_hops, shortest_path, theme}`: random verified pair (2-4 hops, any theme or one theme; falls back to general), target backlinks warmed in the background |
| POST | `/internal/arena/proximity` | `{title, target, utc_date?}` -> `{proximity: far\|two_clicks\|one_click\|arrived}` (no BFS: the target's backlinks, `list=backlinks` ns 0 up to 500, cached per pinned target revision in `arena_backlinks`) |
| POST | `/internal/arena/bot_move` | `{current_title, target_title, target_description?, visited, skill 0..1, utc_date?}` -> `{choice, reason, source: llm\|fallback\|direct}`. Target linked -> taken directly; detour with probability (1-skill)*0.35; else DeepSeek picks from a shortlist of <=150 unvisited links (backlinks of the target first) as JSON `{choice, reason}`; invalid answer / error / timeout (`ARENA_BOT_LLM_TIMEOUT_S`, 12 s) -> a backlink link, else a random unvisited link. 409 when the page has no unvisited link |
| POST | `/internal/candidates/import` | 202, starts a manual Wikidata import in the background |

Titles may use spaces or underscores and may contain `/` (`/internal/articles/AC/DC`); callers should
`encodeURIComponent` them. `reason` values of validate_link: `link_not_in_article`, `invalid_title`, `target_missing`.
Errors use `{status_code, error, message}`: 404 unknown article, 422 validation, 503 Wikipedia unreachable/rate limited
for data that is not cached yet (cached pinned articles keep working during an outage).

Wikimedia etiquette: `wikipedia_client` never has more than 3 requests in flight per process (semaphore around each HTTP call) and honours Retry-After.

## Sanitiser (security-critical: the HTML is injected into the SPA)

Two passes: an lxml structural pass (drops head/script/style/link/meta/iframe/object/form/svg/math/audio/video, hidden
`display:none` elements and COinS metadata; rewrites links and images; filters inline styles) and the nh3 (ammonia)
allowlist sanitiser as the final gate: allowlisted tags only, no `on*` attributes, `<a>` keeps only `href` starting
with `#/wiki/`, `class="wr_link"` and `data-wr_target`; `<img>` only `https://upload.wikimedia.org/` `src`/`srcset`
(thumb.wikimedia.org is rewritten to upload.wikimedia.org, `loading="lazy"`); inline styles limited to layout/colour
properties without `url()`, `expression()` or escapes; no `id`/`name` (no DOM clobbering); TemplateStyles are
dropped (the web client provides the MonoBook-style CSS for infoboxes, navboxes, references...).

## Wikipedia usage and rate limits

User-Agent `WikiRunStudentProject/1.0 (https://github.com/imzesk; educational project) httpx`, timeouts, retries with backoff on 5xx, `maxlag=5`.
Wikimedia throttles anonymous uncached requests hard (measured on 2026-12-01: about 10 cache misses per ~45 s, then
429 + `Retry-After`). The client honours `Retry-After` with a process-wide gate: interactive calls fail fast with 503
instead of hammering; budgeted/offline work waits. An uncached article costs one REST request (two if the title is a
redirect); everything is cached in `knowledge_db`. Tomorrow's five themed daily challenges (seed = `YYYY-MM-DD` + theme) are generated
ahead of time from 22:30 UTC, one after the other (`PREGENERATE_THEME_GAP_S` apart) with a generous budget, so game_service's
calls are normally cache hits.

## Run natively

```bash
cd src/knowledge_service
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements_dev.txt
export KNOWLEDGE_DB_URL=postgresql://wikirun:wikirun_dev_password@localhost:5432/knowledge_db   # default
uvicorn app.main:app --reload --port 8000
```

On first start the committed seeds are loaded: `app/seed/candidate_pool.json` (1315 candidates generated by the importer
from Wikidata on 2026-12-02; per theme: video_games 153, pop_culture 302, science_nature 327, history_geography 359) and
`app/seed/verified_pairs.json` (67 pairs found live by the generator: 36 general from 2026-12-01, and on 2026-12-02 7 video_games,
8 pop_culture, 8 science_nature, 8 history_geography). The pool is also reloaded from the seed when the active pool was built
from older category queries. `verified_pair` is keyed by (theme, start_title, target_title); older databases are upgraded in place (`theme`, then the nullable
`daily_date`, backfilled on every start-up from `generated_challenge` rows with a daily seed).

## Seeds and imports

```bash
python -m app.importer.run_import                                                    # import + activate
python -m app.importer.run_import --skip_db --export_path app/seed/candidate_pool.json   # regenerate pool seed
python -m app.tools.generate_verified_pairs --count 36 --db_url sqlite:////tmp/pairs.db  # regenerate pair seed (slow: rate limits)
python -m app.tools.generate_verified_pairs --theme video_games --count 8 --max_minutes 4 --db_url sqlite:////tmp/pairs.db
# --theme adds/keeps that theme's pairs (other themes are kept); reuse --db_url to resume cheaply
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
| `WIKIPEDIA_USER_AGENT` | `WikiRunStudentProject/1.0 (https://github.com/imzesk; educational project) httpx` |
| `WIKIPEDIA_TIMEOUT_S` / `WIKIPEDIA_MAX_RETRIES` | `15` / `3` |
| `ARTICLE_RETENTION_DAYS` | `14` (older pins and unreferenced revisions are pruned daily) |
| `GENERATE_TIMEOUT_S` / `GENERATE_REQUEST_BUDGET` / `GENERATE_MAX_PAIR_ATTEMPTS` | `20` / `60` / `6` |
| `PRACTICE_LIVE_GENERATION` | `false` (practice seeds pick a random verified pair; daily `YYYY-MM-DD` seeds always try live generation first) |
| `PREGENERATE_DAILY_ENABLED` / `PREGENERATE_HOUR` / `PREGENERATE_MINUTE` | `true` / `22` / `30` (UTC) |
| `PREGENERATE_THEME_GAP_S` | `180` (pause between tomorrow's five themed generations) |
| `DEEPSEEK_API_KEY` | empty (heuristic hints) |
| `LLM_BASE_URL` / `LLM_MODEL` / `LLM_TIMEOUT_S` | `https://api.deepseek.com` / `deepseek-flash` / `8` |
| `IMPORT_SCHEDULE_ENABLED` | `true` |
| `IMPORT_CRON_HOUR` / `IMPORT_CRON_MINUTE` | `3` / `15` (UTC) |
| `CANDIDATE_MIN_SITELINKS` / `IMPORT_MIN_CANDIDATES` | `50` / `150` |
| `SEED_ENABLED` | `true` |
| `LOG_LEVEL` | `INFO` |
