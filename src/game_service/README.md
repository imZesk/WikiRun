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
`max(0, 1000 - 50*hops - floor(elapsed_seconds))`, otherwise 0. Five themed dailies per UTC date (`general`, `video_games`,
`pop_culture`, `science_nature`, `history_geography`; catalog in `src/themes/themes.ts`), one ranked attempt per account and
theme; practice is unlimited
and may ask for hints. Articles are pinned per UTC date: the challenge's `utc_date` for daily, the attempt's start date for practice.

## Routes (served with or without the `/api` prefix)
| method | path | notes |
| --- | --- | --- |
| POST | /auth/register `{nickname, password, country_code, region_code?}` | 201 + JWT; emits `user_registered` |
| POST | /auth/login `{nickname, password}` · GET /auth/me | `me` also returns `country_code`, `region_code` |
| GET | /themes | `{items: [{theme, label, description}]}` (static catalog, display order) |
| GET | /challenges/today?theme= | start/target cards (summary), `theme`, `theme_label`, `already_played`, `attempt_id`; default general, 400 unknown theme |
| GET | /challenges/today/all | token optional: `{utc_date, items}` one per theme (today shape + `my_status`, `my_attempt_id`, `finishers_count`); missing dailies are created concurrently (one in-flight generation per date+theme); a failed/timed-out live generation falls back to the theme's verified pairs |
| POST | /attempts `{mode, theme?}` | 201 attempt_state (with `theme`, `theme_label`); daily 409 if that theme's daily was already played; practice + theme = random verified pair of the theme |
| GET | /attempts/{id} | attempt_state (lazy expiry) |
| GET | /attempts/{id}/article | current article HTML from knowledge_service (owner only, 410 when finished) |
| POST | /attempts/{id}/moves `{to_title, request_id, expected_version}` | 422 not a link, 409 version, 410 finished, 503 knowledge down (nothing applied) |
| POST | /attempts/{id}/abandon | give up |
| GET | /attempts/{id}/result | route vs the short route stored with the challenge |
| POST | /attempts/{id}/hint | practice only (403 daily) |
| GET | /leaderboard?challenge_id=&theme=&limit= · /users/me/attempts · /health | leaderboard: today's daily of `theme` unless `challenge_id`; rows include `attempt_id`; history items carry `theme`, `theme_label` |
| GET | /replays/{id} | public (token optional): finished attempt with `player`, `steps[{sequence, from_title, to_title, display_title, offset_ms}]`, `shortest_route`; 404 while active (lazy expiry applies); `theme`, `theme_label`; 403 for a daily of today of theme T unless the viewer owns it or already finished their own today's daily of theme T |
| GET | /replays/{id}/article?title= | pinned sanitised article of the start or a clicked title of that attempt (404 otherwise), same spoiler rule |
| GET | /internal/events?after_seq=&limit= | private: replay of every domain event in `seq` order (social_service backfill) |
| GET | /internal/outbox/stats | private: pending events, the oldest pending timestamp and `dead_letters` (events parked after `OUTBOX_MAX_PERMANENT_ATTEMPTS` permanent 4xx rejections; re-queue with `UPDATE outbox_event SET next_attempt_at = now() WHERE ...`) |

The gateway never routes `/internal/*`. When `INTERNAL_API_TOKEN` is set, both internal routes require `X-Internal-Token`.

## Arena (1v1 ranked + WikiBot), `src/arena`
| method | path | notes |
| --- | --- | --- |
| POST/GET/DELETE | /arena/queue | join `{theme?}` / poll (runs pairing) / leave; `arena_queue_state`; already in a match = `matched` + `match_id` |
| POST | /arena/queue/bot `{theme?}` | AI match now (leaves the queue) -> `arena_match_state`; already in a match (or one being created) = that match |
| GET | /arena/matches/{id} | participants only (404 otherwise); the poll is the heartbeat |
| POST | /arena/matches/{id}/forfeit | loss for the caller; during the countdown or before anybody clicked: no contest (`reason 'cancelled'`, unrated) |
| GET | /arena/matches/{id}/replay | public, finished only (409 while playing): both lanes, `offset_ms` from `starts_at`, WikiBot `reason` |
| GET | /arena/me · /arena/players/{nickname} · /arena/leaderboard?limit= · /arena/history?nickname=&limit= | rank cards (public except me), placed players by display rating, finished matches (token optional) |

- **Duel attempts:** each human races with a normal attempt (`mode 'duel'`, `started_at = starts_at`, challenge `mode 'duel'`),
  so article loading and moves use `/attempts/{id}/...` and the same `validate_link`. Moves before `starts_at` -> 409; hints -> 403.
  Duel attempts never emit `attempt_finished` (social streaks/stats/missions untouched), never appear in `/users/me/attempts` or daily leaderboards.
  `attempts_service` tells the arena about committed duel moves/abandons through `duel_hooks` (no module cycle).
- **WikiBot** has no account: its clicks are in `arena_bot_move (match_id, seq, from_title, to_title, reason, source, accepted_at)`,
  played by `arena_bot_runner` (one timer per open bot match, think time 5-14 s by skill x `ARENA_BOT_THINK_SCALE`; open bot
  matches are re-scheduled from the database on start-up and every 10 s, so restarts resume them). Each click is validated with `validate_link`.
- **Lifecycle:** `countdown` (5 s) -> `live` (300 s) -> `finished`. A 1 s loop (`ARENA_LOOP_ENABLED`) and every match read apply: time end
  (better proximity, then fewer clicks, else draw; see below for both far), 30 s without heartbeat while live = forfeit, pairing every 2 s
  (window 150 + 25/s waited, oldest first). Finishing locks the match row, closes the attempts, updates Glicko-2 (`src/arena/glicko2.ts`;
  bot opponent = player rating + offset, rd 60, half rating weight) and writes one `arena_match_finished` outbox event per human:
  `{match_id, user_id, nickname, opponent_kind, opponent_user_id, opponent_nickname, result, reason, rated, delta, display_before, display_after, rank_id, rank_before_id, placement_left, clicks, finished_at}`.
- **Integrity:** one unfinished match per user, enforced by `arena_open_seat (user_id PK, match_id)` (inserted with the match,
  deleted when it is settled; a concurrent second creation fails on the key and returns the existing match). Pairing asks
  knowledge_service for the pair first and only then, in one transaction, re-checks both queue entries under lock, takes them and
  writes the match (polls never see a gap). Pairing runs beside the 1 s lifecycle loop, never inside it. Summaries are cached on
  the match row (`start_summary`/`target_summary`); polls wait at most 1.5 s for a missing one. Heartbeats are counted from
  `max(last_seen_at, process start)`. The loop also repairs failed duel hooks (won attempt -> arrival, abandoned -> forfeit).
  Simultaneous arrivals go to the earlier real arrival (move `accepted_at` / WikiBot click time); the later attempt becomes `lost`.
  A move resets the mover's proximity to `far` until it is measured again; at time end both `far` is a draw unless exactly one
  player never clicked (that one loses). Pairs equal to today's (or a future) daily are never used in the arena or practice.
- **Unrated matches** (`arena_match.rated = false`, `rated: false` in the state, result and history, delta 0, ratings untouched):
  a no contest (forfeit during the countdown or a match that ended before anybody clicked: `reason 'cancelled'`, draw for both,
  no outbox event, not in `recent`), and WikiBot matches beyond 20 rated ones per user per UTC day (still played and reported,
  `rated: false` in the event). Once placed, a WikiBot win never lifts the display rating to 1600 (Good article) or above
  (`BOT_WIN_DISPLAY_CAP = 1599`); only wins against people do.
- Player cards (display name, avatar, accent, country) come from social_service `GET /internal/players/cards` (1 min cache; falls back to nickname + registration country).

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
| `attempt_finished` | an attempt leaves `active`: win, abandon, or expiry | `{attempt_id, user_id, nickname, mode, status, score, hops, elapsed_ms, hints_used, utc_date, start_title, target_title, route_titles, finished_at, shortest_hops, theme, theme_label}` |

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
`game_db` volume in that case. `social_layer_1796169600000` (v3) upgrades a v2 database in place. `themed_dailies_1796256000000` adds
`challenge.theme varchar(32) NOT NULL DEFAULT 'general'` (existing challenges become general) and replaces the unique daily
index by `uq_challenge_daily_utc_date_theme (utc_date, theme) WHERE mode = 'daily'`; ranked attempts stay unique per
(user, challenge), i.e. per (user, utc_date, theme). It adds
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
| JWT_SECRET | required, >= 32 random chars (`openssl rand -hex 32`) |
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
