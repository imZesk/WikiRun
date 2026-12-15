# gateway

The public entry point of WikiRun, built with NestJS 12 (ESM) on Node.js 22.13 or newer. It listens on port 3000 and serves everything under `/api`.

- It forwards the game routes to `game_service` at `GAME_SERVICE_URL`. `/api/<path>?<query>` goes to `<GAME_SERVICE_URL>/<path>?<query>`. The method, JSON body, status code and the `Authorization` and `X-Request-Id` headers are kept.
- It forwards the social routes to `social_service` at `SOCIAL_SERVICE_URL`, 1:1: `/api/<path>?<query>` goes to `<SOCIAL_SERVICE_URL>/internal/<path>?<query>` (the contract is in `src/social_service/README.md`).
  - The raw token is **not** forwarded there. After verifying the JWT, the gateway sends `X-User-Id` (the JWT `sub`) and `X-User-Nickname`. It also sends `X-Internal-Token` when `INTERNAL_API_TOKEN` is set.
  - Clients cannot inject these headers: only an allowlist of request headers is copied upstream (`accept`, `accept-language`, `x-request-id`), and the identity headers come only from verified claims.
- `GET /media/{file}` (outside `/api`) proxies avatars and banners from social_service `/internal/media/{file}`.
  - File names must match `^[A-Za-z0-9_-]{1,128}\.(webp|png|jpe?g|gif)$`, otherwise 404 without calling upstream.
  - Only `image/*` responses are relayed, with `Cache-Control: public, max-age=31536000, immutable`, plus `ETag` and `If-None-Match` → 304 support.
  - Errors use the uniform JSON shape with `Cache-Control: no-store`.
- Uploads: `POST /api/me/avatar` and `POST /api/me/banner` take `multipart/form-data` (field `file`). The gateway buffers the raw body only on these two routes and forwards it untouched, boundary included.
  - Limit: `UPLOAD_MAX_BYTES` (3 MiB) for the file plus 64 KiB of multipart overhead.
  - Too large: 413, sent after draining the body so the client can read it. Not multipart: 415.
  - social_service validates the magic bytes, re-encodes and strips EXIF.
- Every other JSON body is still limited to 32 kB.
- Auth levels:
  - **Protected routes** get a JWT check first: HS256 with the shared `JWT_SECRET`. A 401 comes back before anything reaches upstream.
  - **Public:** `auth/register`, `auth/login`, `themes`, `challenges/today`, `challenges/today/all` (token optional), `leaderboard`, `achievements`, `medals/catalog`, `geo/*`, `leaderboards/*`, `/media/*`, `health` and `docs`.
  - **Public with optional auth:** `profiles/*`, `players` and `replays/*`. A missing, expired or forged token is treated as anonymous, never a 401. For `profiles/*` and `players` a valid token adds the identity headers, so the answer includes `is_following`/`is_friend`. For `replays/*` (game_service) the bearer token is forwarded only once the gateway verified it, so game_service can apply the spoiler rule; an unverified token is dropped.
- Path parameters `.` and `..` are rejected (404), because `fetch` would otherwise resolve them as dot segments and reach a different upstream route.
- Security middleware: helmet with a strict CSP (`script-src 'self'`, images only from upload.wikimedia.org, which is enough for Swagger UI), CORS (`CORS_ORIGINS`, default: any origin; methods GET, POST, PATCH, DELETE) and a 32 kB JSON limit on request bodies.
- Responses can be large: `GET /api/attempts/{attempt_id}/article` returns the full sanitised Wikipedia article HTML. The gateway passes upstream JSON through verbatim (no re-serialisation), gzip-compresses responses over 1 kB when the client accepts it, and refuses upstream bodies above `MAX_UPSTREAM_RESPONSE_BYTES` (default 8 MiB) with a 502.
- Rate limiting works per client IP over a fixed 60 s window. The limit is `RATE_LIMIT_PER_MINUTE` (default 120). Register and login have a stricter limit, `AUTH_RATE_LIMIT_PER_MINUTE` (default `min(10, RATE_LIMIT_PER_MINUTE/6)`); avatar/banner uploads have `UPLOAD_RATE_LIMIT_PER_MINUTE` (default 20). The client IP honours `X-Forwarded-For` only when the socket peer is loopback or one of `TRUSTED_PROXY_HOSTS` (compose: `web_client`), one hop deep, so direct callers of port 3000 cannot forge their rate-limit key.
- Every request gets a request id (`X-Request-Id`) and one line of JSON in the access log. Set `LOG_FORMAT=pretty` for readable local logs.
- Every error uses the same shape: `{status_code, error, message}`. If game_service cannot be reached you get a 502; if it times out (`UPSTREAM_TIMEOUT_MS`, default 20000, set to 65000 in `compose.yaml` because the first daily request of a UTC date may wait for live challenge generation, and the first fetch of an uncached article calls Wikipedia) you get a 504. Upstream 503s (Wikipedia unreachable and article not cached) pass through unchanged.
- `GET /api/health` collects game_service `/health`, knowledge_service `/internal/health` and social_service `/internal/health`. It always answers 200, with `status` set to `ok` or `degraded`.
- Swagger UI is at `/api/docs` and the OpenAPI 3 JSON is at `/api/docs/openapi.json`.

## Where it sits

```mermaid
flowchart LR
    client([web_client / curl]) -->|"/api/*"| gateway["gateway :3000"]
    gateway -->|"forward, Bearer JWT"| game_service["game_service :3001"]
    gateway -->|"/internal/health only"| knowledge_service["knowledge_service :8000"]
    gateway -->|"/api/<social path> -> /internal/<path>, X-User-Id; /media/{file}"| social_service["social_service :8100"]
    game_service -->|"/internal/*"| knowledge_service
    game_service -->|"outbox: POST /internal/events"| social_service
    knowledge_service --> wikipedia[(Wikipedia REST + Action API)]
    knowledge_service --> wikidata[(Wikidata SPARQL)]
    knowledge_service --> deepseek[(DeepSeek)]
```

The game: a race through the real English Wikipedia (full articles, click links inside the text, 300 s, score `max(0, 1000 - 50*hops - floor(s))` on a win). The gateway itself holds no game logic.

## Public routes

### Game routes (rules_version 2, served by game_service)

| method | path | auth |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | public |
| GET | /api/auth/me | bearer |
| GET | /api/themes | public (theme catalog) |
| GET | /api/challenges/today?theme= | public (token optional, adds `already_played`); `theme` validated here (400) |
| GET | /api/challenges/today/all | optional (one item per theme with `my_status`, `my_attempt_id`, `finishers_count`) |
| POST | /api/attempts `{mode, theme?}` | bearer (`theme` validated here) |
| GET | /api/attempts/{attempt_id} | bearer |
| GET | /api/attempts/{attempt_id}/article | bearer (owner; 410 when finished) |
| POST | /api/attempts/{attempt_id}/moves `{to_title, request_id, expected_version}` | bearer |
| POST | /api/attempts/{attempt_id}/abandon | bearer |
| GET | /api/attempts/{attempt_id}/result | bearer |
| POST | /api/attempts/{attempt_id}/hint | bearer (practice only) |
| GET | /api/leaderboard?challenge_id=&theme=&limit= | public |
| GET | /api/replays/{attempt_id} | optional (spoiler rule in game_service, per theme: 403 for today's daily of theme T unless owner or finished their own daily of T) |
| GET | /api/replays/{attempt_id}/article?title= | optional (404 if the title is not in the replayed route) |
| GET | /api/users/me/attempts | bearer |
| GET | /api/health | public |

### Social routes (v3, served by social_service)

| method | path | auth |
|---|---|---|
| GET | /api/profiles/{nickname} | optional |
| GET | /api/profiles/{nickname}/achievements, /activity, /heatmap, /followers, /following, /attempts | optional |
| GET, PATCH | /api/me/profile | bearer |
| POST, DELETE | /api/me/avatar, /api/me/banner (POST: multipart `file`, ≤ 3 MB) | bearer |
| GET | /api/me/missions · POST /api/me/missions/{mission_id}/claim | bearer |
| GET | /api/me/rewards/{attempt_id} (what one race earned: XP, achievements, missions) | bearer |
| POST, DELETE | /api/follows/{nickname} | bearer |
| GET | /api/feed | bearer |
| GET | /api/players?query=&country_code=&sort=xp\|streak\|recent&page=&page_size= | optional |
| GET | /api/achievements, /api/medals/catalog | public |
| GET | /api/leaderboards/streaks?order=current\|longest, /xp, /wins, /today_finishers?theme= | public |
| GET | /api/geo/countries, /api/geo/regions?country_code=ES | public |
| GET | /media/{file} (no /api prefix) | public |

`POST /api/auth/register` now takes `{nickname, password, country_code, region_code?}`. The gateway checks the shape
(two letters, `XX-XX`). game_service validates against the full ISO list and the 19 Spanish regions.

## Run natively

```bash
npm install
npm run start:dev          # http://localhost:3000/api/docs
# expects game_service on http://localhost:3001 and knowledge_service on http://localhost:8000
```

## Build, test, lint

```bash
npm run build && npm start
npm test                   # jest + supertest e2e, game_service and social_service mocked by local HTTP servers
npm run lint               # ESLint with the snake_case naming-convention rule
```

## Environment

| variable | default |
|---|---|
| PORT | 3000 |
| GAME_SERVICE_URL | http://localhost:3001 |
| KNOWLEDGE_SERVICE_URL | http://localhost:8000 |
| SOCIAL_SERVICE_URL | http://localhost:8100 |
| INTERNAL_API_TOKEN | empty (when set: sent to social_service as `X-Internal-Token`) |
| UPLOAD_MAX_BYTES | 3145728 (avatar/banner file; +64 KiB multipart overhead) |
| MAX_MEDIA_BYTES | 8388608 |
| JWT_SECRET | required, >= 32 random chars (`openssl rand -hex 32`) |
| RATE_LIMIT_PER_MINUTE | 120 |
| AUTH_RATE_LIMIT_PER_MINUTE | min(10, RATE_LIMIT_PER_MINUTE/6) |
| UPLOAD_RATE_LIMIT_PER_MINUTE | 20 |
| TRUSTED_PROXY_HOSTS | empty (compose: `web_client`); loopback is always trusted |
| UPSTREAM_TIMEOUT_MS | 20000 |
| MAX_UPSTREAM_RESPONSE_BYTES | 8388608 |
| CORS_ORIGINS | `*` (comma-separated list to restrict) |
