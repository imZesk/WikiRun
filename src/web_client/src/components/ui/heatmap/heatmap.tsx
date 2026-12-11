// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { createContext } from "@/lib/create-context"
import { duration } from "@/lib/motion"
import { tv } from "@/lib/tv"
import {
  Tooltip,
  TooltipDescription,
  TooltipGroup,
  TooltipHeader,
  TooltipHeaderText,
  TooltipTitle,
  TooltipValue,
} from "@/components/ui/tooltip"

/* A grid of cells shaded by value, in binned steps (dataviz colour formula): colour does one job
 * per scale. `sequential` encodes magnitude, by default on the validated one-hue `chart-seq-*`
 * ramp (seq-1 always sits nearest the surface, flipped for the dark themes), or as a tint of one
 * `color` mixed into the muted track. `diverging` encodes polarity around `midpoint` on
 * `chart-div-*`, whose hueless div-4 is the midpoint bin. A zero is a real reading (the muted
 * track); a `null` is not: a blank slot, or with `missing="hatch"` a hatched "No data" cell, so
 * a gap can never pass for zero. */

const TINT = "bg-[color-mix(in_oklab,var(--heatmap-color)_var(--heatmap-alpha),var(--muted))]"

export const heatmapVariants = tv({
  slots: {
    root: "flex min-w-0 flex-col gap-3",
    grid: "-m-1 min-w-0 overflow-x-auto overscroll-x-contain p-1",
    layout: [
      "grid w-full min-w-min",
      "grid-cols-[repeat(var(--heatmap-columns),minmax(var(--heatmap-cell-min),1fr))]",
      "has-[>[data-slot=heatmap-row-labels]]:grid-cols-[auto_repeat(var(--heatmap-columns),minmax(var(--heatmap-cell-min),1fr))]",
      "grid-rows-[repeat(var(--heatmap-rows),auto)]",
      "has-[>[data-slot=heatmap-column-labels]]:grid-rows-[auto_repeat(var(--heatmap-rows),auto)]",
      "[&:has(>[data-slot=heatmap-row-labels]):has(>[data-slot=heatmap-column-labels])>[data-slot=heatmap-corner]]:block",
    ],
    rowLabels: [
      "sticky -start-1 z-10 col-start-1 -ms-1 ps-1 [grid-row:span_var(--heatmap-rows)/-1]",
      "grid grid-rows-subgrid bg-[var(--surface,var(--background))] text-muted-foreground",
    ],
    rowLabel:
      "flex h-0 min-h-full items-center whitespace-nowrap transition-colors duration-fast ease-out data-active:text-foreground",
    corner: "sticky -start-1 z-10 col-start-1 row-start-1 -ms-1 hidden bg-[var(--surface,var(--background))]",
    columnLabels:
      "row-start-1 [grid-column:span_var(--heatmap-columns)/-1] grid grid-cols-subgrid items-end overflow-x-clip text-muted-foreground",
    columnLabel:
      "contain-inline-size whitespace-nowrap text-center tabular-nums transition-colors duration-fast ease-out data-active:text-foreground data-spill:text-start",
    cells: "[grid-column:span_var(--heatmap-columns)/-1] [grid-row:span_var(--heatmap-rows)/-1] grid grid-cols-subgrid grid-rows-subgrid",
    row: "contents",
    cell: [
      "cursor-default outline-2 outline-offset-1 outline-transparent",
      "transition-[background-color,opacity] duration-base ease-out motion-reduce:transition-none",
      "hover:outline-foreground/25 focus-visible:outline-foreground data-dimmed:opacity-25",
    ],
    missing: [
      "bg-transparent bg-[repeating-linear-gradient(135deg,var(--border)_0_1px,transparent_0_4px)]",
      "inset-ring inset-ring-border",
    ],
    legend: "flex flex-wrap items-center justify-end gap-1 text-xs text-muted-foreground",
    legendLabel: "tabular-nums",
    legendMissing: "ms-3 flex items-center gap-1",
    swatch: "shrink-0 transition-opacity duration-fast ease-out data-dimmed:opacity-25",
    empty:
      "flex min-h-32 items-center justify-center rounded-lg border border-dashed border-border p-4 text-center text-sm text-pretty text-muted-foreground",
  },
  variants: {
    color: {
      current: { root: "[--heatmap-color:currentColor]" },
      blue: { root: "[--heatmap-color:var(--color-blue-500)]" },
      brand: { root: "[--heatmap-color:var(--brand)]" },
      primary: { root: "[--heatmap-color:var(--primary)]" },
      purple: { root: "[--heatmap-color:var(--purple)]" },
      pink: { root: "[--heatmap-color:var(--pink)]" },
      teal: { root: "[--heatmap-color:var(--teal)]" },
      orange: { root: "[--heatmap-color:var(--orange)]" },
      success: { root: "[--heatmap-color:var(--success)]" },
      warning: { root: "[--heatmap-color:var(--warning)]" },
      info: { root: "[--heatmap-color:var(--info)]" },
      destructive: { root: "[--heatmap-color:var(--destructive)]" },
    },
    /** `ramp`: each level wears a validated chart token. `tint`: one hue mixed into the track. */
    fill: {
      ramp: {},
      tint: { cell: TINT, swatch: TINT },
    },
    size: {
      sm: {
        layout: "gap-0.5 [--heatmap-cell-min:--spacing(2.5)]",
        rowLabels: "pe-1.5 text-xs leading-none",
        columnLabels: "pb-1 text-xs leading-none",
        cell: "rounded-[calc(var(--radius-xs)*0.5)]",
        swatch: "size-2.5 rounded-[calc(var(--radius-xs)*0.4)]",
      },
      md: {
        layout: "gap-1 [--heatmap-cell-min:--spacing(6)]",
        rowLabels: "pe-1 text-xs",
        columnLabels: "pb-1 text-xs",
        cell: "rounded-xs",
        swatch: "size-3 rounded-[calc(var(--radius-xs)*0.6)]",
      },
    },
    aspect: {
      square: { cell: "aspect-square" },
      wide: {},
    },
    animate: {
      true: { cell: "animate-in fade-in-0 zoom-in-75 fill-mode-both duration-base ease-out motion-reduce:animate-none" },
      false: {},
    },
  },
  compoundVariants: [
    { size: "sm", aspect: "wide", class: { cell: "h-3" } },
    { size: "md", aspect: "wide", class: { cell: "h-7" } },
  ],
  defaultVariants: {
    fill: "ramp",
    size: "md",
    aspect: "square",
    animate: true,
  },
})

type HeatmapSlots = ReturnType<typeof heatmapVariants>

export type HeatmapColor =
  | "current"
  | "blue"
  | "brand"
  | "primary"
  | "purple"
  | "pink"
  | "teal"
  | "orange"
  | "success"
  | "warning"
  | "info"
  | "destructive"

export type HeatmapNormalize = "grid" | "row" | "column"

export type HeatmapScaleType = "sequential" | "diverging"

export type HeatmapMissing = "blank" | "hatch"

export interface HeatmapCell {
  row: number
  column: number
  rowLabel: string
  columnLabel: string
  /** The reading; `NaN` on a `missing` cell. */
  value: number
  /** The formatted reading, or the root's `missingLabel` on a `missing` cell. */
  formattedValue: string
  /** The scale level: 0 (the track) to `steps` on a sequential scale, 1 to `steps` on a diverging one, -1 when missing. */
  level: number
  /** True for a hatched "No data" cell (`missing="hatch"` and a `null` value). */
  missing: boolean
}

/* ------------------------------------------------------------------- scale --- */

/* Complete class strings (never concatenated) so Tailwind sees every token. Index = ramp step. */
const SEQ_FILL = [
  "",
  "bg-chart-seq-1",
  "bg-chart-seq-2",
  "bg-chart-seq-3",
  "bg-chart-seq-4",
  "bg-chart-seq-5",
  "bg-chart-seq-6",
  "bg-chart-seq-7",
] as const
const DIV_FILL = [
  "",
  "bg-chart-div-1",
  "bg-chart-div-2",
  "bg-chart-div-3",
  "bg-chart-div-4",
  "bg-chart-div-5",
  "bg-chart-div-6",
  "bg-chart-div-7",
] as const
const TRACK = "bg-muted"

/* Ramp steps per level count. Up to six levels skip seq-1 (it sits on the surface, next to the
 * track, so the lowest level would vanish) and spread over seq-2..7; seven need the whole ramp. */
const SEQ_RAMP: Record<number, number[]> = {
  1: [5],
  2: [3, 6],
  3: [2, 5, 7],
  4: [2, 4, 5, 7],
  5: [2, 3, 5, 6, 7],
  6: [2, 3, 4, 5, 6, 7],
  7: [1, 2, 3, 4, 5, 6, 7],
}
/* Diverging level counts are always odd so one level straddles the midpoint and wears div-4. */
const DIV_RAMP: Record<number, number[]> = {
  3: [2, 4, 6],
  5: [1, 2, 4, 6, 7],
  7: [1, 2, 3, 4, 5, 6, 7],
}

export interface HeatmapLevel {
  /** 0 is the sequential track (zero and below); readings sit on 1..steps. */
  level: number
  /** Lower edge of the level, in data units. */
  from: number
  /** Upper edge of the level, in data units. */
  to: number
  /** The `chart-seq-*` / `chart-div-*` ramp step, 1..7; `null` for the track and for a tint. */
  step: number | null
  /** The fill class on the ramp (`bg-chart-seq-4`, `bg-muted`); empty for a tint. */
  className: string
  /** On a tint: the share of `color` mixed into the track, 0..100. */
  alpha: number | null
}

export interface HeatmapScale {
  type: HeatmapScaleType
  domain: [number, number]
  midpoint: number
  /** Levels above the track (sequential) or in total (diverging). */
  steps: number
  /** Every level in order, the sequential track first. */
  levels: HeatmapLevel[]
  /** The level of a reading; out-of-domain values clamp to the end levels. */
  levelOf: (value: number) => number
}

export interface HeatmapScaleOptions {
  scale?: HeatmapScaleType
  domain?: readonly [number, number]
  /** Diverging baseline. Default 0. */
  midpoint?: number
  steps?: number
  /** Sequential only: tint this hue instead of using the `chart-seq` ramp. */
  color?: HeatmapColor
}

const ALPHA_FLOOR = 15
const ALPHA_CURVE = 1.3

function alphaFor(level: number, steps: number): number {
  if (level <= 0) return 0
  if (steps <= 1) return 100
  const t = (level - 1) / (steps - 1)
  return Math.round(ALPHA_FLOOR + (100 - ALPHA_FLOOR) * t ** ALPHA_CURVE)
}

function levelFor(value: number, low: number, high: number, steps: number): number {
  if (value <= 0) return 0
  if (high <= low) return steps
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)))
  return 1 + Math.round(t * (steps - 1))
}

function extent(values: readonly (number | null | undefined)[]): [number, number] {
  let low = Infinity
  let high = -Infinity
  for (const value of values) {
    if (value == null || !Number.isFinite(value)) continue
    if (value < low) low = value
    if (value > high) high = value
  }
  return Number.isFinite(low) ? [low, high] : [0, 0]
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

function resolveSteps(steps: number | undefined, type: HeatmapScaleType, tint: boolean): number {
  if (type === "diverging") {
    const n = clamp(Math.round(steps ?? 5), 3, 7)
    return n % 2 === 0 ? n + 1 : n
  }
  // Past seven classes adjacent ramp steps blur; a tint keeps its historical ten.
  return clamp(Math.round(steps ?? 4), 1, tint ? 10 : 7)
}

/**
 * Builds a binned scale from a set of readings. Sequential spans the data (or `domain`) with the
 * track for zero and below; diverging is symmetric around `midpoint`, so equal distances from the
 * baseline get equal colour weight on both arms.
 */
export function createHeatmapScale(
  values: readonly (number | null | undefined)[],
  options: HeatmapScaleOptions = {},
): HeatmapScale {
  const type = options.scale ?? "sequential"
  const tint = type === "sequential" && options.color != null
  const steps = resolveSteps(options.steps, type, tint)
  const midpoint = options.midpoint ?? 0
  const [a, b] = options.domain ?? extent(values)

  if (type === "diverging") {
    const reach = Math.max(Math.abs(midpoint - a), Math.abs(b - midpoint))
    const lo = midpoint - reach
    const hi = midpoint + reach
    const width = (hi - lo) / steps
    const ramp = DIV_RAMP[steps]
    return {
      type,
      domain: [lo, hi],
      midpoint,
      steps,
      levels: ramp.map((step, i) => ({
        level: i + 1,
        from: lo + width * i,
        to: i === steps - 1 ? hi : lo + width * (i + 1),
        step,
        className: DIV_FILL[step],
        alpha: null,
      })),
      levelOf: (value) => (width === 0 ? (steps + 1) / 2 : 1 + clamp(Math.floor((value - lo) / width), 0, steps - 1)),
    }
  }

  const [lo, hi] = a <= b ? [a, b] : [b, a]
  const span = hi - lo
  const edge = (t: number) => lo + clamp(t, 0, 1) * span
  const ramp = SEQ_RAMP[Math.min(7, steps)]
  const levels: HeatmapLevel[] = [
    { level: 0, from: Math.min(0, lo), to: 0, step: null, className: tint ? "" : TRACK, alpha: tint ? 0 : null },
  ]
  for (let k = 1; k <= steps; k++) {
    const step = tint ? null : ramp[k - 1]
    levels.push({
      level: k,
      from: steps === 1 ? lo : edge((k - 1.5) / (steps - 1)),
      to: steps === 1 ? hi : edge((k - 0.5) / (steps - 1)),
      step,
      className: step == null ? "" : SEQ_FILL[step],
      alpha: tint ? alphaFor(k, steps) : null,
    })
  }
  return {
    type,
    domain: [lo, hi],
    midpoint,
    steps,
    levels,
    levelOf: (value) => levelFor(value, lo, hi, steps),
  }
}

function computeLevels(
  matrix: (number | null)[][],
  missing: boolean[][],
  columnCount: number,
  normalize: HeatmapNormalize,
  options: HeatmapScaleOptions,
): (number | null)[][] {
  const grid = createHeatmapScale(matrix.flat(), options)
  const pinned = options.domain != null
  const rowScales = normalize === "row" && !pinned ? matrix.map((row) => createHeatmapScale(row, options)) : null
  const columnScales =
    normalize === "column" && !pinned
      ? Array.from({ length: columnCount }, (_, c) => createHeatmapScale(matrix.map((row) => row[c]), options))
      : null
  return matrix.map((row, r) =>
    row.map((value, c) => {
      if (value == null) return missing[r]?.[c] ? -1 : null
      const scale = rowScales?.[r] ?? columnScales?.[c] ?? grid
      return scale.levelOf(value)
    }),
  )
}

/* ----------------------------------------------------------------- context --- */

interface Position {
  row: number
  column: number
}

interface HeatmapContextValue {
  slots: HeatmapSlots
  matrix: (number | null)[][]
  levels: (number | null)[][]
  rowLabels: string[]
  columnLabels: string[]
  rowCount: number
  columnCount: number
  steps: number
  scale: HeatmapScale
  fill: "ramp" | "tint"
  normalize: HeatmapNormalize
  format: (value: number) => string
  label?: string
  empty?: React.ReactNode
  isEmpty: boolean
  hasMissing: boolean
  missingLabel: string
  active: Position | null
  setActive: (position: Position | null) => void
  /** The level a legend swatch points at; -1 is the "No data" swatch. */
  activeLevel: number | null
  setActiveLevel: (level: number | null) => void
}

const [HeatmapProvider, useHeatmapContext] = createContext<HeatmapContextValue>("Heatmap")

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })
const formatNumber = (value: number) => NUMBER.format(value)

function alphaStyle(alpha: number): React.CSSProperties {
  return { "--heatmap-alpha": `${alpha}%` } as React.CSSProperties
}

export interface HeatmapProps extends Omit<React.ComponentProps<"div">, "color"> {
  data: ReadonlyArray<ReadonlyArray<number | null | undefined>>
  rows?: readonly string[]
  columns?: readonly string[]
  normalize?: HeatmapNormalize
  domain?: readonly [number, number]
  /** `sequential` (magnitude) or `diverging` (polarity around `midpoint`). Default `sequential`. */
  scale?: HeatmapScaleType
  /** Diverging baseline. Default 0. */
  midpoint?: number
  steps?: number
  /** Sequential only: tint this hue into the track. Omit it for the validated `chart-seq` ramp. */
  color?: HeatmapColor
  /** How a `null` reads: a `blank` slot (default) or a hatched, focusable "No data" cell. */
  missing?: HeatmapMissing
  /** The name of a missing reading in tooltips, cell names and the legend. Default "No data". */
  missingLabel?: string
  size?: "sm" | "md"
  aspect?: "square" | "wide"
  valueFormatter?: (value: number) => string
  label?: string
  animate?: boolean
  empty?: React.ReactNode
}

export function Heatmap({
  data,
  rows,
  columns,
  normalize = "grid",
  domain,
  scale: scaleType = "sequential",
  midpoint,
  steps: stepsProp,
  color,
  missing = "blank",
  missingLabel = "No data",
  size = "md",
  aspect = "square",
  valueFormatter,
  label,
  animate = true,
  empty,
  className,
  children,
  ...props
}: HeatmapProps) {
  const [active, setActive] = React.useState<Position | null>(null)
  const [activeLevel, setActiveLevel] = React.useState<number | null>(null)

  const tint = scaleType === "sequential" && color != null
  const rowCount = data.length
  const columnCount = data.reduce((most, row) => Math.max(most, row.length), columns?.length ?? 0)
  const isEmpty = rowCount === 0 || columnCount === 0

  const { matrix, missingMask, hasMissing } = React.useMemo(() => {
    let any = false
    const mask = data.map((row) =>
      Array.from({ length: columnCount }, (_, c) => {
        // With `missing="hatch"` an explicit null is a missing reading; undefined (or a short row)
        // is a slot outside the data and stays blank.
        const gap = missing === "hatch" && c < row.length && row[c] === null
        if (gap) any = true
        return gap
      }),
    )
    return {
      matrix: data.map((row) =>
        Array.from({ length: columnCount }, (_, c) => {
          const value = row[c]
          return typeof value === "number" && Number.isFinite(value) ? value : null
        }),
      ),
      missingMask: mask,
      hasMissing: any,
    }
  }, [data, columnCount, missing])

  const domainLow = domain?.[0]
  const domainHigh = domain?.[1]
  const options = React.useMemo<HeatmapScaleOptions>(
    () => ({
      scale: scaleType,
      steps: stepsProp,
      midpoint,
      color,
      domain: domainLow != null && domainHigh != null ? [domainLow, domainHigh] : undefined,
    }),
    [scaleType, stepsProp, midpoint, color, domainLow, domainHigh],
  )

  const scale = React.useMemo(() => createHeatmapScale(matrix.flat(), options), [matrix, options])
  const levels = React.useMemo(
    () => computeLevels(matrix, missingMask, columnCount, normalize, options),
    [matrix, missingMask, columnCount, normalize, options],
  )

  const rowLabels = React.useMemo(
    () => Array.from({ length: rowCount }, (_, r) => rows?.[r] ?? `Row ${r + 1}`),
    [rows, rowCount],
  )
  const columnLabels = React.useMemo(
    () => Array.from({ length: columnCount }, (_, c) => columns?.[c] ?? `Column ${c + 1}`),
    [columns, columnCount],
  )

  const fill = tint ? "tint" : "ramp"
  const slots = heatmapVariants({ color: tint ? color : undefined, fill, size, aspect, animate })

  return (
    <HeatmapProvider
      slots={slots}
      matrix={matrix}
      levels={levels}
      rowLabels={rowLabels}
      columnLabels={columnLabels}
      rowCount={rowCount}
      columnCount={columnCount}
      steps={scale.steps}
      scale={scale}
      fill={fill}
      normalize={normalize}
      format={valueFormatter ?? formatNumber}
      label={label}
      empty={empty}
      isEmpty={isEmpty}
      hasMissing={hasMissing}
      missingLabel={missingLabel}
      active={active}
      setActive={setActive}
      activeLevel={activeLevel}
      setActiveLevel={setActiveLevel}
    >
      <div
        data-slot="heatmap"
        data-size={size}
        data-aspect={aspect}
        data-scale={scaleType}
        className={slots.root({ className })}
        {...props}
      >
        {children}
      </div>
    </HeatmapProvider>
  )
}

/* -------------------------------------------------------------------- grid --- */

export interface HeatmapGridProps extends React.ComponentProps<"div"> {
  renderTooltip?: (cell: HeatmapCell) => React.ReactNode
  cellLabel?: (cell: HeatmapCell) => string
  /** Where a grid wider than its box opens: `start` (default) or `end`, the latest columns of a timeline. */
  initialScroll?: "start" | "end"
  children?: React.ReactNode
}

function defaultTooltip(cell: HeatmapCell) {
  return (
    <TooltipHeader>
      <TooltipHeaderText>
        <TooltipTitle>{cell.rowLabel}</TooltipTitle>
        <TooltipDescription>{cell.columnLabel}</TooltipDescription>
      </TooltipHeaderText>
      <TooltipValue>{cell.formattedValue}</TooltipValue>
    </TooltipHeader>
  )
}

function defaultCellLabel(cell: HeatmapCell) {
  return `${cell.rowLabel}, ${cell.columnLabel}: ${cell.formattedValue}`
}

function edgeCell(levels: (number | null)[][], from: "start" | "end"): Position | null {
  for (let i = 0; i < levels.length; i++) {
    const found = rowEdge(levels, from === "start" ? i : levels.length - 1 - i, from)
    if (found) return found
  }
  return null
}

function stepFrom(levels: (number | null)[][], from: Position, dr: number, dc: number): Position | null {
  let row = from.row + dr
  let column = from.column + dc
  while (row >= 0 && row < levels.length && column >= 0 && column < (levels[row]?.length ?? 0)) {
    if (levels[row][column] != null) return { row, column }
    row += dr
    column += dc
  }
  return null
}

function rowEdge(levels: (number | null)[][], row: number, from: "start" | "end"): Position | null {
  const cells = levels[row] ?? []
  for (let i = 0; i < cells.length; i++) {
    const column = from === "start" ? i : cells.length - 1 - i
    if (cells[column] != null) return { row, column }
  }
  return null
}

export function HeatmapGrid({
  renderTooltip = defaultTooltip,
  cellLabel = defaultCellLabel,
  initialScroll = "start",
  className,
  children,
  ref,
  ...props
}: HeatmapGridProps) {
  const {
    slots,
    matrix,
    levels,
    rowLabels,
    columnLabels,
    rowCount,
    columnCount,
    scale,
    fill,
    format,
    label,
    empty,
    isEmpty,
    missingLabel,
    setActive,
    activeLevel,
  } = useHeatmapContext("HeatmapGrid")

  const [focused, setFocused] = React.useState<Position | null>(null)
  const boxRef = React.useRef<HTMLDivElement | null>(null)
  const setBox = React.useCallback(
    (node: HTMLDivElement | null) => {
      boxRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [ref],
  )

  // A timeline reads toward now: on a narrow screen, open on its latest columns.
  React.useLayoutEffect(() => {
    const box = boxRef.current
    if (initialScroll === "end" && box) box.scrollLeft = box.scrollWidth
  }, [initialScroll, isEmpty])

  const tabStop =
    focused && levels[focused.row]?.[focused.column] != null ? focused : edgeCell(levels, "start")

  const onHover = React.useCallback((position: Position) => setActive(position), [setActive])
  const onFocusCell = React.useCallback(
    (position: Position) => {
      setFocused(position)
      setActive(position)
    },
    [setActive],
  )

  if (isEmpty) {
    return (
      <div ref={setBox} data-slot="heatmap-grid" className={slots.grid({ className })} {...props}>
        <div data-slot="heatmap-empty" className={slots.empty()}>
          {empty ?? "No data to display"}
        </div>
      </div>
    )
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-slot=heatmap-cell]")
    if (!target) return
    const from = { row: Number(target.dataset.row), column: Number(target.dataset.column) }
    let next: Position | null
    switch (event.key) {
      case "ArrowRight":
        next = stepFrom(levels, from, 0, 1)
        break
      case "ArrowLeft":
        next = stepFrom(levels, from, 0, -1)
        break
      case "ArrowDown":
        next = stepFrom(levels, from, 1, 0)
        break
      case "ArrowUp":
        next = stepFrom(levels, from, -1, 0)
        break
      case "Home":
        next = event.ctrlKey || event.metaKey ? edgeCell(levels, "start") : rowEdge(levels, from.row, "start")
        break
      case "End":
        next = event.ctrlKey || event.metaKey ? edgeCell(levels, "end") : rowEdge(levels, from.row, "end")
        break
      default:
        return
    }
    event.preventDefault()
    if (!next) return
    const cell = event.currentTarget.querySelector<HTMLElement>(
      `[data-slot=heatmap-cell][data-row="${next.row}"][data-column="${next.column}"]`,
    )
    if (!cell) return
    cell.focus()
    const box = event.currentTarget.closest<HTMLElement>("[data-slot=heatmap-grid]")
    const labels = box?.querySelector<HTMLElement>("[data-slot=heatmap-row-labels]")
    if (box && labels) {
      const overlap = labels.getBoundingClientRect().right - cell.getBoundingClientRect().left
      if (overlap > 0) box.scrollLeft -= overlap
    }
  }

  const onPointerLeave = (event: React.PointerEvent<HTMLDivElement>) => {
    const inside = event.currentTarget.contains(document.activeElement)
    setActive(inside ? focused : null)
  }
  const onBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setActive(null)
  }

  // One merged class string per level, so every cell of a level shares it.
  const fills = new Map<number, { className: string; alpha: number | null }>()
  for (const entry of scale.levels) {
    fills.set(entry.level, {
      className: slots.cell({ class: fill === "ramp" ? entry.className : undefined }),
      alpha: entry.alpha,
    })
  }
  const missingClass = slots.cell({ class: slots.missing() })
  const blankClass = slots.cell({ class: "pointer-events-none animate-none bg-transparent" })
  const diagonal = Math.max(1, rowCount + columnCount - 2)

  return (
    <div ref={setBox} data-slot="heatmap-grid" className={slots.grid({ className })} {...props}>
      <div
        data-slot="heatmap-layout"
        className={slots.layout()}
        style={{ "--heatmap-rows": rowCount, "--heatmap-columns": columnCount } as React.CSSProperties}
      >
        <div aria-hidden data-slot="heatmap-corner" className={slots.corner()} />
        {children}
        <TooltipGroup variant="graph" touch>
          <div
            role="grid"
            aria-label={label}
            data-slot="heatmap-cells"
            className={slots.cells()}
            onKeyDown={onKeyDown}
            onPointerLeave={onPointerLeave}
            onBlur={onBlur}
          >
            {matrix.map((values, r) => (
              <div key={r} role="row" data-slot="heatmap-row" className={slots.row()}>
                {values.map((value, c) => {
                  const level = levels[r][c]
                  const isMissing = level === -1
                  const entry = level == null || isMissing ? undefined : fills.get(level)
                  return (
                    <HeatmapCellView
                      key={c}
                      row={r}
                      column={c}
                      value={value}
                      level={level}
                      missing={isMissing}
                      alpha={fill === "tint" ? (entry?.alpha ?? null) : null}
                      dimmed={activeLevel != null && level != null && level !== activeLevel}
                      rowLabel={rowLabels[r]}
                      columnLabel={columnLabels[c]}
                      format={format}
                      missingLabel={missingLabel}
                      tabbable={tabStop?.row === r && tabStop.column === c}
                      delay={`${Math.round(((r + c) / diagonal) * duration.slow)}ms`}
                      className={level == null ? blankClass : isMissing ? missingClass : (entry?.className ?? blankClass)}
                      renderTooltip={renderTooltip}
                      cellLabel={cellLabel}
                      onHover={onHover}
                      onFocusCell={onFocusCell}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </TooltipGroup>
      </div>
    </div>
  )
}

interface HeatmapCellViewProps {
  row: number
  column: number
  value: number | null
  level: number | null
  missing: boolean
  alpha: number | null
  dimmed: boolean
  rowLabel: string
  columnLabel: string
  format: (value: number) => string
  missingLabel: string
  tabbable: boolean
  delay: string
  className: string
  renderTooltip: (cell: HeatmapCell) => React.ReactNode
  cellLabel: (cell: HeatmapCell) => string
  onHover: (position: Position) => void
  onFocusCell: (position: Position) => void
}

const HeatmapCellView = React.memo(function HeatmapCellView({
  row,
  column,
  value,
  level,
  missing,
  alpha,
  dimmed,
  rowLabel,
  columnLabel,
  format,
  missingLabel,
  tabbable,
  delay,
  className,
  renderTooltip,
  cellLabel,
  onHover,
  onFocusCell,
}: HeatmapCellViewProps) {
  if (level == null || (value == null && !missing)) {
    return <div role="gridcell" data-slot="heatmap-cell" data-row={row} data-column={column} data-blank="" className={className} />
  }

  const style = { ...(alpha != null ? alphaStyle(alpha) : null), animationDelay: delay }
  const cell: HeatmapCell = {
    row,
    column,
    rowLabel,
    columnLabel,
    value: missing ? NaN : (value as number),
    formattedValue: missing ? missingLabel : format(value as number),
    level,
    missing,
  }
  const content = renderTooltip(cell)
  const node = (
    <div
      role="gridcell"
      data-slot="heatmap-cell"
      data-row={row}
      data-column={column}
      data-level={missing ? undefined : level}
      data-missing={missing ? "" : undefined}
      data-dimmed={dimmed ? "" : undefined}
      aria-label={cellLabel(cell)}
      tabIndex={tabbable ? 0 : -1}
      className={className}
      style={style}
      onPointerEnter={() => onHover({ row, column })}
      onFocus={() => onFocusCell({ row, column })}
    />
  )
  return content == null || content === false ? node : <Tooltip content={content}>{node}</Tooltip>
})

/* ------------------------------------------------------------------ labels --- */

const isBlank = (node: React.ReactNode) => node == null || node === false || node === ""

export interface HeatmapLabelsProps extends React.ComponentProps<"div"> {
  tickFormatter?: (label: string, index: number) => React.ReactNode
  interval?: number
}

export function HeatmapRowLabels({ tickFormatter, interval = 1, className, ...props }: HeatmapLabelsProps) {
  const { slots, rowLabels, active, isEmpty } = useHeatmapContext("HeatmapRowLabels")
  if (isEmpty) return null
  return (
    <div aria-hidden data-slot="heatmap-row-labels" className={slots.rowLabels({ className })} {...props}>
      {rowLabels.map((text, r) => (
        <div
          key={r}
          data-slot="heatmap-row-label"
          data-active={active?.row === r ? "" : undefined}
          className={slots.rowLabel()}
        >
          {r % Math.max(1, interval) === 0 ? (tickFormatter ? tickFormatter(text, r) : text) : null}
        </div>
      ))}
    </div>
  )
}

export function HeatmapColumnLabels({ tickFormatter, interval = 1, className, ...props }: HeatmapLabelsProps) {
  const { slots, columnLabels, active, isEmpty } = useHeatmapContext("HeatmapColumnLabels")
  if (isEmpty) return null
  const shown = columnLabels.map((text, c) =>
    c % Math.max(1, interval) === 0 ? (tickFormatter ? tickFormatter(text, c) : text) : null,
  )
  return (
    <div aria-hidden data-slot="heatmap-column-labels" className={slots.columnLabels({ className })} {...props}>
      {shown.map((node, c) => (
        <div
          key={c}
          data-slot="heatmap-column-label"
          data-active={active?.column === c ? "" : undefined}
          data-spill={c < shown.length - 1 && isBlank(shown[c + 1]) ? "" : undefined}
          className={slots.columnLabel()}
        >
          {node}
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ legend --- */

export interface HeatmapLegendProps extends React.ComponentProps<"div"> {
  /** Before the scale. Default "Less" (sequential) or the formatted low pole (diverging); `null` drops it. */
  lowLabel?: React.ReactNode
  /** After the scale. Default "More" (sequential) or the formatted high pole (diverging); `null` drops it. */
  highLabel?: React.ReactNode
  /** Beside the hatched swatch, shown only when a reading is missing. Default: the root's `missingLabel`; `null` drops it. */
  emptyLabel?: React.ReactNode
}

export function HeatmapLegend({
  lowLabel,
  highLabel,
  emptyLabel,
  className,
  onPointerLeave,
  ...props
}: HeatmapLegendProps) {
  const { slots, scale, fill, normalize, format, isEmpty, hasMissing, missingLabel, activeLevel, setActiveLevel } =
    useHeatmapContext("HeatmapLegend")
  if (isEmpty) return null

  const diverging = scale.type === "diverging"
  const low = lowLabel === undefined ? (diverging ? format(scale.domain[0]) : "Less") : lowLabel
  const high = highLabel === undefined ? (diverging ? format(scale.domain[1]) : "More") : highLabel
  const missingText = emptyLabel === undefined ? missingLabel : emptyLabel
  const readings = scale.levels.filter((entry) => entry.level > 0).length
  const summary = [
    `Colour scale: ${readings} ${readings === 1 ? "step" : "steps"}`,
    normalize !== "grid" ? ` per ${normalize}` : ` from ${format(scale.domain[0])} to ${format(scale.domain[1])}`,
    diverging ? `, centred on ${format(scale.midpoint)}` : "",
    hasMissing && missingText != null ? `; hatched cells: ${typeof missingText === "string" ? missingText : missingLabel}` : "",
  ].join("")
  const dim = (level: number) => (activeLevel != null && activeLevel !== level ? "" : undefined)

  return (
    <div
      role="img"
      aria-label={summary}
      data-slot="heatmap-legend"
      className={slots.legend({ className })}
      onPointerLeave={(event) => {
        setActiveLevel(null)
        onPointerLeave?.(event)
      }}
      {...props}
    >
      {low != null && (
        <span data-slot="heatmap-legend-label" className={slots.legendLabel({ class: "me-1" })}>
          {low}
        </span>
      )}
      {scale.levels.map((entry) => (
        <span
          key={entry.level}
          data-slot="heatmap-legend-swatch"
          data-level={entry.level}
          data-dimmed={dim(entry.level)}
          className={slots.swatch({ class: fill === "ramp" ? entry.className : undefined })}
          style={entry.alpha != null ? alphaStyle(entry.alpha) : undefined}
          onPointerEnter={() => setActiveLevel(entry.level)}
        />
      ))}
      {high != null && (
        <span data-slot="heatmap-legend-label" className={slots.legendLabel({ class: "ms-1" })}>
          {high}
        </span>
      )}
      {hasMissing && missingText != null && (
        <span data-slot="heatmap-legend-missing" className={slots.legendMissing()}>
          <span
            data-slot="heatmap-legend-swatch"
            data-missing=""
            data-dimmed={dim(-1)}
            className={slots.swatch({ class: slots.missing() })}
            onPointerEnter={() => setActiveLevel(-1)}
          />
          <span data-slot="heatmap-legend-label" className={slots.legendLabel()}>
            {missingText}
          </span>
        </span>
      )}
    </div>
  )
}
