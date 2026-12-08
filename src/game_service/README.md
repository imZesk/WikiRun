# game_service

NestJS 12 + TypeORM + PostgreSQL (`game_db`). Private service on port 3001, reached through the gateway at `/api`.
It handles accounts (bcrypt, JWT HS256, "where are you from"), daily and practice races, attempts, moves, scoring, the
leaderboard and history, and publishes domain events to social_service through a transactional outbox.

```mermaid
flowchart LR
    gateway["gateway :3000"] --> game_service["game_service :3001"]
    game_service --> game_db[("game_db<br/>app_user · challenge · attempt · move · outbox_event")]
    game_service -->|"articles, validate_link, generate_challenge, hint"| knowledge_service["knowledge_service :8000"]
    game_service -->|"POST /internal/events (outbox dispatcher)"| social_service["social_service :8100"]
    knowledge_service --> ext[(Wikipedia · Wikidata · DeepSeek)]
```

## Game rules (rules_version 2)
A race starts on a real English Wikipedia article and the player reaches the target by clicking links inside the
rendered article. No hop limit, 300 s, revisits allowed (each accepted click is one hop), give up = `abandoned`.
Win when the canonical title (redirects resolved by knowledge_service) equals the target. Score on win:
`max(0, 1000 - 50*hops - floor(elapsed_seconds))`, otherwise 0. One ranked daily attempt per account; practice is unlimited
and may ask for hints. Articles are pinned per UTC date: the challenge's `utc_date` for daily, the attempt's start date for practice.

## Routes (served with or without the `/api` prefix)
| method | path | notes |
| --- | --- | --- |
| POST | /auth/register `{nickname, password, country_code, region_code?}` | 201 + JWT; emits `user_registered` |
| POST | /auth/login `{nickname, password}` · GET /auth/me | `me` also returns `country_code`, `region_code` |
| GET | /challenges/today | start/target cards (summary), `already_played` |
| POST | /attempts `{mode}` | 201 attempt_state, daily 409 if already played |
| GET | /attempts/{id} | attempt_state (lazy expiry) |
| GET | /attempts/{id}/article | current article HTML from knowledge_service (owner only, 410 when finished) |
| POST | /attempts/{id}/moves `{to_title, request_id, expected_version}` | 422 not a link, 409 version, 410 finished, 503 knowledge down (nothing applied) |
| POST | /attempts/{id}/abandon | give up |
| GET | /attempts/{id}/result | route vs the short route stored with the challenge |
| POST | /attempts/{id}/hint | practice only (403 daily) |
| GET | /leaderboard?challenge_id=&limit= · /users/me/attempts · /health | leaderboard rows include `attempt_id` |
| GET | /replays/{id} | public (token optional): finished attempt with `player`, `steps[{sequence, from_title, to_title, display_title, offset_ms}]`, `shortest_route`; 404 while active (lazy expiry applies); 403 for a daily of today unless the viewer owns it or already finished their own daily today |
| GET | /replays/{id}/article?title= | pinned sanitised article of the start or a clicked title of that attempt (404 otherwise), same spoiler rule |
| GET | /internal/events?after_seq=&limit= | private: replay of every domain event in `seq` order (social_service backfill) |
| GET | /internal/outbox/stats | private: pending events, the oldest pending timestamp and `dead_letters` (events parked after `OUTBOX_MAX_PERMANENT_ATTEMPTS` permanent 4xx rejections; re-queue with `UPDATE outbox_event SET next_attempt_at = now() WHERE ...`) |

The gateway never routes `/internal/*`. When `INTERNAL_API_TOKEN` is set, both internal routes require `X-Internal-Token`.

## Registration: where are you from
`country_code` is required and must be an ISO 3166-1 alpha-2 code: the 249 officially assigned codes, plus `XK` (Kosovo,
user-assigned but in common use and shipped by flag-icons). Input is trimmed and upper-cased. `region_code` is required
when `country_code` is `ES` and must be one of the 17 autonomous communities or 2 autonomous cities in ISO 3166-2:ES form
(`ES-AN, ES-AR, ES-AS, ES-IB, ES-CN, ES-CB, ES-CL, ES-CM, ES-CT, ES-EX, ES-GA, ES-MD, ES-MC, ES-NC, ES-PV, ES-RI, ES-VC, ES-CE, ES-ML`).
For any other country it must be null or absent. Errors are 400 in the usual envelope. Lists: `src/geo/geo_codes.ts`.
Both values are stored on `app_user`. Later changes go to social_service (`PATCH /api/me/profile`); game_service keeps the
value given at registration.

## Domain events (transactional outbox)
State changes and their events commit in the same transaction, in `outbox_event(event_id uuid, seq bigserial, event_type,
payload jsonb, occurred_at, created_at, delivered_at, attempts, next_attempt_at, last_error)`.

| event | written when | payload |
| --- | --- | --- |
| `user_registered` | `POST /auth/register` | `{user_id, nickname, country_code, region_code, registered_at}` |
| `attempt_finished` | an attempt leaves `active`: win, abandon, or expiry | `{attempt_id, user_id, nickname, mode, status, score, hops, elapsed_ms, hints_used, utc_date, start_title, target_title, route_titles, finished_at, shortest_hops}` |

`shortest_hops` is an extension to the minimal contract; social_service uses it for `one_shot`. Expiry happens lazily on
every path. Inside move and abandon transactions it goes through `tx.insert_outbox_event`. On reads (`expire_attempt`) and
before the leaderboard or history (`expire_overdue`), one data-modifying CTE runs the `UPDATE attempt` and the
`INSERT INTO outbox_event`. Either way every finished attempt produces exactly one event. `hints_used` goes up by one on
`attempt` each time a practice hint is actually served.

**Dispatcher** (`src/outbox/outbox_dispatcher.ts`) runs a round every `OUTBOX_POLL_INTERVAL_MS`, and immediately after a
commit that wrote events (`nudge()`).
- **Claiming:** it claims due rows in `seq` order with `FOR UPDATE SKIP LOCKED` and a lease, which makes several replicas
  safe. Each row is sent as `POST {SOCIAL_SERVICE_URL}/internal/events` with body `{event_id, event_type, occurred_at, payload}`.
- **Success:** a 2xx or 409 answer marks the row `delivered_at`.
- **Transient failures** (network, timeout, 5xx, 408, 429): the row is retried after an exponential backoff of
  `OUTBOX_BASE_BACKOFF_MS * 2^attempts`, with ±20 % jitter and capped at `OUTBOX_MAX_BACKOFF_MS`. The round stops and the
  rest of the batch is rescheduled to the same time, so order is kept.
- **Other 4xx answers:** the dispatcher backs off that one event and continues with the next ones. After `OUTBOX_MAX_PERMANENT_ATTEMPTS`
  such rejections the event is parked as a dead letter (never claimed again, counted as `dead_letters` in `/internal/outbox/stats`).
- **Guarantee:** delivery is at-least-once. social_service de-duplicates by `event_id`.

**Backfill:** the v3 migration enqueues `user_registered` for every existing account and then `attempt_finished` for every
finished attempt, so a fresh `social_db` catches up with the v2 data automatically. `GET /internal/events` can replay
everything again at any time.

## Run natively
Requires Node.js 22.13+, a PostgreSQL `game_db` database and a running knowledge_service.

```bash
npm install
npm run start:dev        # or: npm run build && npm start
npm test                 # jest unit tests + HTTP smoke test (ESM mode)
npm run lint             # eslint with the snake_case naming rule
```

Migrations: `initial_schema_1796083200000` creates the v2 schema. It does not upgrade a v1 database, so reset the
`game_db` volume in that case. `social_layer_1796169600000` (v3) upgrades a v2 database in place. It adds
`app_user.country_code` and `app_user.region_code` (NULL for accounts created before v3; a CHECK constraint allows a region
only when the country is `ES`), `attempt.hints_used` and the `outbox_event` table, and it runs the backfill described above.
Migrations run automatically at boot (`RUN_MIGRATIONS=false` turns this off; `npm run migration:run` runs them after a build).
OpenAPI docs: http://localhost:3001/docs. Health: http://localhost:3001/health.

## Environment
| variable | default |
| --- | --- |
| PORT | 3001 |
| GAME_DB_URL | postgresql://wikirun:wikirun_dev_password@localhost:5432/game_db |
| KNOWLEDGE_SERVICE_URL | http://localhost:8000 |
| KNOWLEDGE_TIMEOUT_MS | 4000 (fast calls: health) |
| KNOWLEDGE_ARTICLE_TIMEOUT_MS | 20000 (article, summary, validate_link, hint) |
| KNOWLEDGE_GENERATE_TIMEOUT_MS | 60000 (challenge generation, BFS against Wikipedia) |
| WIKI_LANG | en |
| JWT_SECRET | change_me_to_a_long_random_secret |
| JWT_EXPIRES_IN | 7d |
| BCRYPT_ROUNDS | 10 |
| LOG_LEVEL | info |
| SOCIAL_SERVICE_URL | http://localhost:8100 |
| INTERNAL_API_TOKEN | empty (when set: sent as `X-Internal-Token`, required on `/internal/*`) |
| SOCIAL_EVENTS_TIMEOUT_MS | 5000 |
| OUTBOX_ENABLED | true |
| OUTBOX_POLL_INTERVAL_MS | 1000 |
| OUTBOX_BATCH_SIZE | 50 |
| OUTBOX_BASE_BACKOFF_MS | 1000 |
| OUTBOX_MAX_BACKOFF_MS | 300000 |
| OUTBOX_MAX_PERMANENT_ATTEMPTS | 10 (after this many permanent 4xx rejections an event is parked as a dead letter: `next_attempt_at = infinity`, kept with its `last_error`) |

## How a move is committed
`POST /attempts/{id}/moves` locks the attempt row, checks owner, status, lazy expiry and `expected_version`, returns the stored result when the `request_id` was already applied, asks knowledge_service `validate_link` (pin date as above) and only then inserts the `move`, bumps `version`/`hops` and checks for the win, all in one transaction. If knowledge_service or Wikipedia is unavailable the transaction rolls back and the client gets 503 with the attempt unchanged.

Routes are served without a prefix (`/auth/login`, `/attempts/...`). A leading `/api` is also accepted, so the gateway can forward paths with or without it.
