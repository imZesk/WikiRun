// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { tv, type VariantProps } from "@/lib/tv"
import { hitCoarse } from "@/lib/hit-area"
import { Badge, BadgeNumber, BadgeReveal, type BadgeProps } from "@/components/ui/badge"
import { Tooltip } from "@/components/ui/tooltip"

export const badgeGroupVariants = tv({
  base: "flex min-w-0 items-center gap-1 [--reveal-gap:calc(var(--spacing)*1)]",
  variants: {
    wrap: {
      true: "flex-wrap",
      false: "",
    },
  },
  defaultVariants: {
    wrap: true,
  },
})

export interface BadgeGroupProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof badgeGroupVariants> {
  /** A number caps the inline badges; `"fit"` shows as many as fit the group's width. */
  max?: number | "fit"
  overflowVariant?: BadgeProps["variant"]
  overflowSize?: BadgeProps["size"]
  overflowAppearance?: BadgeProps["appearance"]
  overflowLabel?: string
  interactive?: boolean
  renderOverflow?: (items: React.ReactNode[], hidden: React.ReactNode[]) => React.ReactNode
}

export function BadgeGroup({
  className,
  wrap,
  max,
  overflowVariant = "outline",
  overflowSize = "sm",
  overflowAppearance,
  overflowLabel,
  interactive,
  renderOverflow,
  children,
  ...props
}: BadgeGroupProps) {
  const items = React.Children.toArray(children).filter(React.isValidElement)
  const fit = max === "fit"
  const fitted = useFitCount(fit, items.length)
  const cap = fit ? fitted.count : max
  const hidden = cap == null ? [] : items.slice(cap)
  const visible =
    cap == null
      ? items
      : items.map((item, i) => (
          <BadgeReveal key={item.key ?? i} show={i < cap}>
            {item}
          </BadgeReveal>
        ))

  const overflowContent =
    renderOverflow?.(items, hidden) ?? (
      <ul className="flex flex-col items-start gap-1 py-0.5">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    )

  return (
    <div
      ref={fit ? fitted.rootRef : undefined}
      data-slot="badge-group"
      className={badgeGroupVariants({ wrap: fit ? false : wrap, className: fit ? ["relative", className].filter(Boolean).join(" ") : className })}
      {...props}
    >
      {fit && (
        // Every badge at its natural width, plus the widest chip, off-layout: the fit is
        // measured here, so what is on screen never feeds back into it.
        <div
          ref={fitted.measureRef}
          aria-hidden
          inert
          className="pointer-events-none invisible absolute top-0 left-0 flex h-0 w-0 overflow-hidden"
        >
          {items.map((item, i) => (
            <span key={i} className="flex shrink-0">
              {item}
            </span>
          ))}
          <span className="flex shrink-0">
            <Badge variant={overflowVariant} size={overflowSize} appearance={overflowAppearance} className="tabular-nums">
              +{items.length}
            </Badge>
          </span>
        </div>
      )}
      {visible}
      {hidden.length > 0 && (
        <Tooltip variant="graph" touch content={overflowContent} interactive={interactive}>
          <Badge
            variant={overflowVariant}
            size={overflowSize}
            appearance={overflowAppearance}
            tabIndex={0}
            aria-label={overflowLabel ?? `${hidden.length} more`}
            className={cn("cursor-help tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-focus", hitCoarse)}
          >
            <span className="inline-flex">+<BadgeNumber value={hidden.length} /></span>
          </Badge>
        </Tooltip>
      )}
    </div>
  )
}

/**
 * `max="fit"`: how many badges fit the root's width, leaving room for the `+N` chip whenever
 * some are hidden. Measured off the hidden layer, so it settles in one pass and never loops.
 */
function useFitCount(enabled: boolean, total: number) {
  const rootRef = React.useRef<HTMLDivElement>(null)
  const measureRef = React.useRef<HTMLDivElement>(null)
  const [count, setCount] = React.useState(total)

  React.useLayoutEffect(() => {
    const root = rootRef.current
    const measure = measureRef.current
    if (!enabled || !root || !measure) return

    const calc = () => {
      const available = root.clientWidth
      const gap = parseFloat(getComputedStyle(root).columnGap) || 0
      const cells = Array.from(measure.children) as HTMLElement[]
      const chip = cells.pop()?.offsetWidth ?? 0
      const widths = cells.map((cell) => cell.offsetWidth)
      const all = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1)
      if (all <= available) return setCount(widths.length)
      let used = chip
      let n = 0
      for (const w of widths) {
        if (used + gap + w > available) break
        used += gap + w
        n++
      }
      setCount(n)
    }

    calc()
    const observer = new ResizeObserver(calc)
    observer.observe(root)
    // The cells, not the layer (it is 0×0): a web font landing late resizes them.
    for (const cell of Array.from(measure.children)) observer.observe(cell)
    return () => observer.disconnect()
  }, [enabled, total])

  return { rootRef, measureRef, count: Math.min(count, total) }
}
