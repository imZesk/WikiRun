# WikiRun medals

Original pixel art made for WikiRun: 16×16 grid SVGs with `shape-rendering="crispEdges"`. Render them at 16, 20 or 32 px (whole multiples stay sharp) and add `image-rendering: pixelated` for larger sizes. Nothing here is copied from another site.

`catalog.json` is an array of `{medal_id, label_en, label_es, kind, file}`. Some entries have extra fields:

| kind | medal_id | extra fields |
|---|---|---|
| `verified` | `verified` | — |
| `level` | `level_novice` (level 1+), `level_adept` (5+), `level_expert` (10+), `level_master` (20+) | `min_level` |
| `streak` | `streak_flame_3`, `streak_flame_7`, `streak_flame_30`, `streak_flame_100` | `min_streak` |
| `achievement` | `achievement_{achievement_id}` for the 24 achievements (every achievement except `daily_wins_10`, which uses the generic silver medal) | `achievement_id`, `tier`, `icon`, `files_by_tier` {bronze, silver, gold} |
| `achievement_generic` | `achievement_bronze`, `achievement_silver`, `achievement_gold`, `achievement_locked` | `tier` |

Every achievement medal also exists in all three tiers (`achievement_{id}_{bronze|silver|gold}.svg`), so the tier in the social_service achievement catalog can differ from the default `tier` here. In that case, use `files_by_tier[tier]`.

Country and region medals are not listed in the catalog because they are built from the flag files:
- `country_{cc}` → `/flags/countries/4x3/{cc}.svg` (lowercase ISO 3166-1 alpha-2)
- `region_{es-xx}` → `/flags/regions/es/{es-xx}.svg` (lowercase ISO 3166-2:ES)
