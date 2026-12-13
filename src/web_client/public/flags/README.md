# Flag assets

| Path | Contents | Source / licence |
|---|---|---|
| `countries/4x3/{code}.svg`, `countries/1x1/{code}.svg` | All 249 ISO 3166-1 alpha-2 flags (lowercase code), plus the extra flag-icons files (eu, un, gb-eng, es-ct, xk, ...) | [flag-icons](https://github.com/lipis/flag-icons) v7.6.0, MIT — see `countries/LICENSE` |
| `countries/country.json` | flag-icons' index (code, English name, continent, `iso` flag) | same, MIT |
| `regions/es/{es-xx}.svg` | 17 autonomous communities + Ceuta (`es-ce`) + Melilla (`es-ml`), ISO 3166-2:ES code in lowercase | Wikimedia Commons, per-file author and licence in `regions/es/ATTRIBUTION.md` |
| `regions/es/regions.json` | code, name, file, Commons page, licence, author for the 19 regions | — |

Public URLs: `/flags/countries/4x3/es.svg`, `/flags/regions/es/es-ce.svg`.
Region flags exist in their original aspect ratio only (mostly 3:2); render them with `object-fit: cover` in square or 4:3 slots.
