// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { createContext } from "@/lib/create-context"
import { tv, type VariantProps } from "@/lib/tv"
import { Tooltip, TooltipGroup } from "@/components/ui/tooltip"
import {
  chartFillClass,
  chartPalette,
  chartVariants,
  ChartTooltipItem,
  type ChartColor,
  type ChartDatum,
} from "./chart"

export const categoryBarVariants = tv({
  slots: {
    root: "flex w-full flex-col gap-4",
    track:
      "flex w-full gap-0.5 overflow-hidden rounded-full transition-[clip-path] duration-slow ease-out motion-reduce:transition-none",
    segment: "h-full min-w-1 transition-[opacity,flex-grow] duration-base ease-out motion-reduce:transition-none forced-colors:forced-color-adjust-none",
    legend: "flex flex-wrap items-center gap-x-5 gap-y-2",
    legendItem: "flex items-center gap-2 text-xs transition-opacity duration-fast ease-out",
    legendLabel: "font-medium text-foreground",
    legendValue: "tabular-nums text-muted-foreground",
  },
  variants: {
    size: {
      sm: { track: "h-1.5" },
      md: { track: "h-2" },
      lg: { track: "h-3" },
    },
  },
  defaultVariants: { size: "md" },
})

interface CategoryItem {
  label: string
  value: number
  share: number
  color: ChartColor
}

interface CategoryBarContextValue {
  items: CategoryItem[]
  active: number | null
  setActive: (index: number | null) => void
  format: (value: number) => string
}

const [CategoryBarProvider, useCategoryBarContext] = createContext<CategoryBarContextValue>("CategoryBar")

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })
const PERCENT = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 })

export function formatShare(share: number): string {
  if (share > 0 && share < 0.005) return "<1%"
  return `${Math.round(share * 100)}%`
}

export interface CategoryBarProps
  extends Omit<React.ComponentProps<"div">, "children">,
    VariantProps<typeof categoryBarVariants> {
  data: ChartDatum[]
  index?: string
  dataKey?: string
  colors?: ChartColor[]
  palette?: "categorical" | "tonal"
  valueFormatter?: (value: number) => string
  tooltip?: boolean
  animate?: boolean
  label?: string
  children?: React.ReactNode
}

export function CategoryBar({
  data,
  index = "label",
  dataKey = "value",
  colors,
  palette = "categorical",
  valueFormatter,
  tooltip = true,
  animate = true,
  label,
  size,
  className,
  children,
  ...props
}: CategoryBarProps) {
  const [active, setActiveState] = React.useState<number | null>(null)
  const setActive = React.useCallback((i: number | null) => setActiveState(i), [])
  const [open, setOpen] = React.useState(!animate)
  React.useEffect(() => {
    if (!animate) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setOpen(true))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [animate])

  const items = React.useMemo<CategoryItem[]>(() => {
    // Colors follow the row: assigned over every row first, so dropping an empty one never
    // shifts the hues of the categories after it.
    const hues = chartPalette(data.length, palette)
    const colored = data.map((row, i) => ({ row, i, color: colors?.[i] ?? hues[i] }))
    const rows = colored.filter(({ row }) => typeof row[dataKey] === "number" && (row[dataKey] as number) > 0)
    const total = rows.reduce((sum, { row }) => sum + (row[dataKey] as number), 0)
    return rows.map(({ row, i, color }) => ({
      label: String(row[index] ?? i + 1),
      value: row[dataKey] as number,
      share: total > 0 ? (row[dataKey] as number) / total : 0,
      color,
    }))
  }, [data, index, dataKey, colors, palette])

  const format = valueFormatter ?? NUMBER.format
  const slots = categoryBarVariants({ size })
  const summary = items.map((item) => `${item.label} ${formatShare(item.share)}`).join(", ")

  const segments = items.map((item, i) => {
    const segment = (
      <div
        key={item.label}
        data-slot="category-bar-segment"
        className={cn(slots.segment(), chartFillClass(item.color), active != null && active !== i && "opacity-40")}
        style={{ flexGrow: item.value, flexBasis: 0 }}
        onPointerEnter={() => setActive(i)}
      />
    )
    if (!tooltip) return segment
    return (
      <Tooltip
        key={item.label}
        placement="top"
        content={
          <div className={chartVariants().tooltip()}>
            <ChartTooltipItem color={item.color} label={item.label} value={format(item.value)} />
            <ChartTooltipItem label="Share" value={PERCENT.format(item.share)} />
          </div>
        }
      >
        {segment}
      </Tooltip>
    )
  })

  return (
    <CategoryBarProvider items={items} active={active} setActive={setActive} format={format}>
      <div data-slot="category-bar" className={slots.root({ className })} {...props}>
        <div
          data-slot="category-bar-track"
          role="img"
          aria-label={label ? `${label}: ${summary}` : summary}
          className={cn(slots.track(), open ? "[clip-path:inset(0)]" : "[clip-path:inset(0_100%_0_0)]")}
          onPointerLeave={() => setActive(null)}
        >
          {tooltip ? (
            <TooltipGroup variant="graph" touch className="px-2.5 py-2" offset={[0, 10]}>
              {segments}
            </TooltipGroup>
          ) : (
            segments
          )}
        </div>
        {children}
      </div>
    </CategoryBarProvider>
  )
}

export interface CategoryBarLegendProps extends React.ComponentProps<"ul"> {
  value?: "share" | "value" | "both" | "none"
}

export function CategoryBarLegend({ value = "share", className, ...props }: CategoryBarLegendProps) {
  const { items, active, setActive, format } = useCategoryBarContext("CategoryBarLegend")
  const slots = categoryBarVariants()
  const swatch = chartVariants().swatch()
  return (
    <ul data-slot="category-bar-legend" aria-hidden className={slots.legend({ className })} {...props}>
      {items.map((item, i) => (
        <li
          key={i}
          data-slot="category-bar-legend-item"
          className={cn(slots.legendItem(), active != null && active !== i && "opacity-40")}
          onPointerEnter={() => setActive(i)}
          onPointerLeave={() => setActive(null)}
        >
          <span className={cn(swatch, chartFillClass(item.color))} />
          <span className={slots.legendLabel()}>{item.label}</span>
          {value !== "none" && (
            <span className={slots.legendValue()}>
              {value === "share"
                ? formatShare(item.share)
                : value === "value"
                  ? format(item.value)
                  : `${format(item.value)} · ${formatShare(item.share)}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
