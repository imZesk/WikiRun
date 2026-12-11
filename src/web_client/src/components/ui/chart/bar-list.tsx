// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { progressVariants } from "@/components/ui/progress"
import { tv, type VariantProps } from "@/lib/tv"

export const barListVariants = tv({
  slots: {
    root: "flex w-full flex-col gap-1",
    item: "flex",
    row: "flex min-w-0 flex-1 flex-col justify-center gap-1.5 text-left",
    header: "flex min-w-0 items-center gap-3",
    label:
      "flex min-w-0 flex-1 items-center gap-2 text-foreground [&_svg]:shrink-0 [&_svg]:text-muted-foreground [&_svg:not([class*='size-'])]:size-4",
    name: "truncate",
    value: "shrink-0 text-right font-medium tabular-nums text-foreground transition-colors duration-fast ease-out",
    share: "w-11 shrink-0 text-right tabular-nums text-muted-foreground",
    fill: "block transition-[width,background-color] duration-slow ease-out motion-reduce:transition-none",
  },
  variants: {
    size: {
      sm: { row: "min-h-9", header: "text-xs" },
      md: { row: "min-h-12", header: "text-sm" },
    },
    color: {
      "chart-1": { fill: "bg-chart-1" },
      "chart-2": { fill: "bg-chart-2" },
      "chart-3": { fill: "bg-chart-3" },
      "chart-4": { fill: "bg-chart-4" },
      "chart-5": { fill: "bg-chart-5" },
      "chart-6": { fill: "bg-chart-6" },
      "chart-7": { fill: "bg-chart-7" },
      "chart-8": { fill: "bg-chart-8" },
    },
    dimmed: {
      true: { fill: "bg-foreground/15", value: "font-normal text-muted-foreground" },
    },
    interactive: {
      true: {
        row: "-mx-2 min-h-10 cursor-pointer rounded-md px-2 outline-none transition-colors duration-fast ease-out hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-focus",
      },
    },
  },
  defaultVariants: { size: "md", color: "chart-1" },
})

export type BarListColor = NonNullable<VariantProps<typeof barListVariants>["color"]>

export interface BarListItem {
  name: string
  value: number
  href?: string
  icon?: React.ReactNode
  key?: string
}

export interface BarListProps extends Omit<React.ComponentProps<"ul">, "onSelect" | "color"> {
  data: BarListItem[]
  /** Row order. `none` keeps the order of `data`. The folded "Other" row always comes last. */
  sortOrder?: "descending" | "ascending" | "none"
  /** The one hue every bar wears (a single series). */
  color?: BarListColor
  /** Emphasis: matching rows (by `name` or `key`) keep `color`, every other row goes neutral. */
  highlight?: string | ((item: BarListItem) => boolean)
  valueFormatter?: (value: number) => string
  /** Rows to show before the tail folds into one "Other" row (a single leftover is shown as is). */
  maxItems?: number
  otherLabel?: string
  /** Adds a "% of total" column. */
  showShare?: boolean
  size?: "sm" | "md"
  /** Makes each row a button (or fires alongside an `href` link). */
  onValueChange?: (item: BarListItem) => void
  /** Accessible name of the list ("Top pages"). */
  label?: string
}

interface Row {
  item: BarListItem
  id: string
  other: boolean
}

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

/** Share of total as a whole percent; a sliver that would round to 0 reads "<1%". */
export function formatBarShare(share: number): string {
  if (share > 0 && share < 0.005) return "<1%"
  return `${Math.round(share * 100)}%`
}

export function BarList({
  data,
  sortOrder = "descending",
  color = "chart-1",
  highlight,
  valueFormatter,
  maxItems,
  otherLabel = "Other",
  showShare = false,
  size = "md",
  onValueChange,
  label,
  className,
  ...props
}: BarListProps) {
  // Bars grow from the baseline on mount: render at 0 for two frames, then let the width ease in.
  const [grown, setGrown] = React.useState(false)
  React.useEffect(() => {
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setGrown(true))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [])

  const { rows, max, total } = React.useMemo(() => {
    const sorted =
      sortOrder === "none"
        ? [...data]
        : [...data].sort((a, b) => (sortOrder === "descending" ? b.value - a.value : a.value - b.value))
    const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0)

    let shown = sorted
    let tail: BarListItem[] = []
    if (maxItems != null && maxItems >= 0 && sorted.length > maxItems + 1) {
      shown = sorted.slice(0, maxItems)
      tail = sorted.slice(maxItems)
    }

    const rows: Row[] = shown.map((item, i) => ({ item, id: item.key ?? `${item.name}-${i}`, other: false }))
    if (tail.length > 0) {
      rows.push({
        item: { name: otherLabel, value: tail.reduce((sum, item) => sum + item.value, 0) },
        id: "__other",
        other: true,
      })
    }
    const max = rows.reduce((m, row) => Math.max(m, row.item.value), 0)
    return { rows, max, total }
  }, [data, sortOrder, maxItems, otherLabel])

  const matches = React.useMemo(() => {
    if (highlight == null) return null
    if (typeof highlight === "function") return highlight
    return (item: BarListItem) => item.name === highlight || item.key === highlight
  }, [highlight])

  const format = valueFormatter ?? NUMBER.format
  const slots = barListVariants({ size, color })
  const bar = progressVariants({ size: size === "sm" ? "xs" : "sm" })

  return (
    <ul data-slot="bar-list" aria-label={label} className={slots.root({ className })} {...props}>
      {rows.map(({ item, id, other }) => {
        const dimmed = other || (matches != null && !matches(item))
        const interactive = !other && (item.href != null || onValueChange != null)
        const width = max > 0 ? (Math.max(0, item.value) / max) * 100 : 0
        const share = total > 0 ? Math.max(0, item.value) / total : 0

        const content = (
          <>
            <span data-slot="bar-list-header" className={slots.header()}>
              <span data-slot="bar-list-label" className={slots.label()}>
                {item.icon}
                <span data-slot="bar-list-name" className={slots.name()} title={item.name}>
                  {item.name}
                </span>
              </span>
              <span data-slot="bar-list-value" className={slots.value({ dimmed })}>
                {format(item.value)}
              </span>
              {showShare && (
                <span data-slot="bar-list-share" className={slots.share()}>
                  {formatBarShare(share)}
                </span>
              )}
            </span>
            <span data-slot="bar-list-bar" className={bar.track()}>
              <span
                data-slot="bar-list-fill"
                aria-hidden
                className={bar.indicator({ className: slots.fill({ dimmed }) })}
                style={{ width: grown ? `${width}%` : "0%", minWidth: grown && item.value > 0 ? 6 : undefined }}
              />
            </span>
          </>
        )

        const rowClass = slots.row({ interactive })
        let row: React.ReactNode
        if (interactive && item.href != null) {
          row = (
            <a
              data-slot="bar-list-row"
              href={item.href}
              className={rowClass}
              onClick={onValueChange ? () => onValueChange(item) : undefined}
            >
              {content}
            </a>
          )
        } else if (interactive) {
          row = (
            <button data-slot="bar-list-row" type="button" className={rowClass} onClick={() => onValueChange?.(item)}>
              {content}
            </button>
          )
        } else {
          row = (
            <div data-slot="bar-list-row" className={rowClass}>
              {content}
            </div>
          )
        }

        return (
          <li
            key={id}
            data-slot="bar-list-item"
            data-highlighted={matches != null && !dimmed ? "" : undefined}
            data-other={other ? "" : undefined}
            className={slots.item()}
          >
            {row}
          </li>
        )
      })}
    </ul>
  )
}
