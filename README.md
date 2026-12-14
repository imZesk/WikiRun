# WikiRun

**A daily race through Wikipedia.** WikiRun shows you a real English Wikipedia article, the whole page (lead, infobox, sections, images, tables, navboxes, references), and you have to reach the target article by clicking links inside the text, threading your way from article to article. The site looks like Wikipedia did around 2005 (a MonoBook-style skin written from scratch). You have **300 seconds**, no back button and no search.

- **Daily mode:** one shared challenge per UTC date and one ranked attempt per account, with a leaderboard.
- **Practice mode:** random verified races, unlimited and unranked, with optional hints (written by DeepSeek `deepseek-flash` when an API key is set).
- **Score on a win:** `max(0, 1000 - 50 * clicks - floor(elapsed_seconds))`. Giving up or running out of time scores 0.
- **Rules:** only links to other encyclopedia articles count (references, files, categories, outside sites and red links are grey and inert). No hop limit, revisits allowed. Every article is pinned to one revision per UTC day, so everybody races on the same pages. When the run is over, the game shows your route next to a short route found by WikiRun.

**v3: the social layer.** The site around the game is now a modern dark dashboard (React 19 + Koala UI): public player profiles with a banner, a square avatar and a row of **medals** (country flag, Spanish autonomous community or city flag, a verified badge, level shields, streak flames and pixel achievement medals), stats, a 365-day heatmap of completed dailies, **daily streaks**, XP and levels, ~20 achievements, 3 daily missions plus a weekly one, follows and friends, an activity feed, a player directory and leaderboards (today's finishers, streaks, XP, wins). Registration asks **"Where are you from?"** (and, for Spain, the autonomous community or city, e.g. Ceuta). The race itself stays retro: the MonoBook game runs untouched inside an old-browser window embedded in the modern page.

**v1 to v2.** The first submission was a Wikidata-relationship puzzle answered from a table of links. User testing rejected it ("it must be exactly like Wikipedia"), so v2 shows the real articles and the player threads through them; Wikidata stays as the source of the topic pool.

Personal Project, final submission. Advanced Development for the Web of Data, 2026–27.

## Repository layout

| path | content |
|---|---|
| `presentation/` | final presentation (`wikirun_final_presentation.pptx` / `.pdf`) and app screenshots |
| `submission/` | copy of the deck for the course submission (`wikirun_final_presentation.pptx`) |
| `presentation/source/` | deck generator (`build.js`, pptxgenjs) and its assets; rebuild steps in `assets_list.txt` |
| `src/` | full source code of the application, `compose.yaml`, `.env.example` |
| `src/gateway/` | NestJS API gateway (public) |
| `src/game_service/` | NestJS + TypeORM game service (private) |
| `src/knowledge_service/` | Python + FastAPI Wikipedia/Wikidata service: articles, link validation, challenge generation, hints (private) |
| `src/social_service/` | Python + FastAPI social service: profiles, medals, stats, streaks, XP, achievements, missions, follows, feed, leaderboards, avatar/banner media (private) |
| `src/web_client/` | React 19 + Koala UI site with the retro game embedded (Vite, two entries), served by nginx; flags and medals in `public/` |
| `src/postgres/` | database init script (creates `game_db`, `knowledge_db` and `social_db`) |
| `src/scripts/e2e_smoke.sh` | end-to-end test of the whole running system |
| `src/README.md` | short install/run guide focused on `src/` |

## Architecture

```mermaid
flowchart LR
    browser([Browser]) -->|HTTP :8080| web_client
    subgraph edge_net
        web_client["web_client<br/>nginx · React site + retro game iframe"]
    end
    web_client -->|"/api/* and /media/* proxy"| gateway
    browser -.->|"HTTP :3000 /api, /api/docs"| gateway
    subgraph backend_net
        gateway["gateway<br/>NestJS :3000<br/>CORS · helmet · rate limit · JWT pre-check · Swagger"]
        game_service["game_service<br/>NestJS + TypeORM :3001<br/>accounts · challenges · attempts · scoring · leaderboard · outbox"]
        knowledge_service["knowledge_service<br/>FastAPI :8000<br/>Wikipedia articles · pins · link validation · BFS generation · hints"]
        social_service["social_service<br/>FastAPI :8100<br/>profiles · medals · streaks · XP · achievements · missions · follows · media"]
        game_db[("PostgreSQL 16<br/>game_db")]
        knowledge_db[("PostgreSQL 16<br/>knowledge_db")]
        social_db[("PostgreSQL 16<br/>social_db")]
        media[("volume<br/>social_media")]
    end
    gateway -->|REST + Bearer JWT| game_service
    gateway -->|"social routes, X-User-Id after JWT check"| social_service
    gateway -->|health only| knowledge_service
    game_service -->|private REST /internal/*| knowledge_service
    game_service -->|"outbox events POST /internal/events (retry + backoff)"| social_service
    game_service --> game_db
    knowledge_service --> knowledge_db
    social_service --> social_db
    social_service --> media
    knowledge_service -->|"Parsoid HTML, links, backlinks (cached)"| wikipedia[(en.wikipedia.org)]
    knowledge_service -->|"candidate pool import (daily, APScheduler)"| wikidata[(Wikidata SPARQL)]
    knowledge_service -->|"optional hints"| deepseek[(DeepSeek API · deepseek-flash)]
```

| service | technology | port | public | responsibility |
|---|---|---|---|---|
| `web_client` | React 19 + TypeScript (strict) + Tailwind v4 + Koala UI, react-router, TanStack Query; the race is a second Vite entry (`game.html`, vanilla TypeScript + MonoBook CSS) in a same-origin iframe; nginx | 8080 | yes | modern site (history routes) with the retro game window; nginx serves both entries and proxies `/api/` and `/media/` to the gateway |
| `gateway` | Node.js 22 + NestJS | 3000 | yes | single public `/api` entry point: CORS, helmet, rate limiting, JWT pre-check (401 early), forwards game routes to game_service and social routes to social_service (sets `X-User-Id` only after verifying the JWT, strips client copies), multipart uploads (avatar/banner only), `GET /media/{file}` with immutable cache headers, aggregated `/api/health`, Swagger UI at `/api/docs` |
| `game_service` | Node.js 22 + NestJS + TypeORM | 3001 | no | accounts (bcrypt, JWT HS256, country/region), daily/practice challenges, attempts, idempotent moves, scoring, leaderboard, history; writes domain events to an **outbox** in the same transaction and dispatches them to social_service; owns `game_db` |
| `knowledge_service` | Python 3.12 + FastAPI + SQLAlchemy (psycopg 3) | 8000 | no | fetches and sanitises Wikipedia articles (Parsoid HTML, nh3 allowlist), rewrites race links, pins one revision per title and UTC day, validates moves, generates render-verified challenges (bidirectional BFS over links/backlinks), imports the Wikidata candidate pool, LLM hints; owns `knowledge_db` |
| `social_service` | Python 3.12 + FastAPI + SQLAlchemy 2 + Pillow | 8100 | no | profiles, medals, verified badge, follows/friends, materialised stats, UTC daily streaks, XP/levels, achievements, daily/weekly missions, activity feed, player directory, leaderboards, geo lists (249 countries, 19 Spanish regions), avatar/banner uploads (magic-byte check, full decode, EXIF stripped, centre crop, WebP) on the `social_media` volume; processes events idempotently (`processed_event`); owns `social_db` |
| `postgres` | PostgreSQL 16 | 5432 | no | one container with three databases, persistent volume |

Only the gateway and the web client publish ports. game_service, knowledge_service, social_service and postgres are reachable only on the private Docker network. Service-to-service calls carry the shared `X-Internal-Token` (`INTERNAL_API_TOKEN`).

### Domain events (outbox pattern)

game_service never calls social_service inside a request. When an account is created or an attempt ends (won, expired, abandoned), the state change and a row in `game_db.outbox_event` (`event_id`, `event_type`, `payload`, `created_at`, `delivered_at`, `attempts`, ...) are committed in **one transaction**. A background dispatcher polls the outbox (and wakes right after such a commit), POSTs `{event_id, event_type, occurred_at, payload}` to `social_service /internal/events` in order, marks `delivered_at` on 2xx, and retries network errors/5xx/429 with exponential backoff (±20 % jitter, capped at 5 min). social_service writes `processed_event` in the same transaction as the effects, so a re-delivered event is a no-op. Event types: `user_registered {user_id, nickname, country_code, region_code, registered_at}` and `attempt_finished {attempt_id, user_id, nickname, mode, status, score, hops, elapsed_ms, hints_used, utc_date, start_title, target_title, route_titles, finished_at, shortest_hops}`. If social_service is down, races keep working and the stats catch up when it is back (the e2e script tests exactly this). The v3 migration also queues events for pre-v3 accounts and attempts, so an empty `social_db` fills itself; a full rebuild is `UPDATE outbox_event SET delivered_at = NULL` (and `GET /internal/events?after_seq=` on game_service pages through the log).

### Tech stack

- **Languages:** TypeScript (Node.js 22) and Python 3.12.
- **Backend:** NestJS 12, TypeORM with real migrations (run on startup), `pg`, bcryptjs, `@nestjs/jwt`, class-validator, `@nestjs/swagger`, helmet, a built-in per-IP rate limiter; FastAPI, pydantic v2, SQLAlchemy 2, APScheduler, httpx, lxml + nh3 (HTML sanitising).
- **Frontend:** React 19, Vite (two entries: `index.html` site, `game.html` race), TypeScript strict, Tailwind CSS v4, Koala UI components (dark theme by default, teal accent, light/dark toggle), react-router, TanStack Query, vitest + Testing Library. The race window talks to the site through a tagged, origin-checked `postMessage` bridge. nginx with a strict CSP (`script-src 'self'`, images from self, `data:`, `blob:` (crop preview) and upload.wikimedia.org / thumb.wikimedia.org, `frame-src 'self'`); the gateway's own helmet CSP is equally strict for Swagger UI.
- **Data:** PostgreSQL 16 (three databases, one per service). English Wikipedia (MediaWiki REST + Action API) for articles and links; Wikidata (SPARQL) as the Web of Data source for the pool of well-known topics.
- **Auth:** nickname + password, bcrypt hashes, JWT (HS256) bearer tokens checked by both the gateway and game_service.
- **Packaging:** multi-stage Dockerfiles with non-root users, Docker Compose with healthchecks and `depends_on: condition: service_healthy`.

## Required software

| to run | you need |
|---|---|
| everything with Docker (recommended) | Docker Desktop (or Docker Engine) with Docker Compose v2 |
| services natively (development) | Node.js 22.13+ with npm, Python 3.12, PostgreSQL 16 |
| the e2e script | bash, curl, jq |

## Quick start with Docker Compose

From the repository root:

```bash
cp src/.env.example src/.env                    # optional: every value has a default
docker compose -f src/compose.yaml up --build   # add -d to run in the background
```

Or, equivalently, from `src/`: `cd src && cp .env.example .env && docker compose up --build -d`.

The first build takes a few minutes. Wait until `docker compose -f src/compose.yaml ps` shows all 6 containers as `healthy`, then open:

| what | URL |
|---|---|
| **Web client (the game)** | http://localhost:8080 |
| Public REST API | http://localhost:3000/api (also proxied at http://localhost:8080/api) |
| Swagger UI / OpenAPI 3 | http://localhost:3000/api/docs (JSON: http://localhost:3000/api/docs/openapi.json) |
| Aggregated health | http://localhost:3000/api/health |

On first start, knowledge_service loads the committed candidate pool (`src/knowledge_service/app/seed/candidate_pool.json`, 764 Wikidata topics) and 36 render-verified pairs (`app/seed/verified_pairs.json`), both generated from live runs. The candidate import runs daily at 03:15 UTC and tomorrow's race is pre-generated at 22:30 UTC.

Stop with `docker compose -f src/compose.yaml down`. Add `-v` to also delete the volumes (accounts, attempts, cached articles, social data and uploaded avatars/banners).

**Upgrading an existing v2 volume:** the init script only runs on an empty volume, so create the new database once: `docker compose -f src/compose.yaml exec postgres psql -U wikirun -d postgres -c "CREATE DATABASE social_db"`, then `up --build -d`. game_service's migration adds the new columns and queues the backfill events by itself.

**Demo data in the running stack:** the account **marco / wikirun2026** (Spain, Ceuta, verified) and the fictional demo players `ana_lopez` (Andalucía), `kenji_t` (Japan), `lea_martin` (France) and `sam_okafor` (Nigeria) with a few weeks of daily and practice history (password `demo_pass_2026`), plus the v2 demo players. The in-browser mock build (`npm run dev:mock` in `src/web_client`) has the same marco / wikirun2026 login.

## Running each service natively

Every service falls back to `localhost` URLs and the default credentials when an environment variable is not set, so no `.env` is needed for local development.

**1. PostgreSQL 16** with the databases `game_db`, `knowledge_db` and `social_db`, user `wikirun`, password `wikirun_dev_password`. Either run `src/postgres/init_databases.sql` against your own server, or start a standalone container from the repository root:

```bash
docker run -d --name wikirun_postgres -p 5432:5432 \
  -e POSTGRES_USER=wikirun -e POSTGRES_PASSWORD=wikirun_dev_password \
  -v "$PWD/src/postgres/init_databases.sql:/docker-entrypoint-initdb.d/01_init_databases.sql:ro" \
  postgres:16
```

Then start the services in this order, each in its own terminal (paths from the repository root):

```bash
# 2. knowledge_service -> http://localhost:8000/docs
cd src/knowledge_service
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # requirements_dev.txt also installs pytest
uvicorn app.main:app --reload --port 8000

# 2b. social_service -> http://localhost:8100/docs
cd src/social_service
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # requirements_dev.txt also installs pytest
MEDIA_DIR=./media uvicorn app.main:app --reload --port 8100

# 3. game_service -> http://localhost:3001/docs  (migrations run on boot)
cd src/game_service
npm install
npm run start:dev

# 4. gateway -> http://localhost:3000/api/docs
cd src/gateway
npm install
npm run start:dev

# 5. web_client -> http://localhost:5173  (Vite dev server, proxies /api to http://localhost:3000)
cd src/web_client
npm install
npm run dev              # or: npm run dev:mock  (in-browser mock API, no backend needed)
```

Production builds: `npm run build && npm start` in each Node service (`npm start` in web_client runs `vite preview` on port 8080).

## Environment variables

All of them are listed in `src/.env.example`. Inside Docker the hosts are the service names (`postgres`, `knowledge_service`, `game_service`, `social_service`); natively they are `localhost`.

| variable | used by | default |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | postgres | `wikirun` / `wikirun_dev_password` |
| `GAME_DB_URL` | game_service | `postgresql://wikirun:wikirun_dev_password@localhost:5432/game_db` |
| `KNOWLEDGE_DB_URL` | knowledge_service | `postgresql://wikirun:wikirun_dev_password@localhost:5432/knowledge_db` |
| `SOCIAL_DB_URL` | social_service | `postgresql://wikirun:wikirun_dev_password@localhost:5432/social_db` |
| `JWT_SECRET` | game_service and gateway (must match) | `change_me_to_a_long_random_secret`, **change it outside local development** |
| `JWT_EXPIRES_IN` | game_service | `7d` |
| `KNOWLEDGE_SERVICE_URL` | game_service, gateway | `http://localhost:8000` |
| `GAME_SERVICE_URL` | gateway | `http://localhost:3001` |
| `SOCIAL_SERVICE_URL` | gateway, game_service (outbox dispatcher) | `http://localhost:8100` |
| `INTERNAL_API_TOKEN` | gateway, game_service, social_service (must match) | empty = check disabled (local dev); `src/.env` sets a random value |
| `SOCIAL_ADMIN_TOKEN` | social_service | empty = admin routes disabled (`PUT /internal/admin/profiles/{nickname}/verified`, never proxied publicly) |
| `VERIFIED_NICKNAMES` | social_service | `marco` (comma separated; verified medal) |
| `MAX_UPLOAD_BYTES` | social_service | `3145728` (avatar/banner limit; the gateway's `UPLOAD_MAX_BYTES` adds 64 KiB of multipart overhead) |
| `MEDIA_DIR` | social_service | `/data/media` (the `social_media` volume) |
| `OUTBOX_POLL_INTERVAL_MS`, `OUTBOX_BATCH_SIZE`, `OUTBOX_BASE_BACKOFF_MS`, `OUTBOX_MAX_BACKOFF_MS`, `OUTBOX_MAX_PERMANENT_ATTEMPTS`, `SOCIAL_EVENTS_TIMEOUT_MS` | game_service | `1000`, `50`, `1000`, `300000`, `10`, `5000` (see `src/game_service/README.md`) |
| `RATE_LIMIT_PER_MINUTE` | gateway | `120` in code, `600` in compose (per client IP; a v3 page fires ~10 API calls) |
| `AUTH_RATE_LIMIT_PER_MINUTE` | gateway | `10` (register/login) |
| `UPSTREAM_TIMEOUT_MS` | gateway | `20000` (`65000` in compose: the first daily request may wait for challenge generation) |
| `MAX_UPSTREAM_RESPONSE_BYTES` | gateway | `8388608` (article responses carry the whole page html) |
| `WIKI_LANG` | knowledge_service, game_service | `en` (only English is supported) |
| `WIKIPEDIA_API_BASE_URL` | knowledge_service | empty = `https://en.wikipedia.org` (override for outage drills or a proxy) |
| `GENERATE_TIMEOUT_S` | knowledge_service | `20` |
| `PRACTICE_LIVE_GENERATION` | knowledge_service | `false` (practice picks a random verified pair) |
| `KNOWLEDGE_ARTICLE_TIMEOUT_MS`, `KNOWLEDGE_GENERATE_TIMEOUT_MS` | game_service | `20000`, `60000` |
| `CORS_ORIGINS` | gateway | empty = any origin; set a comma-separated list in production |
| `DEEPSEEK_API_KEY` | knowledge_service | empty, which gives deterministic heuristic hints |
| `LLM_BASE_URL` | knowledge_service | `https://api.deepseek.com` (any OpenAI-compatible chat completions API) |
| `LLM_MODEL` | knowledge_service | `deepseek-flash` (DeepSeek-V4.1-Flash) |
| `LLM_TIMEOUT_S` | knowledge_service | `8` |
| `IMPORT_SCHEDULE_ENABLED` | knowledge_service | `true` |
| `IMPORT_CRON_HOUR`, `IMPORT_CRON_MINUTE` | knowledge_service | `3`, `15` (UTC) |
| `CANDIDATE_MIN_SITELINKS` | knowledge_service | `50` |
| `SEED_ENABLED` | knowledge_service | `true` |
| `LOG_LEVEL` | knowledge_service | `INFO` |

External services: English Wikipedia (User-Agent `WikiRunStudentProject/1.0 (educational project)`, cached in `knowledge_db`), the Wikidata SPARQL endpoint (only for the candidate import) and, optionally, the DeepSeek API for practice hints. The full list of knowledge_service variables is in `src/knowledge_service/README.md`.

## Running the Wikidata candidate import manually

The importer queries Wikidata for items with an English Wikipedia article and at least 50 sitelinks across a whitelist of categories (country, city, human, film, video game, musical group, novel, animal taxon, scientific concept, sport, invention, company, landmark). Start and target articles are picked from this pool, from two different categories.

```bash
# with Docker Compose running (from the repository root)
docker compose -f src/compose.yaml exec knowledge_service python -m app.importer.run_import
# regenerate the committed verified pairs (slow: respects Wikimedia's rate limit)
docker compose -f src/compose.yaml exec knowledge_service python -m app.tools.generate_verified_pairs
```

## Using the API

All JSON fields are snake_case. Errors always have the shape `{status_code, error, message}`. Protected routes need `Authorization: Bearer <access_token>`.

| method | path | auth |
|---|---|---|
| POST | `/api/auth/register` `{nickname, password, country_code, region_code?}` | public (`country_code` ISO 3166-1 alpha-2, required; `region_code` required iff `ES`, one of the 17 autonomous communities + Ceuta (`ES-CE`) and Melilla (`ES-ML`), null otherwise; 400 on a bad combination) |
| POST | `/api/auth/login` `{nickname, password}` | public |
| GET | `/api/auth/me` | bearer |
| GET | `/api/challenges/today` | public (adds `already_played` when authenticated) |
| POST | `/api/attempts` `{mode: "daily" \| "practice"}` | bearer (daily: 409 if already played today) |
| GET | `/api/attempts/{attempt_id}` | bearer, owner only |
| GET | `/api/attempts/{attempt_id}/article` | bearer, owner only: the current article (sanitised html, pinned revision, license); 410 when finished |
| POST | `/api/attempts/{attempt_id}/moves` `{to_title, request_id, expected_version}` | bearer, owner only (idempotent by `request_id`; 409 stale version, 422 not a link of the current article, 410 finished, 503 Wikipedia unreachable for an uncached article) |
| POST | `/api/attempts/{attempt_id}/abandon` | bearer, owner only (give up, score 0) |
| GET | `/api/attempts/{attempt_id}/result` | bearer, owner only, finished attempts |
| POST | `/api/attempts/{attempt_id}/hint` | bearer, practice only (403 for daily) |
| GET | `/api/leaderboard?challenge_id=&limit=` | public (default: today); rows carry `attempt_id` for the replay |
| GET | `/api/replays/{attempt_id}` | optional: replay of a finished attempt (won/lost/expired/abandoned): player, every click with `offset_ms` from the start, short route; 404 while active. **Spoiler rule:** a daily of today's challenge (UTC) is visible only to its owner and to logged-in players who already finished their own daily today (403 otherwise); practice and past dailies are public |
| GET | `/api/replays/{attempt_id}/article?title=` | optional: pinned sanitised article of a title of that route (start or any clicked title; 404 otherwise), same spoiler rule |
| GET | `/api/users/me/attempts` | bearer |
| GET | `/api/health` | public (also reports social_service) |

Social routes (gateway -> social_service; `optional` = works anonymously, adds `is_following`/`is_friend` when logged in):

| method | path | auth |
|---|---|---|
| GET | `/api/profiles/{nickname}` (+ `/achievements`, `/activity`, `/heatmap`, `/followers`, `/following`, `/attempts`) | optional; today's daily routes stay hidden until the UTC day is over |
| GET, PATCH | `/api/me/profile` `{display_name, bio ≤ 280, accent_color, country_code, region_code, favorite_article, showcase_medals ≤ 6}` | bearer |
| POST, DELETE | `/api/me/avatar`, `/api/me/banner` (multipart field `file`, JPEG/PNG/WebP/GIF ≤ 3 MB, re-encoded to WebP 256×256 / 1500×500) | bearer |
| GET | `/api/me/missions`; POST `/api/me/missions/{mission_id}/claim` (409 when not completed or already claimed) | bearer |
| GET | `/api/me/rewards/{attempt_id}` (XP, achievements and missions earned by one attempt; 404 until the event is processed) | bearer |
| POST, DELETE | `/api/follows/{nickname}` | bearer |
| GET | `/api/feed` | bearer |
| GET | `/api/players?query=&country_code=&sort=xp\|streak\|recent&page=&page_size=` | optional |
| GET | `/api/leaderboards/streaks?order=current\|longest`, `/xp`, `/wins`, `/today_finishers` (rows carry `attempt_id`) | public |
| GET | `/api/achievements`, `/api/medals/catalog`, `/api/geo/countries`, `/api/geo/regions?country_code=ES` | public |
| GET | `/media/{file}` (outside `/api`; avatars and banners, `Cache-Control: public, max-age=31536000, immutable`) | public |

Game rules of the social layer: a **streak** is the number of consecutive UTC dates with a finished daily attempt (a win counts; a run that is given up or runs out of time does not), reset lazily when a day is missed. **XP:** daily completed +50, daily won +100 + score/10, practice won +25, achievements +their tier XP, missions +their XP when claimed; `level = floor(sqrt(xp / 100)) + 1`. Missions are the same for everybody (3 per UTC date, 1 per ISO week, picked from a pool with a date-seeded hash).

The easiest way to explore is Swagger UI at http://localhost:3000/api/docs: register or log in, click **Authorize** and paste the `access_token`. The private services have their own docs when run natively: http://localhost:3001/docs (game_service) and http://localhost:8000/docs (knowledge_service).

### Example curl session

```bash
B=http://localhost:3000/api

# register and keep the token
TOKEN=$(curl -s -X POST $B/auth/register -H 'Content-Type: application/json' \
  -d '{"nickname":"demo_player","password":"password123","country_code":"ES","region_code":"ES-CE"}' | jq -r .access_token)

# today's challenge (public)
curl -s $B/challenges/today | jq '{utc_date, start: .start.title, target: .target.title}'

# start a practice run and list some race links of the current article
ATTEMPT=$(curl -s -X POST $B/attempts -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"mode":"practice"}')
ID=$(echo "$ATTEMPT" | jq -r .attempt_id)
echo "$ATTEMPT" | jq '{current: .current.title, target: .challenge.target.title}'
curl -s $B/attempts/$ID/article -H "Authorization: Bearer $TOKEN" \
  | jq -r .html | grep -o 'data-wr_target="[^"]*"' | head

# click one of them (request_id makes the move idempotent)
curl -s -X POST $B/attempts/$ID/moves -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"to_title\":\"SOME_TITLE_FROM_ABOVE\",\"request_id\":\"$(uuidgen | tr A-Z a-z)\",\"expected_version\":0}" \
  | jq '{status, hops, version, current: .current.title}'

# ask for a hint (practice only) and read the leaderboard
curl -s -X POST $B/attempts/$ID/hint -H "Authorization: Bearer $TOKEN" | jq
curl -s "$B/leaderboard?limit=5" | jq

# social: your profile (stats, medals), today's missions, the streak board
curl -s $B/profiles/demo_player | jq '{level, xp, stats: .stats.current_daily_streak, medals: [.medals[].medal_id]}'
curl -s $B/me/missions -H "Authorization: Bearer $TOKEN" | jq '.daily[] | {mission_id, progress, target}'
curl -s $B/leaderboards/streaks | jq '.items[:3][] | {rank, streak, nickname: .player.nickname}'
```

## Tests

```bash
# unit / integration tests per service
cd src/game_service && npm install && npm test        # jest: scoring, rules, idempotency, ownership
cd src/gateway && npm install && npm test             # jest + supertest e2e smoke test
cd src/web_client && npm install && npm test          # vitest
cd src/knowledge_service && pip install -r requirements_dev.txt && pytest   # link extraction on real Parsoid fixtures, sanitiser/XSS, validate_link, BFS, generation, hints
cd src/social_service && pip install -r requirements_dev.txt && pytest      # events/idempotency, streaks across UTC midnight, XP, achievements, missions, uploads (fake/polyglot/oversize images), follows, leaderboards
```

End-to-end test of the whole running system through the public API: registers fresh users, plays and wins today's race by following the stored short route (each step is checked to be a `wr_link` in the rendered article), and checks the score formula, idempotent move retries, 409/410/422 errors, non-article titles, ownership, abandon, practice + LLM hint, leaderboard exclusion of practice runs, history, health, docs, and a Wikipedia outage drill (knowledge_service restarted with Wikipedia unreachable: pinned articles still load, uncached ones give a clean 503 without changing the attempt). The v3 part registers players from France and from Spain + Ceuta and checks the invalid combinations (ES without region, FR with a region, unknown codes: 400); after the daily win it waits for the outbox and checks races/wins/streak 1, XP > 0, `first_daily` + `first_win`, the per-attempt rewards, a completed daily mission that can be claimed exactly once (second claim 409), hidden daily routes, flag + region + verified medals (and that every medal image is served), a real PNG avatar re-encoded to WebP and served from `/media` with immutable caching, a fake PNG (415/422) and a > 3 MB file (413) rejected, profile PATCH rules, follow/unfollow/friends/feed, the player directory search and country filter, the streak/XP/wins/today's-finishers boards, the catalogs and geo lists. A **replays** block checks the own replay (steps = result route, increasing offsets), route articles (200) vs other titles (404), `attempt_id` on the daily leaderboard and today's finishers, the spoiler rule (anonymous/forged token/not-yet-played viewer 403, a viewer whose own daily is still running 403, 200 once it is finished), abandoned and practice replays, a past daily (public) and 404/400 for unknown/malformed ids. Finally an **outbox drill** stops social_service, finishes a practice race, checks the event waits in `outbox_event`, starts social_service again and verifies the event is delivered and counted exactly once (and that a forced re-delivery is ignored).

```bash
bash src/scripts/e2e_smoke.sh                                                    # through nginx (http://localhost:8080/api)
BASE_URL=http://localhost:3000/api WITH_OUTAGE=0 bash src/scripts/e2e_smoke.sh   # through the gateway, no outage drill
WITH_OUTBOX_DRILL=0 bash src/scripts/e2e_smoke.sh                                # skip the social_service stop/start drill
```

Needs bash, curl, jq, python3 and docker compose (the oracle route is read from game_db with `docker compose exec`). The script honours the gateway's `Retry-After` when the login/register budget (10/min) runs out, so a full run takes a few minutes. It creates `e2e_*` accounts every run.

## Naming convention: snake_case everywhere

As a project requirement, everything we name is snake_case: folders, file names (`game_service/src/attempts/attempts_controller.ts`, `web_client/src/pages/profile_page.tsx`), variables, functions and hooks (`use_profile`), props, classes (`class attempts_controller`), TypeScript types, database tables and columns, JSON fields, URL path segments and query parameters (`/api/attempts/{attempt_id}/moves`, `/u/:nickname`, `data-wr_target`), CSS classes we write, ids and custom properties, and all Python. Environment variables and module constants use UPPER_SNAKE_CASE. The only exceptions, all imposed by tools or standards:

1. **React component identifiers** are PascalCase (`function ProfilePage()`, `<MedalRow />`) because JSX treats lowercase tags as HTML elements. Their files stay snake_case.
2. **Koala UI vendor files** generated by the Koala CLI keep their upstream names so `koalaui update` keeps working: `web_client/src/components/ui/**`, `web_client/src/lib/*`, `components/theme-provider.tsx`, `koala.json`, `koala.css`, and the Koala/Radix props and `data-slot` names they use.
3. **Tool and framework names:** `Dockerfile`, `README.md`, `ATTRIBUTION.md`, `LICENSE`, `compose.yaml`, `package.json`, `vite.config.ts`, `tsconfig.json`, package.json keys and script names such as `start:dev`, framework APIs and decorators (`@Controller`, `onModuleInit`, `canActivate`), third-party asset names (flag-icons' `country.json`), `VITE_USE_MOCK` and TypeORM's timestamped migration class names.
4. **HTTP headers** follow HTTP convention: `Authorization`, `Content-Type`, `Retry-After`, and our internal `X-User-Id`, `X-User-Nickname`, `X-Internal-Token`, `X-Admin-Token`.

ESLint and tsconfig are configured so this convention passes lint.

## Known limitations

- Wikimedia throttles anonymous clients that miss its cache (about 10 uncached requests per 45 s per IP, then 429 with `Retry-After`). The first visit of an article costs one request; while throttled, uncached articles return 503 (the client shows a notice and a retry link) and the attempt is not changed. Cached and pinned articles always work.
- LLM hints depend on an external paid API (DeepSeek). Without `DEEPSEEK_API_KEY`, or if the call fails or takes longer than 8 s, a heuristic hint is used.
- The footer shows the pinned revision id, not its timestamp (the API does not expose it).
- One PostgreSQL role owns both databases. Each service connects only to its own database.
- When the gateway is called directly on port 3000 (not through nginx), its rate-limit key can be spoofed with `X-Forwarded-For`. Traffic through nginx is safe. In production, bind 3000 to `127.0.0.1`.
- CORS allows any origin unless `CORS_ORIGINS` is set. Tokens are bearer tokens in `localStorage`, with no refresh or revocation.
- English Wikipedia only.
- Streaks count every daily played to the end: a win or a run that used the full 5 minutes (`expired`). Abandoned attempts and practice races do not count. The rule is one line (`completed_statuses` in `social_service/app/domain/streaks.py`).
- Uploaded avatars and banners live on one Docker volume (`social_media`) next to social_service; a multi-host deployment would move them to object storage. There is no moderation of uploaded images beyond the format checks.
- Events that social_service permanently rejects (4xx) are parked as dead letters after `OUTBOX_MAX_PERMANENT_ATTEMPTS` (10) tries; they stay in `outbox_event` with their `last_error`, are counted by `GET /internal/outbox/stats` (`dead_letters`) and are re-queued by hand (`UPDATE outbox_event SET next_attempt_at = now() WHERE ...`). There is no admin UI for them.
- The result page polls `/api/me/rewards/{attempt_id}` for ~15 s; if social_service is down longer than that, the rewards appear later on the profile instead.
- Accounts from v2 have no country (no flag medal) until the player sets one in Settings.
- The target title comes from a Wikidata sitelink and is assumed canonical; if a sitelink ever pointed at a redirect, that race could not be won (not observed so far).
- Practice draws from the verified-pair pool, which also contains past daily pairs, so a practice race can repeat an earlier daily race.
- The daily race changes at 00:00 UTC; an e2e run that crosses midnight can fail.
- Article inline styles are allowlisted (no `position`, `url()` or `expression()`), but odd margins inside an article can still shift its own layout slightly (cosmetic only).

## Licensing and attribution

- Article text and images shown in the game come from **English Wikipedia** and Wikimedia Commons, written by their contributors and available under **CC BY-SA 4.0** (images keep their own Commons licences). Every race page shows the attribution line "Article text from Wikipedia, the free encyclopedia, by its contributors, available under CC BY-SA 4.0" with links to that article's history on en.wikipedia.org and to the licence, plus the pinned revision id.
- The Wikidata candidate pool (`candidate_pool.json`) is derived from Wikidata, which is CC0.
- **Country flags:** the SVGs in `src/web_client/public/flags/countries/` come from [flag-icons](https://github.com/lipis/flag-icons) (MIT, licence kept in `flags/countries/LICENSE`).
- **Spanish autonomous community and city flags** (`src/web_client/public/flags/regions/es/`) are from Wikimedia Commons; licence, author and source of each file are in `flags/regions/es/ATTRIBUTION.md`. 11 are public domain or CC0, 8 are CC BY / CC BY-SA (Andalucía, Ceuta, Aragón, Melilla, Cantabria, País Vasco, Castilla y León, La Rioja), so they are credited on the site's **Credits** page (`/credits`, linked from the sidebar and from the region field).
- **Medals** (`public/medals/`, 16×16 pixel-art SVGs), the WikiRun logo and the profile layout are original work; no images from other sites were copied. The UI uses Koala UI (licensed component source) and Instrument Serif / DM Sans fonts (SIL OFL), self-hosted.
- The MonoBook-*style* skin, the WikiRun logo (a stopwatch over an open book) and the 88x31 footer buttons are original work written for this project. No Wikimedia skin files, the Wikipedia puzzle globe, the Wikipedia wordmark or the name "Wikipedia" are used as branding: WikiRun is an independent student project, not affiliated with or endorsed by the Wikimedia Foundation.
- All requests to Wikimedia send the User-Agent `WikiRunStudentProject/1.0 (educational project)` and results are cached to keep the load low.

## Deployment strategy

- **Single host (current target):** one Linux VM with Docker Compose. Put a reverse proxy with automatic HTTPS (Caddy or Traefik with Let's Encrypt) in front of `web_client:8080`, which already proxies `/api` to the gateway. Publish only 443, keep 3000 bound to `127.0.0.1`, set a strong `JWT_SECRET`, `INTERNAL_API_TOKEN` and `CORS_ORIGINS` in `.env`, and back up the `postgres_data` volume daily (`pg_dump` of the three databases) and the `social_media` volume with periodic restore checks.
- **Cloud option:** build and push the five images from CI to a registry. Run gateway, game_service, knowledge_service and social_service as containers (for example Azure Container Apps, Google Cloud Run or AWS ECS Fargate) with only the gateway public. Use a managed PostgreSQL 16 instance with one database and role per service, serve the SPA from object storage + CDN or the nginx container, and store secrets (`JWT_SECRET`, `INTERNAL_API_TOKEN`, `DEEPSEEK_API_KEY`) in the provider's secret manager. Avatars and banners would move from the `social_media` volume to object storage behind the same `/media/{file}` route. The daily candidate import and race pre-generation already run inside knowledge_service, and it could also move to a scheduled job.
- **Observability:** every service logs structured JSON and has a health endpoint used by the Compose healthchecks, ready for container restarts and uptime monitoring.
