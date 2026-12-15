# WikiRun: install and run

WikiRun is a daily race through the real English Wikipedia. You start on one article and must reach the target article by clicking links inside the article text, as on Wikipedia itself: the whole article (infobox, sections, images, tables, navboxes, references) is shown in a MonoBook-style (2005 Wikipedia) skin. Only links to other encyclopedia articles count, there is no hop limit, revisits are allowed, and you have 300 seconds. Score on a win: `max(0, 1000 - 50 * clicks - floor(seconds))`.

v3 adds a social layer around the game: a modern React + Koala UI site (dark by default) with public profiles, medals (country flag, Spanish autonomous community/city flag, verified badge, level, streak flames, pixel achievement medals), stats, daily streaks, XP and levels, achievements, daily/weekly missions, follows, an activity feed, a player directory and leaderboards. Registration asks where you are from (country, and the autonomous community or city for Spain). The race keeps its 2005 MonoBook look inside an old-browser window embedded in the page.

This is the short guide focused on `src/`. The repository [`README.md`](../README.md) has the full version: architecture diagram, curl session, deployment strategy and known limitations.

Everything in this repository uses snake_case: files, folders, identifiers, hooks, props, database tables and columns, JSON fields, URL segments and CSS classes. Environment variables use UPPER_SNAKE_CASE. Exceptions (imposed by tools/standards): React component identifiers are PascalCase (files stay snake_case); Koala UI vendor files (`web_client/src/components/ui/**`, `web_client/src/components/sections/**`, `src/lib/*`, `components/theme-provider.tsx`, `koala.json`, `koala.css`) keep upstream names so `koalaui update` works; tool names (`Dockerfile`, `README.md`, `package.json`, `vite.config.ts`, `tsconfig.json`, ...); HTTP headers (`Authorization`, `X-User-Id`, `X-User-Nickname`, `X-Internal-Token`, `X-Admin-Token`); ISO 3166 codes in flag assets and region medal ids (`es-ce.svg`, `region_es-ce`); MediaWiki class names inside rendered articles (`mw-*`, `infobox`).

## Game rules (rules_version 2)

- Start on a real English Wikipedia article, reach the target by clicking links inside the rendered article body. No back button, no search.
- Only links to other main-namespace articles count; external links, citations, File:/Category:/Help:/... links, red links and in-page anchors are grey and inert.
- No hop limit, revisits allowed, 300 s. Win when the current canonical title (redirects resolved) equals the target. Giving up or running out of time scores 0.
- Daily: five themed races per UTC date (General, Video games, Pop culture, Science & nature, History & geography), one ranked attempt per account and theme. A UTC day counts for the streak if you finished any of them. Practice: random verified race (optionally of a theme), unlimited, unranked, hints allowed.
- Fairness: the first fetch of a title on a UTC date pins its revision, so everybody races on the same HTML that day.

## Architecture

```mermaid
flowchart LR
    browser([Browser]) -->|":8080"| web_client["web_client<br/>nginx + React site + retro game iframe"]
    web_client -->|"/api and /media proxy"| gateway["gateway<br/>NestJS :3000"]
    gateway --> game_service["game_service<br/>NestJS + TypeORM :3001"]
    gateway -->|"social routes + X-User-Id"| social_service["social_service<br/>FastAPI :8100"]
    game_service -->|"outbox events"| social_service
    social_service --> social_db[(social_db)]
    social_service --> media[("social_media volume")]
    gateway -->|health| knowledge_service["knowledge_service<br/>FastAPI :8000"]
    game_service -->|"/internal/*"| knowledge_service
    game_service --> game_db[(game_db)]
    knowledge_service --> knowledge_db[(knowledge_db)]
    knowledge_service -->|"REST /w/rest.php, /api/rest_v1 + Action API /w/api.php"| wikipedia[(en.wikipedia.org)]
    knowledge_service -->|"SPARQL candidate import"| wikidata[(Wikidata)]
    knowledge_service -->|"chat/completions (hints)"| deepseek[(DeepSeek)]
```

| service | technology | port | exposed | role |
|---|---|---|---|---|
| `web_client/` | React 19 + Vite + TypeScript + Tailwind v4 + Koala UI; the race is a second entry (`game.html`) in a same-origin iframe; nginx | 8080 | yes | modern site + retro game window; nginx proxies `/api/` and `/media/` to the gateway |
| `gateway/` | Node.js 22 + NestJS | 3000 | yes | public `/api` entry point: CORS, helmet, rate limiting, JWT pre-check, routes game calls to game_service and social calls to social_service, avatar/banner uploads, `/media/{file}`, Swagger at `/api/docs`, aggregated health |
| `game_service/` | Node.js 22 + NestJS + TypeORM | 3001 | no | accounts (bcrypt, JWT HS256, country/region), challenges, attempts, moves, scoring, leaderboard, history, transactional outbox of domain events (`game_db`) |
| `social_service/` | Python 3.12 + FastAPI + SQLAlchemy + Pillow | 8100 | no | profiles, medals, follows, stats, streaks, XP, achievements, missions, feed, leaderboards, geo lists, avatar/banner media (`social_db`, `social_media` volume) |
| `knowledge_service/` | Python 3.12 + FastAPI + SQLAlchemy | 8000 | no | Wikipedia articles (sanitised Parsoid HTML, one revision pinned per title and UTC day), link validation, render-verified challenge generation (bidirectional BFS), Wikidata candidate pool, LLM hints (`knowledge_db`) |
| `postgres` | PostgreSQL 16 | 5432 | no | one container, three databases (`game_db`, `knowledge_db`, `social_db`) |

game_service writes `user_registered` and `attempt_finished` events into `game_db.outbox_event` in the same transaction as the state change; a dispatcher POSTs them to social_service `/internal/events` with retries and exponential backoff, and social_service applies each `event_id` once. If social_service is down the game keeps working and the social stats catch up later.

External sources:
- English Wikipedia (REST + Action API), cached aggressively in `knowledge_db`; already-pinned articles keep working if Wikipedia is unreachable.
- The Wikidata SPARQL endpoint, used by the daily candidate-pool import (well-known topics, >= 50 sitelinks).
- The DeepSeek API (optional): `deepseek-flash` (DeepSeek-V4.1-Flash) writes practice hints, with a heuristic fallback when it is unavailable.

## 1. Run everything with Docker Compose (recommended)

Required software: Docker Desktop (or Docker Engine) with Docker Compose v2.

```bash
cd src
cp .env.example .env          # optional: every value has a default
docker compose up --build -d  # first build takes a few minutes
docker compose ps             # wait until all 6 containers are "healthy"
```

| what | URL |
|---|---|
| Web client (the game) | http://localhost:8080 |
| Public API | http://localhost:3000/api (also proxied at http://localhost:8080/api) |
| Swagger UI / OpenAPI 3 | http://localhost:3000/api/docs, JSON at `/api/docs/openapi.json` |
| Health | http://localhost:3000/api/health |

game_service, knowledge_service, social_service and postgres publish no ports; only the gateway and web_client are reachable from the host.

Demo login in the running stack: **marco / wikirun2026** (Spain, Ceuta, verified). Fictional demo players: `ana_lopez`, `kenji_t`, `lea_martin`, `sam_okafor` (password `demo_pass_2026`). Upgrading an existing v2 volume: run `docker compose exec postgres psql -U wikirun -d postgres -c "CREATE DATABASE social_db"` once (the init script only runs on an empty volume).

On first start, knowledge_service loads the committed candidate pool (`knowledge_service/app/seed/candidate_pool.json`) and render-verified pairs (`app/seed/verified_pairs.json`). The daily race is generated live (seed = UTC date, falling back to the verified pairs), practice races pick a random verified pair. Wikimedia throttles anonymous uncached requests (roughly 10 per 45 s), so the first visit of an article costs one request and later visits are served from `knowledge_db`.

Stop with `docker compose down`. Add `-v` to also delete the database and media volumes.

## 2. Run each service natively (development)

Required software: Node.js 22.13+, Python 3.12, and PostgreSQL 16 with the databases `game_db`, `knowledge_db` and `social_db` (see `postgres/init_databases.sql`). The defaults expect the user `wikirun` with password `wikirun_dev_password` on localhost:5432. An easy way to get that database:

```bash
# from the repository root: a standalone postgres on localhost:5432 with both databases
docker run -d --name wikirun_postgres -p 5432:5432 \
  -e POSTGRES_USER=wikirun -e POSTGRES_PASSWORD=wikirun_dev_password \
  -v "$PWD/src/postgres/init_databases.sql:/docker-entrypoint-initdb.d/01_init_databases.sql:ro" \
  postgres:16
```

Start the services in this order, each in its own terminal:

```bash
# knowledge_service (http://localhost:8000/docs)
cd src/knowledge_service
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # requirements_dev.txt adds pytest
uvicorn app.main:app --reload --port 8000

# social_service (http://localhost:8100/docs)
cd src/social_service
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # requirements_dev.txt adds pytest
MEDIA_DIR=./media uvicorn app.main:app --reload --port 8100

# game_service (http://localhost:3001/docs), migrations run on boot
cd src/game_service
npm install
npm run start:dev

# gateway (http://localhost:3000/api/docs)
cd src/gateway
npm install
npm run start:dev

# web_client (http://localhost:5173, proxies /api to localhost:3000)
cd src/web_client
npm install
npm run dev          # or: npm run dev:mock  (in-browser mock API, no backend needed)
```

Each service falls back to localhost URLs when an environment variable is not set.

## 3. Environment variables

They are all listed in `.env.example`.

| variable | used by | default |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | postgres | `wikirun` / `wikirun_dev_password` |
| `GAME_DB_URL` | game_service | `postgresql://wikirun:wikirun_dev_password@localhost:5432/game_db` |
| `KNOWLEDGE_DB_URL` | knowledge_service | `postgresql://wikirun:wikirun_dev_password@localhost:5432/knowledge_db` |
| `SOCIAL_DB_URL` | social_service | `postgresql://wikirun:wikirun_dev_password@localhost:5432/social_db` |
| `JWT_SECRET` | game_service, gateway (must match) | **required**, at least 32 random characters (`openssl rand -hex 32`); the services refuse to start without it |
| `JWT_EXPIRES_IN` | game_service | `7d` |
| `KNOWLEDGE_SERVICE_URL` | game_service, gateway | `http://localhost:8000` |
| `GAME_SERVICE_URL` | gateway | `http://localhost:3001` |
| `SOCIAL_SERVICE_URL` | gateway, game_service | `http://localhost:8100` |
| `INTERNAL_API_TOKEN` | gateway, game_service, social_service (must match) | empty disables the check (local dev) |
| `SOCIAL_ADMIN_TOKEN` | social_service | empty disables the admin routes |
| `VERIFIED_NICKNAMES` | social_service | `marco` |
| `MAX_UPLOAD_BYTES` | social_service | `3145728` |
| `RATE_LIMIT_PER_MINUTE` | gateway | `600` in compose, `120` in code (auth routes: `AUTH_RATE_LIMIT_PER_MINUTE` = 10) |
| `CORS_ORIGINS` | gateway | any origin; set a comma-separated list in production |
| `WIKI_LANG` | knowledge_service, game_service | `en` (only English is supported) |
| `WIKIPEDIA_API_BASE_URL` | knowledge_service | empty = `https://en.wikipedia.org` (override for outage drills) |
| `GENERATE_TIMEOUT_S` | knowledge_service | `20` (live daily generation budget before falling back to verified pairs) |
| `KNOWLEDGE_ARTICLE_TIMEOUT_MS`, `KNOWLEDGE_GENERATE_TIMEOUT_MS` | game_service | `20000`, `60000` |
| `UPSTREAM_TIMEOUT_MS` | gateway | `65000` in compose (first daily request may wait for generation) |
| `MAX_UPSTREAM_RESPONSE_BYTES` | gateway | `8388608` (article html is ~0.2-1 MB) |
| `DEEPSEEK_API_KEY` | knowledge_service | empty, which gives heuristic hints |
| `LLM_BASE_URL` | knowledge_service | `https://api.deepseek.com` |
| `LLM_MODEL` | knowledge_service | `deepseek-flash` |

## 4. Using and testing the API

All JSON is snake_case, and errors always look like `{status_code, error, message}`. Protected routes need `Authorization: Bearer <access_token>`.

| method | path | auth |
|---|---|---|
| POST | `/api/auth/register` `{nickname, password, country_code, region_code?}` | public (`region_code` required iff `ES`: one of the 19 `ES-xx` codes, e.g. `ES-CE` Ceuta) |
| POST | `/api/auth/login` `{nickname, password}` | public |
| GET | `/api/auth/me` | bearer |
| GET | `/api/themes` | public: the 5 themes `{theme, label, description}` in display order |
| GET | `/api/challenges/today?theme=` | public (default `general`, 400 unknown theme; adds `already_played` when authed); carries `theme`, `theme_label` |
| GET | `/api/challenges/today/all` | optional: one item per theme with `my_status`, `my_attempt_id`, `finishers_count` |
| POST | `/api/attempts` `{mode: "daily"\|"practice", theme?}` | bearer (daily: one ranked attempt per theme, 409 if that theme was already played today) |
| GET | `/api/attempts/{attempt_id}` | bearer, owner only |
| GET | `/api/attempts/{attempt_id}/article` | bearer, owner only: current article html (410 when finished) |
| POST | `/api/attempts/{attempt_id}/moves` `{to_title, request_id, expected_version}` | bearer, owner only (422 not a link of the current article, 409 stale version, 410 finished, 503 Wikipedia unreachable and article not cached) |
| POST | `/api/attempts/{attempt_id}/abandon` | bearer, owner only |
| GET | `/api/attempts/{attempt_id}/result` | bearer, owner only, finished attempts |
| POST | `/api/attempts/{attempt_id}/hint` | bearer, practice only |
| GET | `/api/leaderboard?challenge_id=&theme=&limit=` | public (default: today's daily of `theme`; rows carry `attempt_id`) |
| GET | `/api/replays/{attempt_id}`, `/api/replays/{attempt_id}/article?title=` | optional: replay of a finished attempt and the pinned article of any title of its route; today's daily of theme T only for the owner and players who finished their own today's daily of theme T (403), practice and past dailies public |
| GET | `/api/users/me/attempts` | bearer |
| GET | `/api/health` | public |
| GET | `/api/profiles/{nickname}` and `/achievements`, `/activity`, `/heatmap`, `/followers`, `/following`, `/attempts` | optional |
| GET, PATCH | `/api/me/profile`; POST/DELETE `/api/me/avatar`, `/api/me/banner` (multipart `file`, ≤ 3 MB) | bearer |
| GET | `/api/me/missions`; POST `/api/me/missions/{mission_id}/claim`; GET `/api/me/rewards/{attempt_id}` | bearer |
| POST, DELETE | `/api/follows/{nickname}`; GET `/api/feed` | bearer |
| GET | `/api/players?query=&country_code=&sort=xp\|streak\|recent&page=&page_size=` | optional |
| GET | `/api/leaderboards/streaks`, `/xp`, `/wins`, `/today_finishers?theme=`; `/api/achievements`; `/api/medals/catalog`; `/api/geo/countries`; `/api/geo/regions?country_code=ES` | public |
| GET | `/media/{file}` (avatars/banners, immutable cache) | public |

Quick manual test:

```bash
B=http://localhost:3000/api
TOKEN=$(curl -s -X POST $B/auth/register -H 'Content-Type: application/json' \
  -d '{"nickname":"demo_player","password":"password123","country_code":"FR"}' | jq -r .access_token)
curl -s $B/challenges/today | jq
ATTEMPT=$(curl -s -X POST $B/attempts -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"mode":"practice"}')
ID=$(echo "$ATTEMPT" | jq -r .attempt_id)
echo "$ATTEMPT" | jq '{current, target: .challenge.target.title}'
# the article html: race links are <a class="wr_link" data-wr_target="Title">
curl -s $B/attempts/$ID/article -H "Authorization: Bearer $TOKEN" | jq -r .html | grep -o 'data-wr_target="[^"]*"' | head
```

The easiest way to explore is Swagger UI at http://localhost:3000/api/docs: click "Authorize" and paste the token.

### Automated tests

```bash
# full end-to-end scenario against the running stack (needs bash, curl, jq)
bash src/scripts/e2e_smoke.sh                                         # through nginx (localhost:8080/api), incl. Wikipedia outage drill
BASE_URL=http://localhost:3000/api WITH_OUTAGE=0 bash src/scripts/e2e_smoke.sh   # through the gateway, without the outage drill
WITH_OUTBOX_DRILL=0 bash src/scripts/e2e_smoke.sh                     # skip the drill that stops/starts social_service
# needs bash, curl, jq, python3 and docker compose (oracle: short route read from game_db)

cd src/game_service && npm test        # jest: scoring, rules, idempotency, ownership
cd src/gateway && npm test             # jest + supertest e2e
cd src/web_client && npm test          # vitest
cd src/knowledge_service && pytest     # link extraction on real Parsoid fixtures, sanitiser/XSS, validate_link, BFS, generation, hints
cd src/social_service && pytest        # events/idempotency, streaks, XP, achievements, missions, uploads, follows, leaderboards
```

## 5. Wikidata candidate-pool import (manual run)

```bash
docker compose exec knowledge_service python -m app.importer.run_import     # with Compose running, from src/
cd knowledge_service && python -m app.importer.run_import                   # natively, venv active
```

A new candidate snapshot only replaces the old one if enough candidates were imported. Also available as `POST /internal/candidates/import` (private).

## 6. Known limitations

- Wikimedia throttles anonymous uncached requests (about 10 per 45 s). An article nobody has opened that day costs one request; while throttled, the move returns 503 and the attempt is left unchanged. Already-pinned articles always load.
- Hints need a working `DEEPSEEK_API_KEY`; without it (or on timeout, or when the LLM answer would spoil the route) the heuristic hint is used.
- Streaks count dailies played to the end (won or timed out); abandoned runs do not count. v2 accounts have no country until set in Settings. Avatars live on one Docker volume.
- The footer shows the pinned revision id, not a "last modified" date. The daily race switches at 00:00 UTC. Practice can draw a past daily pair.

## 7. Licensing and attribution

Article text and images come from English Wikipedia / Wikimedia Commons under CC BY-SA 4.0 (images: their own Commons licences); every race page links to the article's history and the licence. The candidate pool is derived from Wikidata (CC0). Country flags: flag-icons (MIT, `web_client/public/flags/countries/LICENSE`). Spanish region flags: Wikimedia Commons, per-file licence and author in `web_client/public/flags/regions/es/ATTRIBUTION.md` (the CC BY / BY-SA ones are credited on the site's `/credits` page). Medals are original pixel art. The MonoBook-style CSS, the WikiRun logo and the footer buttons are original; no Wikimedia logos, wordmarks or skin files are used, and WikiRun is not affiliated with the Wikimedia Foundation.
