# web_client

The WikiRun web client (v3). Two pages share one origin:

- **The site** (`index.html`): a modern, dark-by-default React 19 app built with Koala UI (Tailwind CSS v4 + Radix). It holds the social layer: today's race, streaks, missions, profiles with medals, leaderboards, the player directory and profile settings.
- **The game window** (`game.html`): the v2 MonoBook-2005 race, kept as strict vanilla TypeScript with its own CSS. The site embeds it in an `<iframe>` framed like a 2005 browser window (title bar, menu bar, address bar, status bar).

Both are built by Vite and served by nginx, which also proxies `/api` and `/media` to the gateway.

```mermaid
flowchart LR
    user([Browser]) --> nginx["nginx :8080<br/>index.html + game.html + CSP"]
    nginx -->|"/api/*, /media/*"| gateway["gateway :3000"]
    subgraph page["one tab, one origin"]
      site["React site<br/>(Koala UI)"] <-->|"postMessage<br/>(shared/game_bridge.ts)"| game["game.html iframe<br/>(MonoBook race)"]
    end
    user -.->|"article images"| commons[(upload.wikimedia.org)]
```

## Routes (react-router, history API)

| route | page |
| --- | --- |
| `/` | Today's race (start → target cards, countdown to the next UTC day), your streak and missions, today's finishers, friends' activity |
| `/play/daily`, `/play/practice` | pre-race screen, then the retro game window (`?attempt_id=` keeps a running race across reloads) |
| `/result/:attempt_id` | score, your route vs a short route, spoiler-free share text, and the rewards panel (XP gained, level, achievements unlocked, mission progress) with toasts |
| `/leaderboards` | tabs: today (daily scores + everyone who finished, each with a replay button), streaks, XP, wins |
| `/replay/:attempt_id` | replay of a finished race: header (player, mode, date, score/clicks/time), the retro window in replay mode and a playback bar (play/pause, restart, 1×/2×/4×, a timeline with a mark per click, the race clock, the route as chips that jump to a step); today's dailies show a "finish today's daily first" state (403). Entry points: result page ("Watch replay"), profile Races tab, today's finishers and the daily leaderboard |
| `/players` | directory: search, country filter (English or Spanish names), sort by XP, streak or newest |
| `/u/:nickname` | public profile: banner, square avatar, display name + `@handle` + verified medal, follow button, MEDALS row, level/streak chips, stat cards, a 365-day heatmap of daily completions, showcase, achievements (locked/unlocked), recent races, followers/following, collapsible Information and Activity |
| `/me/settings` | avatar and banner upload with a centre-crop preview, display name, bio (280), accent colour, country + region, favourite article, showcase medals (up to 6) |
| `/missions`, `/achievements` | 3 daily missions + 1 weekly (claim for XP), the achievement catalogue by tier |
| `/credits` | licences and attribution: Wikipedia text, flag-icons (MIT), each Commons region flag with its licence and author |
| `/login`, `/register` | register asks **where are you from** (country combobox with flags, searchable in English and Spanish) and, for Spain, a required **comunidad autónoma / ciudad autónoma** select with the 19 region flags, plus a live medal preview |

## The game window and its bridge

`src/game/` is the v2 race, ported unchanged in behaviour: article rendering with a second sanitising pass (`article_renderer.ts`), one delegated click listener (`link_delegation.ts`), the server-synced clock (`race_timer.ts`), the race portlet, Hint (practice), Give up, and the original MonoBook CSS and logo.

- `game.html?attempt_id=…` reads the JWT from the same `localStorage` keys as the site (`api/auth_store.ts`), so no token travels through the URL or messages.
- It talks to the site only through `shared/game_bridge.ts`: messages carry the channel tag `wikirun_game_v1` and the site accepts them only from the iframe's own window and the same origin. Events: `ready`, `state` (clicks, time left, current and target title), `finished`, `navigate` (same-site paths only), `error`, `replay_state` (phase, playing, position, duration, step, speed).
- `game.html?replay=…` (`game/replay_view.ts`) plays a finished race back read-only in the same MonoBook look: every article link is inert, the link the player clicked next is marked like a highlighter and scrolled to about 1.2 s (real time) before the jump, and each article appears at its recorded offset scaled by the speed. The site drives it with `replay_control` commands (`play`, `pause`, `restart`, `seek`, `speed`), validated on both sides like every other message.
- On `finished` the site opens `/result/:attempt_id`. Links in the MonoBook sidebar (Main page, Leaderboard, profile…) ask the site to route instead of loading the site inside the frame.
- An iframe was picked over Shadow DOM: the MonoBook stylesheet styles `body`, ids and the whole article tree, and an iframe isolates that completely in both directions.

## Rewards after a race

`social_service` learns about a finished attempt through game_service's outbox, a moment after the race ends. The result page polls `GET /api/me/rewards/{attempt_id}` (404 until the event is processed, ~1 s) and shows exactly what that attempt earned: XP, level-up, achievements unlocked, missions completed or progressed, streak. It also works after a reload. Toasts (XP, one grouped achievements toast, missions) appear only in the tab that just played the race (a pre-race snapshot in `sessionStorage`, `hooks/use_rewards.ts`); if the rewards endpoint is unavailable the page falls back to diffing that snapshot (`shared/reward_diff.ts`).

Leaderboard rows from social_service nest the player card (`{rank|position, player, streak|value}`); `api/social_api.ts` flattens them (`flatten_board_row`) for the UI.

## Flags and medals

- Country flags: `public/flags/countries/{4x3,1x1}/{code}.svg` (flag-icons, MIT, licence alongside).
- Spanish regions and the two autonomous cities: `public/flags/regions/es/{es-an … es-ml}.svg` (Wikimedia Commons, see `ATTRIBUTION.md` there).
- Pixel medals: `public/medals/*.svg` + `catalog.json`, original artwork.
- The UI always uses the `icon_url` the API returns. `medal_icon_url()` / `achievement_icon_url()` in `shared/geo_data.ts` are only fallbacks, and a missing file falls back to `achievement_locked.svg`.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, proxies /api and /media to http://localhost:3000 (GATEWAY_URL to override)
npm run dev:mock     # no backend: in-browser mock of the whole public API (game + social)
npm run build        # tsc --noEmit (strict) + vite build -> dist/ (index.html + game.html)
npm test             # vitest (happy-dom + Testing Library)
```

### Mock mode

With `VITE_USE_MOCK=true`, `src/mock/` answers every public route in the browser:

- `mock_server.ts`: auth (now with `country_code` / `region_code`) and the race. The daily is Minecraft → Stockholm, served from four real Wikipedia articles in `src/mock/fixtures/` (CC BY-SA 4.0).
- `mock_social.ts`: profiles, follows, stats, streaks, XP and levels, achievements, missions, the feed, leaderboards and geo. Fourteen seeded demo players have a deterministic year of dailies. Log in as **marco / wikirun2026** to see a full profile.

The state lives in `localStorage` (`wikirun_mock_db_v3`) and is re-read on every request, because the site and the game iframe each run their own copy of the mock. Mock code is tree-shaken out of production builds.

## Tests

| file | covers |
| --- | --- |
| `tests/registration_region_test.tsx` | the 19 regions, region required iff ES and null otherwise, country search in EN/ES, the register payload, the medal preview, the region select appearing only for Spain |
| `tests/streak_display_test.tsx` | live streak vs stored streak across UTC days, at-risk / done-today states, flame tiers, the level formula |
| `tests/medal_row_test.tsx` | medal ordering (flags first), sizes (4:3 flags, square pixel medals), the `+N` overflow, labels |
| `tests/game_bridge_test.tsx` | message validation, origin and source filtering, navigate-path safety, `post_to_shell`, the `use_game_bridge` hook |
| `tests/reward_diff_test.ts` | the rewards diff and the minimal PATCH body of the settings page |
| v2 tests | article sanitiser, link delegation, race timer, API client, format helpers |

## Docker / nginx

- The build is multi-stage: `node:22-alpine` builds, `nginx:1.27-alpine` serves as the non-root `nginx` user on port 8080.
- SPA fallback: every unknown path serves `index.html`, and `/game.html` is served as itself. Both HTML files are `no-cache`; hashed assets are immutable.
- `/api/` is proxied to `gateway:3000`. `POST /api/me/avatar|banner` allows 4 MB bodies (3 MB image + multipart overhead); everything else keeps 1 MB.
- `/media/` is proxied to the gateway with `Cache-Control: public, max-age=31536000, immutable` and a sandboxing CSP.
- CSP: `script-src 'self'`; `img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org` (`blob:` for the avatar/banner crop preview); `frame-src 'self'`; `frame-ancestors 'self'`. `X-Frame-Options` is `SAMEORIGIN` so the site can frame its own game. `style-src` keeps `'unsafe-inline'` for article markup and Radix positioning.

## Naming

Our code is snake_case: folders, files (`pages/profile_page.tsx`), variables, functions, hooks (`use_profile`), props, types, JSON fields, query keys, CSS classes (`wr_*`), `data-*` values. The allowed exceptions are:

1. **React component identifiers** are PascalCase (`ProfilePage`, `MedalRow`), because JSX requires it. Their files stay snake_case.
2. **Koala UI vendor files** keep their upstream names so `npx koalaui-cli@latest update` keeps working: `src/components/ui/**`, `src/lib/*`, `src/components/theme-provider.tsx`, `src/styles/koala.css` and `koala.json`. One vendor edit is recorded below.
3. **Framework and tool names**: `package.json`, `vite.config.ts`, `tsconfig.json`, `Dockerfile`, `nginx.conf`, `README.md`, `index.html`, `game.html`.
4. MediaWiki's own class names inside article HTML (`infobox`, `navbox`, ...).

### Vendor notes

- `src/components/theme-provider.tsx` imported `usePathname` from `next/navigation`, which does not exist in a Vite app. That import and the per-route forced theme were removed (`koala.json` keeps the original fingerprint, so `update` will not overwrite the edit).
- `tsconfig.json` drops `noUncheckedIndexedAccess` and `noImplicitReturns`, which the Koala sources do not compile under. `strict` stays on.

## Licensing and attribution

- Article text comes from Wikipedia under CC BY-SA 4.0. The game footer links each article's history and the licence.
- The MonoBook-style CSS, the WikiRun logo, the 88×31 buttons, the modern WikiRun mark and the pixel medals are original. The generated mock avatars and banners are original too.
- Country flags come from flag-icons (MIT). The Spanish region flags come from Wikimedia Commons; see `public/flags/regions/es/ATTRIBUTION.md`.
- WikiRun is a student project and is not affiliated with the Wikimedia Foundation.
