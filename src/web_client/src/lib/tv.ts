import { createTV } from "tailwind-variants"

import { twMergeConfig } from "@/lib/utils"

export const tv = createTV({ twMergeConfig })

export type { VariantProps } from "tailwind-variants"

/*
 * The dark theme's exception to "fill is elevation": its grey ladder reads depth by value, so an
 * in-flow container (Card, Stat, Ranking in their default and outline looks) paints the card step
 * there and declares it as the `--surface` its controls sit on. Light and moonlight stay
 * transparent. The selector follows the nearest theme: `.dark` only, not under `.moonlight` (whose
 * pinned `.dark` chrome takes moonlight's tokens), not inside a light or moonlight scope
 * pinned in a dark page, unless a `.dark` band re-pins it. The fill goes through a variable so a
 * consumer's `bg-*` still replaces it through tailwind-merge.
 */
export const inFlowFill =
  "bg-(--in-flow-fill) [--in-flow-fill:transparent] [&:is(.dark_*):not(.moonlight_.dark_*):not(.dark_:is(.light,.moonlight)_*:not(.dark_:is(.light,.moonlight)_.dark_*))]:[--in-flow-fill:var(--card)] [&:is(.dark_*):not(.moonlight_.dark_*):not(.dark_:is(.light,.moonlight)_*:not(.dark_:is(.light,.moonlight)_.dark_*))]:[--surface:var(--card)]"

/** The surface half alone, for a container whose own paint is its hairlines (StatGroup's `bg-border`). */
export const inFlowSurface =
  "[&:is(.dark_*):not(.moonlight_.dark_*):not(.dark_:is(.light,.moonlight)_*:not(.dark_:is(.light,.moonlight)_.dark_*))]:[--surface:var(--card)]"
