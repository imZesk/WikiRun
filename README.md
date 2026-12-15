<div align="center">

<img src="src/web_client/public/images/wikirun_logo.svg" width="112" alt="WikiRun logo: a stopwatch rising out of an open book">

# WikiRun

**Race through real Wikipedia articles, one link at a time.**

You get a start article and a target. Click links inside the text to get there in under 5 minutes.
No back button, no search, just you and the encyclopedia.

[![Docker Compose](https://img.shields.io/badge/run_it_with-docker_compose-2496ED?style=flat-square&logo=docker&logoColor=white)](#-quick-start)
[![Course project](https://img.shields.io/badge/ADWD-2026%E2%80%9327-14b8a6?style=flat-square)](#about-the-project)
[![Content CC BY-SA 4.0](https://img.shields.io/badge/articles-CC_BY--SA_4.0-lightgrey?style=flat-square&logo=creativecommons&logoColor=white)](#licensing-and-attribution)
[![snake_case](https://img.shields.io/badge/naming-snake__case-555?style=flat-square)](#naming-convention-snake_case-everywhere)

![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=flat-square&logo=nestjs&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python_3.12-3776AB?style=flat-square&logo=python&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Wikidata](https://img.shields.io/badge/Wikidata-SPARQL-006699?style=flat-square&logo=wikidata&logoColor=white)
![DeepSeek](https://img.shields.io/badge/hints-DeepSeek-4D6BFE?style=flat-square)

[Quick start](#-quick-start) · [How it plays](#how-it-plays) · [Architecture](#architecture) · [API](#api) · [Tests](#tests) · [Docs for each service](#repository-layout)

<br>

<img src="presentation/screenshots/03_game_retro_window.png" width="860" alt="A daily race: the Germany article inside a retro browser window, racing to Rembrandt">

</div>

## How it plays

You open the race and land on a real English Wikipedia article: the whole page, with infobox, sections, tables and references. Somewhere out there is the target. You only move by clicking links inside the article text, and the timer runs from 300 seconds down.

| | |
|---|---|
| **Daily races** | Five themed races every UTC day: General, Video games, Pop culture, Science & nature, History & geography. One ranked try per theme, each with its own leaderboard. |
| **Practice** | Unlimited random races, unranked, with hints when you are stuck (written by an LLM if a DeepSeek key is set). |
| **Ranked 1v1** | Race another player on the same pair, live. You only see their click count and how close they are. Ranks are named after Wikipedia's article classes, from Stub to Featured. Nobody in the queue? WikiBot, an AI that picks real links, takes the match. |
| **Score** | `1000 - 50 × clicks - seconds` on a win. Giving up or running out of time scores 0. |
| **Fair play** | Every article is pinned to one revision per day, so everybody races on the exact same pages. After the run you see your route next to a short one found by WikiRun, and every race can be replayed. |

The race itself looks like Wikipedia around 2005, a MonoBook-style skin written from scratch and shown inside an old browser window. Everything around it is a modern site: profiles, medals, daily streaks, XP and levels, achievements, missions, follows, a feed and leaderboards.

<table>
  <tr>
    <td><img src="presentation/screenshots/00_landing.png" alt="Landing page"></td>
    <td><img src="presentation/screenshots/05_profile.png" alt="Player profile with medals, level, streak and a year heatmap"></td>
  </tr>
  <tr>
    <td><img src="presentation/screenshots/11_themes_home.png" alt="Home with the five daily themes"></td>
    <td><img src="presentation/screenshots/09_replay.png" alt="Replay of a finished race"></td>
  </tr>
</table>

### Arena ranks

<p>
<img src="src/web_client/public/images/ranks/rank_stub.svg" height="36" title="Stub" alt="Stub">
<img src="src/web_client/public/images/ranks/rank_start.svg" height="36" title="Start" alt="Start">
<img src="src/web_client/public/images/ranks/rank_c_class.svg" height="36" title="C-class" alt="C-class">
<img src="src/web_client/public/images/ranks/rank_b_class.svg" height="36" title="B-class" alt="B-class">
<img src="src/web_client/public/images/ranks/rank_good.svg" height="36" title="Good article" alt="Good article">
<img src="src/web_client/public/images/ranks/rank_a_class.svg" height="36" title="A-class" alt="A-class">
<img src="src/web_client/public/images/ranks/rank_featured.svg" height="36" title="Featured" alt="Featured">
</p>

Your hidden rating is Glicko-2 (start 1200, 5 placement matches). Visible ranks go Stub 0 · Start 400 · C-class 800 · B-class 1200 · Good article 1600 · A-class 2000 · Featured 2400, and the top 100 Featured players get a number. Matches against WikiBot count at half weight, at most 20 rated bot matches a day, and a bot win never lifts you into Good article or above.

## 🚀 Quick start

You only need Docker with Compose v2.

```bash
git clone https://github.com/imZesk/WikiRun.git && cd WikiRun
cp src/.env.example src/.env      # then fill in the secrets (see the note below)
docker compose -f src/compose.yaml up --build -d
```

The first build takes a few minutes. When `docker compose -f src/compose.yaml ps` shows the 6 containers as `healthy`:

| | |
|---|---|
| **Play** | http://localhost:8080 |
| REST API | http://localhost:3000/api (also at http://localhost:8080/api) |
| Swagger UI | http://localhost:3000/api/docs |
| Health | http://localhost:3000/api/health |

Stop it with `docker compose -f src/compose.yaml down`. Adding `-v` also deletes every account, race and uploaded image.

> [!IMPORTANT]
> `.env.example` ships with the secrets empty on purpose, and the stack refuses to start until you fill them in. Set `POSTGRES_PASSWORD` (and put the same value in the three `*_DB_URL` lines), then `JWT_SECRET` and `INTERNAL_API_TOKEN` with long random values, for example from `openssl rand -hex 32`.

On first start the knowledge service loads 764 Wikidata topics and 36 pre-verified race pairs, so you can play straight away. New candidates are imported every day at 03:15 UTC and tomorrow's races are generated at 22:30 UTC.

<details>
<summary><b>Demo data</b></summary>

<br>

The running stack has the account **marco / wikirun2026** and a few fictional players with some weeks of history: `ana_lopez` (Andalucía), `kenji_t` (Japan), `lea_martin` (France) and `sam_okafor` (Nigeria), all with password `demo_pass_2026`. The in-browser mock build (`npm run dev:mock` in `src/web_client`) has the same marco login and needs no backend.

</details>

<details>
<summary><b>Running each service without Docker</b></summary>

<br>

You need Node.js 22.13+, Python 3.12 and PostgreSQL 16. Database URLs fall back to `localhost` and the dev credentials below, but `JWT_SECRET` (32+ random characters) has to be exported in the shells of game_service and gateway.

**1. PostgreSQL** with `game_db`, `knowledge_db` and `social_db` (user `wikirun`, password `wikirun_dev_password`). Either run `src/postgres/init_databases.sql` on your own server or:

```bash
docker run -d --name wikirun_postgres -p 5432:5432 \
  -e POSTGRES_USER=wikirun -e POSTGRES_PASSWORD=wikirun_dev_password \
  -v "$PWD/src/postgres/init_databases.sql:/docker-entrypoint-initdb.d/01_init_databases.sql:ro" \
  postgres:16
```

**2. The services**, each in its own terminal:

```bash
# knowledge_service  -> http://localhost:8000/docs
cd src/knowledge_service && python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000

# social_service     -> http://localhost:8100/docs
cd src/social_service && python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && MEDIA_DIR=./media uvicorn app.main:app --reload --port 8100

# game_service       -> http://localhost:3001/docs   (runs its migrations on boot)
cd src/game_service && npm install && npm run start:dev

# gateway            -> http://localhost:3000/api/docs
cd src/gateway && npm install && npm run start:dev

# web_client         -> http://localhost:5173   (proxies /api to :3000)
cd src/web_client && npm install && npm run dev        # or npm run dev:mock, no backend
```

Production builds: `npm run build && npm start` in each Node service.

**Upgrading an old v2 volume:** the init script only runs on an empty volume, so create the new database once with `docker compose -f src/compose.yaml exec postgres psql -U wikirun -d postgres -c "CREATE DATABASE social_db"` and then `up --build -d`.

</details>

## Architecture

Five services and one PostgreSQL with a database per service. Only the web client and the gateway are reachable from outside, everything else lives on a private Docker network and talks with a shared internal token.

```mermaid
flowchart LR
    browser([Browser]) -->|":8080"| web_client["web_client<br/>nginx · React site + retro game"]
    web_client -->|"/api, /media"| gateway["gateway<br/>NestJS :3000"]
    gateway --> game_service["game_service<br/>NestJS + TypeORM :3001"]
    gateway -->|"social routes"| social_service["social_service<br/>FastAPI :8100"]
    game_service -->|"outbox events"| social_service
    game_service -->|"/internal/*"| knowledge_service["knowledge_service<br/>FastAPI :8000"]
    game_service --> game_db[(game_db)]
    social_service --> social_db[(social_db)]
    knowledge_service --> knowledge_db[(knowledge_db)]
    knowledge_service --> wikipedia[(en.wikipedia.org)]
    knowledge_service --> wikidata[(Wikidata SPARQL)]
    knowledge_service -.->|"hints, WikiBot"| deepseek[(DeepSeek)]
```

| service | built with | port | what it does |
|---|---|---|---|
| `web_client` | React 19, TypeScript, Tailwind v4, Koala UI, TanStack Query, nginx | 8080 | The site and the retro race window (a second Vite entry in a same-origin iframe). nginx serves both and proxies `/api` and `/media`. |
| `gateway` | NestJS | 3000 | The only public API. CORS, helmet, rate limits, JWT pre-check, routes to game and social, multipart uploads, Swagger. |
| `game_service` | NestJS, TypeORM | 3001 · private | Accounts, daily and practice races, moves, scoring, leaderboards, replays and the ranked arena. Owns `game_db`. |
| `knowledge_service` | FastAPI, SQLAlchemy, lxml + nh3 | 8000 · private | Fetches and sanitises Wikipedia articles, pins revisions, validates moves, generates races with a bidirectional BFS, imports topics from Wikidata, hints and WikiBot moves. Owns `knowledge_db`. |
| `social_service` | FastAPI, SQLAlchemy, Pillow | 8100 · private | Profiles, medals, streaks, XP, achievements, missions, follows, feed, leaderboards, avatar and banner uploads. Owns `social_db`. |
| `postgres` | PostgreSQL 16 | 5432 · private | Three databases on one persistent volume. |

<details>
<summary><b>How game and social stay in sync (outbox pattern)</b></summary>

<br>

game_service never calls social_service in the middle of a request. When an account is created or a race ends, the change and a row in `outbox_event` are committed in **one transaction**. A background dispatcher sends those events in order to `social_service /internal/events`, marks them delivered on a 2xx and retries errors with exponential backoff (±20 % jitter, capped at 5 min). social_service records each `event_id` in `processed_event` in the same transaction as its effects, so a repeated event does nothing.

Event types: `user_registered`, `attempt_finished` and the arena match events. If social_service is down, races keep working and the stats catch up when it comes back. The e2e script tests exactly that. Events that keep getting a 4xx are parked as dead letters after 10 tries and counted in `GET /internal/outbox/stats`.

</details>

<details>
<summary><b>Security notes</b></summary>

<br>

- Passwords hashed with bcrypt, JWT (HS256) checked by both the gateway and game_service. The gateway sets `X-User-Id` only after verifying the token and strips any copy sent by the client.
- Services refuse to start with default secrets. Internal routes need `X-Internal-Token`.
- Wikipedia HTML goes through an nh3 allowlist (no scripts, no `position`, `url()` or `expression()` in inline styles). nginx sends a strict CSP (`script-src 'self'`).
- Uploads are checked by magic bytes, fully decoded, stripped of EXIF, cropped and re-encoded to WebP. Size limit 3 MB.
- The race window and the site talk through a tagged, origin-checked `postMessage` bridge.

</details>

## API

All JSON is snake_case. Errors look like `{status_code, error, message}`. Protected routes need `Authorization: Bearer <access_token>`. The easiest way to try it is Swagger UI: register, click **Authorize** and paste the token.

<details>
<summary><b>Game routes</b></summary>

<br>

| method | path | auth |
|---|---|---|
| POST | `/api/auth/register` `{nickname, password, country_code, region_code?}` | public. `region_code` only for Spain: one of the 17 autonomous communities, Ceuta (`ES-CE`) or Melilla (`ES-ML`) |
| POST | `/api/auth/login` `{nickname, password}` | public |
| GET | `/api/auth/me` | bearer |
| GET | `/api/themes` | public, the five themes in display order |
| GET | `/api/challenges/today?theme=` | public (adds `already_played` when logged in) |
| GET | `/api/challenges/today/all` | optional, one item per theme with your status |
| POST | `/api/attempts` `{mode: "daily" \| "practice", theme?}` | bearer. One ranked daily per theme and day (409 if already played) |
| GET | `/api/attempts/{attempt_id}` and `/article` | bearer, owner only |
| POST | `/api/attempts/{attempt_id}/moves` `{to_title, request_id, expected_version}` | bearer, idempotent by `request_id` (409 stale, 422 not a link, 410 finished, 503 Wikipedia unreachable) |
| POST | `/api/attempts/{attempt_id}/abandon` | bearer |
| GET | `/api/attempts/{attempt_id}/result` | bearer, finished attempts |
| POST | `/api/attempts/{attempt_id}/hint` | bearer, practice only |
| GET | `/api/leaderboard?challenge_id=&theme=&limit=` | public |
| GET | `/api/replays/{attempt_id}` and `/article?title=` | optional. **Spoiler rule:** today's daily of a theme is only visible to its owner and to players who already finished that theme today |
| GET | `/api/users/me/attempts` | bearer |
| GET | `/api/health` | public |

</details>

<details>
<summary><b>Arena routes</b></summary>

<br>

| method | path | auth |
|---|---|---|
| POST, GET | `/api/arena/queue` | bearer: join the queue, poll it |
| POST | `/api/arena/queue/bot` | bearer: accept WikiBot after 20 s of waiting |
| GET | `/api/arena/me`, `/api/arena/players/{nickname}` | bearer / public: rating, rank, placement left |
| GET | `/api/arena/leaderboard`, `/api/arena/history` | public / bearer |
| GET | `/api/arena/matches/{match_id}` | bearer: live state (opponent clicks and proximity only) |
| POST | `/api/arena/matches/{match_id}/forfeit` | bearer |
| GET | `/api/arena/matches/{match_id}/replay` | side-by-side replay once the match is over |

</details>

<details>
<summary><b>Social routes</b></summary>

<br>

`optional` works logged out and adds `is_following` / `is_friend` when logged in.

| method | path | auth |
|---|---|---|
| GET | `/api/profiles/{nickname}` (+ `/achievements`, `/activity`, `/heatmap`, `/followers`, `/following`, `/attempts`) | optional |
| GET, PATCH | `/api/me/profile` | bearer |
| POST, DELETE | `/api/me/avatar`, `/api/me/banner` (multipart `file`, JPEG/PNG/WebP/GIF ≤ 3 MB) | bearer |
| GET, POST | `/api/me/missions`, `/api/me/missions/{mission_id}/claim` | bearer |
| GET | `/api/me/rewards/{attempt_id}` | bearer |
| POST, DELETE | `/api/follows/{nickname}` | bearer |
| GET | `/api/feed` | bearer |
| GET | `/api/players?query=&country_code=&sort=xp\|streak\|recent` | optional |
| GET | `/api/leaderboards/streaks`, `/xp`, `/wins`, `/today_finishers?theme=` | public |
| GET | `/api/achievements`, `/api/medals/catalog`, `/api/geo/countries`, `/api/geo/regions?country_code=ES` | public |
| GET | `/media/{file}` (avatars and banners, cached forever) | public |

A **streak** counts consecutive UTC days with a finished daily. **XP:** daily finished +50, daily won +100 + score/10, practice won +25, plus achievements and claimed missions. `level = floor(sqrt(xp / 100)) + 1`.

</details>

<details>
<summary><b>Try it with curl</b></summary>

<br>

```bash
B=http://localhost:3000/api

TOKEN=$(curl -s -X POST $B/auth/register -H 'Content-Type: application/json' \
  -d '{"nickname":"demo_player","password":"password123","country_code":"ES","region_code":"ES-CE"}' | jq -r .access_token)

curl -s $B/challenges/today | jq '{utc_date, start: .start.title, target: .target.title}'

# start a practice race and list a few links you can click
ID=$(curl -s -X POST $B/attempts -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"mode":"practice"}' | jq -r .attempt_id)
curl -s $B/attempts/$ID/article -H "Authorization: Bearer $TOKEN" \
  | jq -r .html | grep -o 'data-wr_target="[^"]*"' | head

# click one (request_id makes the move safe to retry)
curl -s -X POST $B/attempts/$ID/moves -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"to_title\":\"SOME_TITLE_FROM_ABOVE\",\"request_id\":\"$(uuidgen | tr A-Z a-z)\",\"expected_version\":0}" \
  | jq '{status, hops, current: .current.title}'

curl -s -X POST $B/attempts/$ID/hint -H "Authorization: Bearer $TOKEN" | jq
curl -s "$B/leaderboard?limit=5" | jq
```

</details>

## Configuration

Everything is listed in [`src/.env.example`](src/.env.example) with comments. The ones you will actually touch:

| variable | what for |
|---|---|
| `JWT_SECRET`, `INTERNAL_API_TOKEN` | required, long random values (shared by the services) |
| `DEEPSEEK_API_KEY` | optional. LLM hints and WikiBot. Without it, hints and bot moves use a heuristic |
| `CORS_ORIGINS` | comma-separated list in production (empty means any origin) |
| `RATE_LIMIT_PER_MINUTE`, `AUTH_RATE_LIMIT_PER_MINUTE` | per-IP limits at the gateway (600 and 10 in compose) |
| `IMPORT_CRON_HOUR`, `IMPORT_CRON_MINUTE` | when the Wikidata import runs (UTC) |

Each service README has the full list for that service.

<details>
<summary><b>Running the Wikidata import by hand</b></summary>

<br>

The importer picks items with an English Wikipedia article and at least 50 sitelinks from a list of categories (countries, cities, people, films, video games, bands, novels, animals, scientific concepts, sports, inventions, companies, landmarks). Start and target always come from two different categories.

```bash
docker compose -f src/compose.yaml exec knowledge_service python -m app.importer.run_import
# regenerate the verified pairs (slow on purpose: it respects Wikimedia's rate limit)
docker compose -f src/compose.yaml exec knowledge_service python -m app.tools.generate_verified_pairs
```

</details>

## Tests

```bash
cd src/game_service      && npm test     # jest: scoring, rules, idempotency, ownership, Glicko-2, arena
cd src/gateway           && npm test     # jest + supertest
cd src/web_client        && npm test     # vitest + Testing Library
cd src/knowledge_service && pytest       # real Parsoid fixtures, sanitiser and XSS, BFS, generation, hints
cd src/social_service    && pytest       # events, streaks across midnight, XP, missions, uploads, follows
```

And one end-to-end script that plays the whole running stack through the public API:

```bash
bash src/scripts/e2e_smoke.sh                                                    # through nginx
BASE_URL=http://localhost:3000/api WITH_OUTAGE=0 bash src/scripts/e2e_smoke.sh   # straight to the gateway
```

<details>
<summary><b>What the e2e script checks</b></summary>

<br>

It registers fresh players and wins today's race by following the stored short route, checking every step is a real link in the rendered article. Along the way: the score formula, idempotent retries, the 409/410/422 errors, ownership, giving up, practice with a hint, leaderboards, a **Wikipedia outage drill** (pinned articles still load, uncached ones give a clean 503), the registration rules for countries and Spanish regions, streak, XP, achievements and a mission claimed exactly once, medals, a real avatar re-encoded to WebP and fake or oversized files rejected, follows and feed, every leaderboard, **replays and the spoiler rule**, the **arena** (one open match per user, fair arrivals, no contest, bot limits) and an **outbox drill** that stops social_service, finishes a race and checks the event arrives exactly once when it is back.

Needs bash, curl, jq, python3 and docker compose. It honours `Retry-After` from the login limit, so a full run takes a few minutes. It creates `e2e_*` accounts each time.

</details>

## Repository layout

```
WikiRun/
├── presentation/           final deck (pptx + pdf), screenshots and the deck generator
└── src/
    ├── compose.yaml        the whole stack
    ├── .env.example
    ├── web_client/         React site + retro race window, served by nginx
    ├── gateway/            public NestJS API
    ├── game_service/       NestJS + TypeORM: races, scoring, arena
    ├── knowledge_service/  FastAPI: Wikipedia, Wikidata, race generation, hints
    ├── social_service/     FastAPI: profiles, medals, streaks, missions, media
    ├── postgres/           init script for the three databases
    └── scripts/            e2e_smoke.sh
```

Every service folder has its own README with its variables, endpoints and tests. [`src/README.md`](src/README.md) is a shorter install guide.

## Naming convention: snake_case everywhere

As a project requirement, everything we name is snake_case: folders, files, variables, functions and hooks (`use_profile`), props, classes, types, tables and columns, JSON fields, URL segments (`/api/attempts/{attempt_id}/moves`) and CSS classes. Environment variables are UPPER_SNAKE_CASE. ESLint and tsconfig are set up so this passes lint.

<details>
<summary><b>The exceptions (all imposed by tools or standards)</b></summary>

<br>

1. **React component identifiers** are PascalCase (`function ProfilePage()`), because JSX treats lowercase tags as HTML. Their files stay snake_case.
2. **Koala UI vendor files** keep their upstream names so `koalaui update` keeps working: `web_client/src/components/ui/**`, `web_client/src/lib/*`, `components/theme-provider.tsx`, `koala.json`, `koala.css`.
3. **Tool and framework names:** `Dockerfile`, `README.md`, `compose.yaml`, `package.json`, `vite.config.ts`, script names like `start:dev`, framework APIs and decorators, TypeORM migration class names.
4. **HTTP headers:** `Authorization`, `Content-Type`, `Retry-After`, `X-User-Id`, `X-Internal-Token`.

</details>

## Known limitations

- Wikimedia throttles anonymous clients that miss its cache (roughly 10 uncached requests per 45 s). While throttled, new articles return 503 with a retry link and the race is not changed. Cached and pinned articles always work.
- Hints and WikiBot depend on a paid API. Without a key, or if it takes longer than 8 s, a heuristic is used instead.
- English Wikipedia only.
- Tokens live in `localStorage`, with no refresh or revocation.
- Avatars and banners sit on one Docker volume. A multi-host setup would move them to object storage. There is no moderation beyond the format checks.
- Practice draws from the verified pool, which includes past dailies, so a practice race can repeat an old daily.
- The daily changes at 00:00 UTC, so an e2e run that crosses midnight can fail.

<details>
<summary><b>Deployment</b></summary>

<br>

- **One VM:** Docker Compose behind Caddy or Traefik with automatic HTTPS in front of `web_client:8080`. Publish only 443, bind 3000 to `127.0.0.1`, set strong secrets and `CORS_ORIGINS`, and back up `postgres_data` and `social_media` every day.
- **Cloud:** build the five images in CI, run the four backend services as containers (Cloud Run, Azure Container Apps or ECS Fargate) with only the gateway public, use managed PostgreSQL with one database and role per service, keep secrets in the provider's secret manager and move media to object storage behind the same `/media/{file}` route.
- Every service logs structured JSON and has a health endpoint, ready for restarts and uptime checks.

</details>

## About the project

WikiRun is a personal project for **Advanced Development for the Web of Data** (2026–27), final submission.

The first version was a puzzle about Wikidata relations answered from a table of links. People who tried it said it had to feel *exactly* like Wikipedia, so v2 shows the real articles and you thread through them, with Wikidata still choosing the topics. v3 added the social layer, then came daily themes and the ranked arena.

## Licensing and attribution

- Article text and images come from **English Wikipedia** and Wikimedia Commons, by their contributors, under **CC BY-SA 4.0** (images keep their own Commons licences). Every race page credits the article with links to its history and the licence, plus the pinned revision.
- The topic pool comes from Wikidata (CC0).
- Country flags: [flag-icons](https://github.com/lipis/flag-icons) (MIT). Spanish regional flags: Wikimedia Commons, credited one by one in `flags/regions/es/ATTRIBUTION.md` and on the site's Credits page.
- The MonoBook-*style* skin, the WikiRun logo, the medals, the rank badges and the footer buttons are original work. Fonts are Instrument Serif and DM Sans (SIL OFL), self-hosted. The UI uses Koala UI (licensed component source).
- Requests to Wikimedia send a descriptive User-Agent and everything is cached to keep the load low.

<sub>WikiRun is an independent student project. It is not affiliated with or endorsed by the Wikimedia Foundation. "Wikipedia" is a trademark of the Wikimedia Foundation, and no Wikimedia logos or skin files are used as branding.</sub>
