# social_service

Private FastAPI service (Python 3.12, SQLAlchemy 2, PostgreSQL `social_db`, port **8100**) that owns the social layer of WikiRun v3:
profiles, follows, stats, streaks, XP/levels, achievements, missions, medals, activity feed, leaderboards, geo lists and media (avatars/banners).
It is never exposed publicly: the gateway verifies the JWT and proxies `/api/...` and `/media/...` here.

## Gateway contract (read this first)

### Path mapping
Every public route is a 1:1 mirror: **`/api/<path>` -> `http://social_service:8100/internal/<path>`** (same method, query string and body).
Media: **`GET /media/{file}` -> `GET /internal/media/{file}`**.

| public (gateway) | internal (social_service) | auth |
|---|---|---|
| GET /api/profiles/{nickname} | GET /internal/profiles/{nickname} | optional |
| GET /api/profiles/{nickname}/achievements, /activity, /heatmap, /followers, /following, /attempts | same under /internal | optional |
| GET /api/me/profile, PATCH /api/me/profile | /internal/me/profile | required |
| POST /api/me/avatar, POST /api/me/banner (multipart field `file`, <= 3 MB) | /internal/me/avatar, /internal/me/banner | required |
| DELETE /api/me/avatar, DELETE /api/me/banner | same under /internal | required |
| GET /api/me/missions, POST /api/me/missions/{mission_id}/claim | same under /internal | required |
| GET /api/achievements, GET /api/medals/catalog | same under /internal | optional |
| POST /api/follows/{nickname}, DELETE /api/follows/{nickname} | same under /internal | required |
| GET /api/feed | /internal/feed | required |
| GET /api/players?query=&country_code=&sort=xp\|streak\|recent&page=&page_size= | /internal/players | optional |
| GET /api/leaderboards/streaks, /xp, /wins, /today_finishers?theme= | same under /internal | optional |
| GET /api/geo/countries, GET /api/geo/regions?country_code=ES | same under /internal | none |
| GET /media/{file} | GET /internal/media/{file} | none |

Not proxied publicly: `POST /internal/events` (game_service outbox dispatcher), `GET /internal/players/cards` (game_service arena
cards), `/internal/admin/*`, `/internal/health`.

### Headers the gateway sets
- **`X-User-Id`**: the caller's `user_id` (uuid, JWT `sub`) after the gateway verified the Bearer JWT. Omit it for anonymous calls.
  The gateway MUST strip any `X-User-Id` / `X-User-Nickname` sent by the browser.
- **`X-User-Nickname`**: the JWT `nickname` (optional; used only to lazily create a profile if the `user_registered` event has not arrived yet).
- **`X-Internal-Token`**: shared secret, equal to env `INTERNAL_API_TOKEN`. When that env var is non-empty every `/internal/*` route except
  `/internal/health` and `/internal/media/*` requires it (401 otherwise). game_service's dispatcher sends it too. Empty = check disabled (dev/tests).
- Admin routes additionally require **`X-Admin-Token`** equal to `SOCIAL_ADMIN_TOKEN` (empty = admin routes disabled, 403).

Routes marked "required" return 401 `{"status_code":401,"error":"unauthorized","message":"..."}` without `X-User-Id`.
Errors always use the `{status_code, error, message}` shape (same as the other services).
Uploads: raise the gateway body limit for `POST /api/me/avatar|banner` only (3 MB file + multipart overhead, e.g. 4 MB); forward the raw
multipart body and its `Content-Type` header untouched. Media responses carry `Cache-Control: public, max-age=31536000, immutable`
(file names are random and never reused) - forward that header.

### Events (game_service -> social_service)
`POST /internal/events` body `{event_id: uuid, event_type, occurred_at: ISO-8601, payload: {...}}`.
Answers `200 {"status":"processed"|"duplicate"|"ignored"}`; any 2xx means "delivered, mark delivered_at". 4xx = permanently bad event
(422 validation) - the dispatcher may stop retrying; 5xx/timeouts = retry with backoff.
Processing is idempotent by `event_id` (`processed_event` table, written in the same transaction as the effects).

- `user_registered` `{user_id, nickname, country_code, region_code, registered_at}`
- `attempt_finished` `{attempt_id, user_id, nickname, mode: "daily"|"practice", status: "won"|"lost"|"expired"|"abandoned", score, hops,
  elapsed_ms, hints_used, utc_date: "YYYY-MM-DD", start_title, target_title, route_titles: [..], finished_at, shortest_hops?, theme?,
  theme_label?}` (`shortest_hops` is optional; when present it powers the `one_shot` achievement. `theme` is one of `general`,
  `video_games`, `pop_culture`, `science_nature`, `history_geography` (`app/data/themes.json`); events without it, or with an unknown
  value, count as `general`). A payload with `mode: "duel"` is acknowledged as `ignored` (arena attempts are reported by the event below).
- `arena_match_finished` (one per human player of a finished ranked match) `{match_id, user_id, nickname?, opponent_kind: "human"|"bot",
  opponent_user_id?, opponent_nickname? ("wikibot"), result: "win"|"loss"|"draw", reason?, delta?, display_before?, display_after?,
  rank_id?, rank_before_id?, placement_left?, clicks?, finished_at?}` (only `match_id`, `user_id`, `result` required; unknown fields
  ignored). Stored in `arena_result` (one row per match and player, so a match re-emitted under a new event_id is a `duplicate`).
  Effects: `arena_won` / `arena_rank_up` feed items, the `arena_*` achievements and the `weekly_arena_5` mission. It never touches
  race stats, daily completions, streaks or the wins leaderboard and grants no per-match XP. Rank ids, low to high: `unranked`, `stub`,
  `start`, `c_class`, `b_class`, `good`, `a_class`, `featured`.

### Internal: player cards (game_service)
`GET /internal/players/cards?user_ids=<uuid,uuid,...>` (X-Internal-Token) -> `{items: [{user_id, nickname, display_name, avatar_url,
accent_color, country_code}]}` in request order, only for existing profiles (`display_name` falls back to nickname, `avatar_url` is
`/media/<file>` or null). Malformed ids, unknown users and repeats are skipped silently; more than 100 ids -> 422.

## Response shapes (main ones)

- **player summary** (used in lists, feed actors, leaderboards): `{user_id, nickname, display_name, avatar_url, accent_color,
  country: {code, name, name_es, flag_url, flag_square_url} | null, region: {code, name, kind, flag_url} | null, is_verified, level, xp,
  current_daily_streak}`
- **GET /profiles/{nickname}**: `{user_id, nickname, display_name, bio, avatar_url, banner_url, accent_color, accent_hex, country, region,
  favorite_article, is_verified, created_at, level, xp, xp_into_level, xp_for_next_level, stats, medals: [medal], showcase_medals: [medal],
  achievements_unlocked_count, achievements_total, followers_count, following_count, is_self, is_following, follows_you, is_friend}`
- **stats**: `{races_total, daily_played, daily_completed, daily_won, practice_played, practice_won, wins_total, win_rate (0..1),
  best_score, fastest_win_ms, fewest_hops_win, avg_hops_won, total_clicks, total_time_ms, hints_used_total, current_daily_streak,
  longest_daily_streak, last_daily_date, streak_at_risk, level, xp, xp_into_level, xp_for_next_level, level_start_xp, next_level_xp}`
- **medal**: `{medal_id, kind: country|region|verified|level|streak|achievement, label, icon_url, value?, tier?}`. Ids:
  `country_{alpha2 lower}`, `region_{es-xx}`, `verified`, `level`, `flame_3|7|30|100` (highest reached by longest streak),
  `achievement_{achievement_id}`.
- **GET /me/profile** = profile view + `{country_code, region_code, showcase_medal_ids, accent_palette: [{name, hex}]}`.
- **PATCH /me/profile** body (all optional, unknown fields 422): `{display_name ≤ 32, bio ≤ 280, accent_color (palette name), country_code,
  region_code, favorite_article ≤ 255, showcase_medals ≤ 6 earned medal ids}`. Changing country away from ES clears the region; ES needs a region.
- **POST /me/avatar|banner** -> `{avatar_url|banner_url, file, content_type: "image/webp", bytes}`; DELETE -> `{deleted}`.
- **GET /profiles/{n}/achievements** -> `{unlocked_count, total, items: [{achievement_id, name, description, tier, xp, icon_url, medal_id,
  unlocked, unlocked_at, progress, target}]}`
- **GET /profiles/{n}/heatmap** -> `{start_date, end_date, total_completed, daily_dates: [...], current_daily_streak, longest_daily_streak,
  days: [365 x {date, count 0|1, value 0 none|1 lost|2 won, status, score}]}`
- **activity / feed** -> `{items: [{activity_id, kind, created_at, actor: player summary, payload}], next_before}` (pass `?before=next_before`).
  Kinds: `won_daily {utc_date, score, hops, elapsed_ms, rank, current_daily_streak}`, `new_streak_record {longest_daily_streak}`,
  `achievement_unlocked {achievement_id, name, tier, icon_url}`, `level_up {level, xp}`, `followed {followee_user_id, followee_nickname}`,
  `arena_won {match_id, opponent_kind, opponent_nickname, delta}` (ranked win: "Won a ranked match vs @x" / "Beat WikiBot"),
  `arena_rank_up {match_id, rank_id, rank_before_id, placement}` (promotion to a higher class; `placement` = first class after placement).
  Losses, draws and demotions add no item.
- **followers / following** `?page=&page_size=` -> `{total, page, page_size, items: [player summary + followed_at]}`
- **attempts** `?limit=&mode=` -> `{items: [{attempt_id, mode, theme, theme_label, status, score, hops, elapsed_ms, hints_used, utc_date, start_title, target_title,
  route_titles | null, route_hidden, finished_at, xp_gained}]}`; daily routes are null until that UTC day is over.
- **GET /me/missions** -> `{utc_date, week_key, daily: [mission x3], weekly: [mission x1], daily_resets_at, weekly_resets_at}`;
  mission = `{mission_id, title, description, period, period_key, progress, target, xp, completed, completed_at, claimed, claimed_at}`.
  **POST /me/missions/{id}/claim** -> `{mission, xp_gained, xp_total, level_before, level_after, leveled_up, ...}`; 404 not active today,
  409 not completed / already claimed.
- **GET /me/rewards/{attempt_id}** (extra, for the result page; poll until 200): `{attempt_id, mode, status, xp_gained, xp_breakdown,
  xp_total, level_before, level_after, leveled_up, achievements_unlocked, missions_completed, missions_progressed, current_daily_streak,
  longest_daily_streak, daily_rank}`.
- **follows** -> `{nickname, is_following, is_friend, created|deleted}`; following yourself 422, unknown player 404, repeat is idempotent.
- **players** -> `{total, page, page_size, sort, items: [player summary + is_following, created_at]}`
- **leaderboards/streaks** `?order=current|longest` -> `{order, utc_date, items: [{rank, streak, player, longest_daily_streak, xp, level}]}`;
  **xp** / **wins** -> `{items: [{rank, value, player, ...}]}`; **today_finishers** `?utc_date=&theme=` (default general) -> `{utc_date, theme, theme_label, total,
  items: [{position, attempt_id, theme, player, status, score, hops, elapsed_ms, finished_at, current_daily_streak}]}` (finishers of that theme's daily in finishing order, never routes; `attempt_id` opens the replay, spoiler-guarded per theme in game_service).
- **geo/countries** -> `{items: [{code, name_en, name_es, flag_url, has_regions}]}` (249 ISO 3166-1 entries);
  **geo/regions?country_code=ES** -> `{country_code, required, items: [{code, name, kind, flag_url}]}` (19 for ES, empty otherwise).
- **achievements** (catalog) and **medals/catalog** (static medals, derived country/region patterns, icon files, accent palette).

Asset URLs are relative and served by web_client: `/flags/countries/4x3/{code}.svg`, `/flags/countries/1x1/{code}.svg`,
`/flags/regions/es/{es-xx}.svg`, `/medals/{icon}.svg` with icons: `verified`, `level_novice|adept|expert|master` (by level), `streak_flame_{3,7,30,100}`,
`achievement_{id}_{tier}` (files drawn in web_client/public/medals; list in `app/data/medals.json`). An achievement `icon` starting with
`/` is used as an absolute path. The four arena achievements use `achievement_<id>` (no tier suffix), i.e. `/medals/achievement_<id>.svg`.

## Game rules implemented

- **Themed dailies**: `race_result` and `daily_completion` store `theme`; `daily_completion` has one row per (user, UTC date, theme).
  Every themed daily played to the end counts in `daily_completed` / `daily_won`, gets its own finishing rank (early bird, podium)
  and its own `won_daily` activity (payload carries `theme`, `theme_label`).
- **practice_played** counts finished practice races (`won`, `lost`, `expired`); abandoned ones only count in `races_total`.
  A one-time start-up recount (`recount_practice_played`, marker `migration_practice_played_v1` in `processed_event`) fixed older stats.
- **Streak** = consecutive UTC dates with at least one finished daily attempt of any theme whose status is `won`, `expired` (ran out
  of time) or `lost` (`abandoned` does not count); several themes on one day count once.
  Stored as of `last_daily_date`, recomputed from all completion dates on every new completion (so out-of-order replays are correct) and
  lazily reset on read: alive while `last_daily_date >= today - 1` (UTC). `streak_at_risk` = alive but today's daily not done yet.
- **XP**: daily completed +50; daily won +100 + floor(score / 10); practice won +25; achievement +its xp; mission +its xp on claim (a completed
  mission still unclaimed when its period ends is credited automatically, see Missions).
  `level = floor(sqrt(xp / 100)) + 1`.
- **Achievements** (`app/data/achievements.json`, 29): metric kinds `stat:<column>`, `social:followers_count|following_count`,
  `profile:customised`, `event:<flag>` (computed from the single event: under 60/30 s, ≤ 3 hops, shortest route, early bird = one of the
  first 10 finishers of that UTC date and theme, podium = top 3 by score/time of that theme's daily at finishing time, `won_<theme>_daily`),
  `count:themes_completed|themes_same_day` (distinct themes with a finished daily; most themes finished on one UTC day). Themed ones:
  `theme_explorer` (finish a daily in every theme), `full_house` (all five dailies on the same UTC day), `player_one` (win the video
  games daily), `pop_quiz` (win the pop culture daily). Arena (from `arena_match_finished` flags): `arena_opening_move` (win a ranked
  match), `arena_beat_the_machine` (beat WikiBot), `arena_good_article` (rank `good` or higher), `arena_featured` (rank `featured`). Globetrotter counts wins whose target is in
  `app/data/country_titles.json`.
- **Missions** (`app/data/missions.json`): 3 daily per UTC date + 1 weekly per ISO week, picked with a SHA-256 seeded sample of the
  pool (identical for everyone). `two_themes` ("Double feature") asks for 2 different themed dailies the same day; the weekly
  `weekly_daily_5` counts days (`daily_day_completed`), not themes; `weekly_arena_5` ("Ranked regular") counts ranked matches of any result
  (`arena_played`, UTC date of the match's `finished_at`). Progress is applied for the UTC date of `finished_at` (practice) or the race's challenge date `utc_date` (daily, so
  yesterday's daily finished just after midnight cannot complete today's "finish today's daily"); they complete automatically, XP is granted on claim. Only the current period can be claimed; a mission completed but not
  claimed before its period ended (yesterday's dailies, last week's weekly) is credited automatically (`settle_expired_missions`: on the
  player's next event, `GET /me/profile`, `GET /me/missions`, claim, and a start-up sweep), so no XP is lost at the UTC reset.
- **Verified**: profiles whose nickname is in `VERIFIED_NICKNAMES` get `is_verified` on creation and at every startup;
  `PUT /internal/admin/profiles/{nickname}/verified {is_verified}` with `X-Admin-Token` toggles it.
- **Uploads**: ≤ `MAX_UPLOAD_BYTES` (3 MB, enforced while streaming, chunked bodies included), magic bytes must be JPEG/PNG/GIF/WebP and
  match what Pillow decodes, full decode (fake/truncated files 422), ≤ `MAX_IMAGE_PIXELS` (bomb guard), first frame, EXIF orientation
  applied then all metadata dropped, centre crop (avatar 256×256, banner 1500×500), re-encoded WebP q85, random name
  `a_|b_` + 32 hex. Media names are matched by regex before touching the filesystem (no traversal). Old files are deleted on replace.

## Environment variables

| name | default | meaning |
|---|---|---|
| `SOCIAL_DB_URL` | `postgresql://wikirun:wikirun_dev_password@localhost:5432/social_db` | database (schema created at startup) |
| `MEDIA_DIR` | `/data/media` | named volume for avatars/banners |
| `MAX_UPLOAD_BYTES` | `3145728` | upload limit |
| `MAX_IMAGE_PIXELS` | `40000000` | decoded pixel limit |
| `VERIFIED_NICKNAMES` | `marco` | comma-separated verified nicknames |
| `INTERNAL_API_TOKEN` | empty | shared secret for `/internal/*` (set the same value in gateway and game_service) |
| `SOCIAL_ADMIN_TOKEN` | empty | admin routes token (empty disables them) |
| `LOG_LEVEL` | `INFO` | JSON-lines logs |

## Backfill / replay

Events are idempotent, so rebuilding social_db is a replay: empty social_db, then in game_db
`UPDATE outbox_event SET delivered_at = NULL, attempts = 0;` and the dispatcher re-sends everything (user_registered first, by created_at).
Users and attempts created before v3 have no outbox rows; game_service's v3 migration can insert `user_registered`/`attempt_finished`
rows for them (country_code may be null for legacy users; attempts may arrive before their user_registered, the profile is then created
from the attempt's nickname and the location is filled in when user_registered arrives). `GET /internal/admin/status` shows counts.

## Run and test

```bash
cd src/social_service
python3 -m venv .venv && .venv/bin/pip install -r requirements_dev.txt
.venv/bin/python -m pytest                       # 72 tests, in-memory SQLite
SOCIAL_TEST_DB_URL=postgresql://user:pass@localhost:55432/throwaway_db .venv/bin/python -m pytest   # same suite on PostgreSQL (drops tables!)
.venv/bin/uvicorn app.main:app --port 8100
```

Docker: `python:3.12-slim`, non-root `app_user`, port 8100, `VOLUME /data/media`, healthcheck on `/internal/health`.

## Naming

All our code is snake_case (modules, functions, classes, JSON fields, tables, columns, routes, query params); env vars UPPER_SNAKE.
Exceptions: framework/tool file names (`Dockerfile`, `README.md`, `requirements.txt`, `pytest.ini`, `.dockerignore`) and the HTTP header
names (`X-User-Id`, `X-User-Nickname`, `X-Internal-Token`, `X-Admin-Token`), which follow HTTP convention.
