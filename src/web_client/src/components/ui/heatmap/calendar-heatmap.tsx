// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import {
  TooltipDescription,
  TooltipHeader,
  TooltipHeaderText,
  TooltipTitle,
} from "@/components/ui/tooltip"

import {
  Heatmap,
  HeatmapColumnLabels,
  HeatmapGrid,
  HeatmapLegend,
  HeatmapRowLabels,
  type HeatmapCell,
  type HeatmapProps,
} from "./heatmap"

/* A day-by-day Heatmap, GitHub style: one column per week, one row per weekday, composed from the
 * Heatmap parts. Days before `from` and after `to` are blank slots; a day in range with no entry
 * (or a `null` value) is a hatched "No data" cell, never a zero. */

export interface CalendarHeatmapDay extends HeatmapCell {
  /** The calendar day of the cell, at local midnight. */
  date: Date
}

export interface CalendarHeatmapProps
  extends Omit<HeatmapProps, "data" | "rows" | "columns" | "normalize" | "missing"> {
  data: ReadonlyArray<{ date: string | Date; value: number | null }>
  from: Date
  to: Date
  /** First row of each week column: 0 = Sunday, 1 = Monday. Default 1. */
  weekStart?: 0 | 1
  /** BCP 47 locale for the month, weekday and date labels. Default "en-US". */
  locale?: string
  /** Render the default `HeatmapLegend` under the grid. Default true. */
  legend?: boolean
  renderTooltip?: (day: CalendarHeatmapDay) => React.ReactNode
  cellLabel?: (day: CalendarHeatmapDay) => string
}

const pad = (n: number) => String(n).padStart(2, "0")

/** A local calendar day as `YYYY-MM-DD`; an ISO date string is taken as written (no UTC shift). */
export function heatmapDayKey(date: string | Date): string {
  if (typeof date === "string") {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
    if (m) return `${m[1]}-${m[2]}-${m[3]}`
    date = new Date(date)
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const MAX_DAYS = 3700

export function CalendarHeatmap({
  data,
  from,
  to,
  weekStart = 1,
  locale = "en-US",
  legend = true,
  size = "sm",
  renderTooltip,
  cellLabel,
  children,
  ...props
}: CalendarHeatmapProps) {
  const fromKey = heatmapDayKey(from)
  const toKey = heatmapDayKey(to)

  const model = React.useMemo(() => {
    const lookup = new Map<string, number | null>()
    for (const d of data) lookup.set(heatmapDayKey(d.date), d.value)

    const [fy, fm, fd] = fromKey.split("-").map(Number)
    const days: Date[] = []
    for (let i = 0; i < MAX_DAYS; i++) {
      const d = new Date(fy, fm - 1, fd + i)
      if (heatmapDayKey(d) > toKey) break
      days.push(d)
    }

    const offset = days.length ? (days[0].getDay() - weekStart + 7) % 7 : 0
    const weeks = Math.max(1, Math.ceil((days.length + offset) / 7))
    // undefined = a slot outside the range (blank); null = a day with no reading (hatched).
    const matrix: (number | null | undefined)[][] = Array.from({ length: 7 }, () => Array(weeks).fill(undefined))
    const dates: (Date | null)[][] = Array.from({ length: 7 }, () => Array(weeks).fill(null))

    const monthFmt = new Intl.DateTimeFormat(locale, { month: "short" })
    const weekFmt = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" })
    const starts: { column: number; label: string }[] = []
    days.forEach((d, i) => {
      const slot = i + offset
      const row = slot % 7
      const column = Math.floor(slot / 7)
      const value = lookup.get(heatmapDayKey(d))
      matrix[row][column] = typeof value === "number" && Number.isFinite(value) ? value : null
      dates[row][column] = d
      // A month's label sits over its first week whose top day is already in that month.
      if (i === 0 || d.getDate() === 1) starts.push({ column: i === 0 ? 0 : column + (row > 0 ? 1 : 0), label: monthFmt.format(d) })
    })
    // A label needs about three columns of room: drop a partial lead-in month crowded by the next
    // one, and a month that only begins in the last week.
    const months = new Map(
      starts
        .filter((s, i) => {
          const next = starts[i + 1]
          if (next && next.column - s.column < 3) return false
          return s.column <= weeks - 2
        })
        .map((s) => [s.column, s.label]),
    )

    const firstOfWeek = (column: number) => {
      const anchor = days[0] ?? new Date(fy, fm - 1, fd)
      return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offset + column * 7)
    }
    const dayName = new Intl.DateTimeFormat(locale, { weekday: "short" })
    const weekdays = Array.from({ length: 7 }, (_, r) => (r + weekStart) % 7)

    return {
      matrix,
      dates,
      months,
      weekdays,
      rows: weekdays.map((dow) => dayName.format(new Date(2023, 0, 1 + dow))), // 2023-01-01 is a Sunday
      columns: Array.from({ length: weeks }, (_, c) => `Week of ${weekFmt.format(firstOfWeek(c))}`),
      hasDays: days.length > 0,
    }
  }, [data, fromKey, toKey, weekStart, locale])

  const longDate = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
    [locale],
  )

  const toDay = (cell: HeatmapCell): CalendarHeatmapDay => ({ ...cell, date: model.dates[cell.row][cell.column]! })

  return (
    <Heatmap
      data={model.hasDays ? model.matrix : []}
      rows={model.rows}
      columns={model.columns}
      missing="hatch"
      size={size}
      data-calendar=""
      {...props}
    >
      <HeatmapGrid
        initialScroll="end"
        cellLabel={(cell) => {
          const day = toDay(cell)
          return cellLabel ? cellLabel(day) : `${longDate.format(day.date)}: ${cell.formattedValue}`
        }}
        renderTooltip={(cell) => {
          const day = toDay(cell)
          if (renderTooltip) return renderTooltip(day)
          return (
            <TooltipHeader>
              <TooltipHeaderText>
                <TooltipTitle>{cell.formattedValue}</TooltipTitle>
                <TooltipDescription>{longDate.format(day.date)}</TooltipDescription>
              </TooltipHeaderText>
            </TooltipHeader>
          )
        }}
      >
        {/* Every other weekday (Mon, Wed, Fri) is enough to read the rows; each cell names its date. */}
        <HeatmapRowLabels tickFormatter={(text, r) => (model.weekdays[r] % 2 === 1 && model.weekdays[r] < 6 ? text : null)} />
        <HeatmapColumnLabels tickFormatter={(_, c) => model.months.get(c) ?? null} />
      </HeatmapGrid>
      {legend && <HeatmapLegend />}
      {children}
    </Heatmap>
  )
}
