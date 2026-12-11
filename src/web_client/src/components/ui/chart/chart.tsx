// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"
import { createContext } from "@/lib/create-context"
import { tv } from "@/lib/tv"
import { duration } from "@/lib/motion"
import { Tooltip, TooltipGroup } from "@/components/ui/tooltip"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"

export const chartVariants = tv({
  slots: {
    root: "relative flex w-full flex-col text-foreground",
    plot: "relative min-h-0 flex-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    svg: "absolute inset-0 size-full overflow-visible",
    tooltip: "flex min-w-36 flex-col gap-1 tabular-nums",
    legendItem:
      "relative flex items-center gap-2 rounded-xs text-xs text-muted-foreground outline-none transition-[color,opacity] duration-fast ease-out",
    swatch: "size-2.5 shrink-0 rounded-[3px] forced-colors:forced-color-adjust-none",
  },
})

/**
 * A series color. `chart-1`…`chart-8` are the validated categorical order (blue, green, pink,
 * orange, sky, purple, amber, teal), `chart-seq-*` the one-hue sequential ramp (seq-1 = lowest
 * magnitude), `chart-div-*` the diverging ramp (div-4 neutral) and `chart-good|warning|serious|
 * critical` the status set. The named hues (`blue`, `teal`, `info`…) are kept for back-compat.
 */
export type ChartColor =
  | "current"
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "chart-6"
  | "chart-7"
  | "chart-8"
  | "chart-seq-1"
  | "chart-seq-2"
  | "chart-seq-3"
  | "chart-seq-4"
  | "chart-seq-5"
  | "chart-seq-6"
  | "chart-seq-7"
  | "chart-tone-1"
  | "chart-tone-2"
  | "chart-tone-3"
  | "chart-tone-4"
  | "chart-tone-5"
  | "chart-div-1"
  | "chart-div-2"
  | "chart-div-3"
  | "chart-div-4"
  | "chart-div-5"
  | "chart-div-6"
  | "chart-div-7"
  | "chart-good"
  | "chart-warning"
  | "chart-serious"
  | "chart-critical"
  | "blue"
  | "blue-800"
  | "blue-700"
  | "blue-600"
  | "blue-400"
  | "blue-300"
  | "blue-200"
  | "brand"
  | "neutral"
  | "gray"
  | "primary"
  | "purple"
  | "pink"
  | "teal"
  | "orange"
  | "success"
  | "warning"
  | "info"
  | "destructive"

/** @internal Text (currentColor) class per series color: marks paint with `fill-current`/`stroke-current`. */
export const SERIES_TEXT: Record<ChartColor, string> = {
  current: "",
  "chart-1": "text-chart-1",
  "chart-2": "text-chart-2",
  "chart-3": "text-chart-3",
  "chart-4": "text-chart-4",
  "chart-5": "text-chart-5",
  "chart-6": "text-chart-6",
  "chart-7": "text-chart-7",
  "chart-8": "text-chart-8",
  "chart-seq-1": "text-chart-seq-1",
  "chart-seq-2": "text-chart-seq-2",
  "chart-seq-3": "text-chart-seq-3",
  "chart-seq-4": "text-chart-seq-4",
  "chart-seq-5": "text-chart-seq-5",
  "chart-seq-6": "text-chart-seq-6",
  "chart-seq-7": "text-chart-seq-7",
  "chart-tone-1": "text-chart-tone-1",
  "chart-tone-2": "text-chart-tone-2",
  "chart-tone-3": "text-chart-tone-3",
  "chart-tone-4": "text-chart-tone-4",
  "chart-tone-5": "text-chart-tone-5",
  "chart-div-1": "text-chart-div-1",
  "chart-div-2": "text-chart-div-2",
  "chart-div-3": "text-chart-div-3",
  "chart-div-4": "text-chart-div-4",
  "chart-div-5": "text-chart-div-5",
  "chart-div-6": "text-chart-div-6",
  "chart-div-7": "text-chart-div-7",
  "chart-good": "text-chart-good",
  "chart-warning": "text-chart-warning",
  "chart-serious": "text-chart-serious",
  "chart-critical": "text-chart-critical",
  blue: "text-blue-500",
  "blue-800": "text-blue-800",
  "blue-700": "text-blue-700",
  "blue-600": "text-blue-600",
  "blue-400": "text-blue-400",
  "blue-300": "text-blue-300",
  "blue-200": "text-blue-200",
  brand: "text-brand",
  neutral: "text-foreground/10",
  gray: "text-muted-foreground",
  primary: "text-primary",
  purple: "text-purple",
  pink: "text-pink",
  teal: "text-teal",
  orange: "text-orange",
  success: "text-success",
  warning: "text-warning",
  info: "text-info",
  destructive: "text-destructive",
}
/**
 * @internal The ghost (lighter) step of a series hue: a compared series, a dumbbell's "before"
 * end, and their legend and tooltip swatches. It reads `currentColor` (the series ink) and washes
 * it toward the paler side of each theme: toward the surface on light grounds, toward the
 * foreground on dark ones, where fading into the card would turn it darker than its partner and
 * sink it (in dark it still clears 3:1 against the card). Opaque, so nothing shows through it.
 */
export const GHOST = {
  fill: "fill-[color-mix(in_oklab,currentColor_40%,var(--surface,var(--background)))] dark:fill-[color-mix(in_oklab,currentColor_55%,var(--foreground))]",
  stroke:
    "stroke-[color-mix(in_oklab,currentColor_55%,var(--surface,var(--background)))] dark:stroke-[color-mix(in_oklab,currentColor_60%,var(--foreground))]",
  bg: "bg-[color-mix(in_oklab,currentColor_40%,var(--surface,var(--background)))] dark:bg-[color-mix(in_oklab,currentColor_55%,var(--foreground))]",
} as const

/** @internal Background class per series color: swatches, legend keys, HTML segments. */
export const SERIES_BG: Record<ChartColor, string> = {
  current: "bg-current",
  "chart-1": "bg-chart-1",
  "chart-2": "bg-chart-2",
  "chart-3": "bg-chart-3",
  "chart-4": "bg-chart-4",
  "chart-5": "bg-chart-5",
  "chart-6": "bg-chart-6",
  "chart-7": "bg-chart-7",
  "chart-8": "bg-chart-8",
  "chart-seq-1": "bg-chart-seq-1",
  "chart-seq-2": "bg-chart-seq-2",
  "chart-seq-3": "bg-chart-seq-3",
  "chart-seq-4": "bg-chart-seq-4",
  "chart-seq-5": "bg-chart-seq-5",
  "chart-seq-6": "bg-chart-seq-6",
  "chart-seq-7": "bg-chart-seq-7",
  "chart-tone-1": "bg-chart-tone-1",
  "chart-tone-2": "bg-chart-tone-2",
  "chart-tone-3": "bg-chart-tone-3",
  "chart-tone-4": "bg-chart-tone-4",
  "chart-tone-5": "bg-chart-tone-5",
  "chart-div-1": "bg-chart-div-1",
  "chart-div-2": "bg-chart-div-2",
  "chart-div-3": "bg-chart-div-3",
  "chart-div-4": "bg-chart-div-4",
  "chart-div-5": "bg-chart-div-5",
  "chart-div-6": "bg-chart-div-6",
  "chart-div-7": "bg-chart-div-7",
  "chart-good": "bg-chart-good",
  "chart-warning": "bg-chart-warning",
  "chart-serious": "bg-chart-serious",
  "chart-critical": "bg-chart-critical",
  blue: "bg-blue-500",
  "blue-800": "bg-blue-800",
  "blue-700": "bg-blue-700",
  "blue-600": "bg-blue-600",
  "blue-400": "bg-blue-400",
  "blue-300": "bg-blue-300",
  "blue-200": "bg-blue-200",
  brand: "bg-brand",
  neutral: "bg-foreground/10",
  gray: "bg-muted-foreground",
  primary: "bg-primary",
  purple: "bg-purple",
  pink: "bg-pink",
  teal: "bg-teal",
  orange: "bg-orange",
  success: "bg-success",
  warning: "bg-warning",
  info: "bg-info",
  destructive: "bg-destructive",
}

/** The validated categorical order. Never cycled: a ninth series folds into "Other". */
const PALETTE: ChartColor[] = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-6", "chart-7", "chart-8"]

/** What a slot past the palette falls back to: a neutral that reads as "the rest", not a ninth hue. */
const OVERFLOW_COLOR: ChartColor = "gray"

/** Ordinal steps of the sequential ramp, highest magnitude first. seq-1/2 sit too near the surface. */
const TONES: ChartColor[] = ["chart-tone-1", "chart-tone-2", "chart-tone-3", "chart-tone-4", "chart-tone-5"]

declare const process: { env: { NODE_ENV?: string } }

const warned = new Set<string>()
/** @internal A development-only console warning, printed once per message. */
export function warnOnce(message: string) {
  if (process.env.NODE_ENV === "production" || warned.has(message)) return
  warned.add(message)
  console.warn(message)
}

function warnOverflow(source: string, count: number) {
  warnOnce(
    `${source}: ${count} categories, but the chart palette has ${PALETTE.length} distinct colors. ` +
      `Slots past ${PALETTE.length} are drawn in a neutral; fold the smallest categories into "Other" instead.`,
  )
}

/** @internal The categorical color of slot `slot` (0-based), or the neutral past the eighth. */
export function seriesColorAt(slot: number): ChartColor {
  return PALETTE[slot] ?? OVERFLOW_COLOR
}

/** An ordinal ramp: `count` steps spread evenly over tone-1…tone-5, highest magnitude first. */
export function tonalRamp(count: number): ChartColor[] {
  if (count <= 0) return []
  if (count === 1) return ["chart-tone-3"]
  if (count > TONES.length)
    warnOnce(
      `Chart: a tonal ramp separates at most ${TONES.length} steps cleanly; ${count} were asked for. ` +
        `Use the categorical palette, or bin the values into fewer steps.`,
    )
  const last = TONES.length - 1
  return Array.from({ length: count }, (_, i) => TONES[Math.round((i * last) / (count - 1))])
}

export function chartPalette(count: number, palette: "categorical" | "tonal" = "categorical"): ChartColor[] {
  if (palette === "tonal") return tonalRamp(count)
  if (count > PALETTE.length) warnOverflow("Chart palette", count)
  return Array.from({ length: count }, (_, i) => seriesColorAt(i))
}

export function chartFillClass(color: ChartColor): string {
  return SERIES_BG[color]
}

/** @internal The opacity a mark recedes to while another column is active. */
export function barDim(color: ChartColor): string {
  return color === "neutral" ? "opacity-100" : "opacity-40"
}
/** @internal The lift an active neutral mark takes (a colored one holds while the rest recede). */
export function barLift(color: ChartColor): string {
  return color === "neutral" ? "text-foreground/20" : ""
}

/** @internal */
export const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })
/** @internal */
export const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })
/** @internal */
export const PERCENT = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 })

/** Marks never grow past this thickness: the band's leftover is air (dataviz "marks and anatomy"). */
const MAX_BAR_WIDTH = 24

export type ChartDatum = Record<string, number | string | null>
export interface ChartSeriesConfig {
  label?: string
  color?: ChartColor
  format?: (value: number) => string
  /**
   * @deprecated A second y-axis lets the reader's eye pair any two scales, so the crossing points
   * and slopes it shows are artefacts of where the axes were set. Draw two measures as two
   * aligned charts sharing the x-axis, or index both to 100 at the first period. Still honored.
   */
  axis?: "left" | "right"
  compare?: string
  inverted?: boolean
}
export type ChartConfig = Record<string, ChartSeriesConfig>

export type ChartCurve = "linear" | "monotone"

export type ChartBarHighlight =
  | number
  | number[]
  | "active"
  | ((datum: ChartDatum, index: number, active: number | null) => boolean)

/** @internal */
export interface ChartInsets {
  top: number
  right: number
  bottom: number
  left: number
}
type Insets = ChartInsets

/** @internal A series as the chart resolved it from `config` and the data. */
export interface ResolvedSeries {
  key: string
  label: string
  color: ChartColor
  /** The series' position in the categorical order (from `Object.keys(config)`), for textures. */
  slot: number
  format?: (value: number) => string
  axis: "left" | "right"
  compare?: string
  inverted: boolean
  ghost: boolean
  /** True when `config[key].color` names the hue; false when it came from the palette slot. */
  colorExplicit: boolean
}

/**
 * @internal What a custom-geometry part (a heatmap, a radial meter…) tells the chart when it
 * takes over the plot. Read at key-press time, so pass functions that read the latest state.
 */
export interface ChartLayoutOptions {
  /** How many items Arrow keys step through (defaults to the data rows). */
  count?: () => number
  /** The sentence the live region reads for item `index` (defaults to the row's values). */
  describe?: (index: number) => string
  /**
   * The series this layout draws, when they aren't numeric fields of the rows (a scatter's
   * groups). They become the chart's series, in config order, so `<ChartLegend />` toggles them
   * and their hues follow the config. Captured at registration: re-register when they change.
   */
  keys?: string[]
  /** `false` when the part renders its own screen-reader table, so the chart's default stands down. */
  table?: boolean
}

/** @internal The shared state every chart part reads (through `useChart`). */
export interface ChartContextValue {
  data: ChartDatum[]
  index?: string
  series: ResolvedSeries[]
  allSeries: ResolvedSeries[]
  seriesByKey: Record<string, ResolvedSeries>
  hidden: string[]
  toggleSeries: (key: string) => void
  isolateSeries: (key: string) => void
  focused: string | null
  setFocused: (key: string | null) => void
  isDimmed: (key: string) => boolean
  /** True while the active index is driven from the keyboard (shows the anchored tooltip). */
  keyboard: boolean
  /** The plot box element, for anchoring HTML (tooltips) to SVG coordinates. */
  plotNode: HTMLDivElement | null
  /** Opt-in per-slot 45°/135° texture fills (the color-independent channel). */
  texture: boolean
  /** True while a custom-geometry part has registered: cartesian chrome stands down. */
  layout: boolean
  registerLayout: (options?: ChartLayoutOptions) => () => void
  /**
   * Draws `key` as the lighter step of `of`'s hue (a ghost), so the legend and tooltip match a
   * part that shades one series off another (a dumbbell's "before" end).
   */
  registerTint: (key: string, of: string) => () => void
  morph: boolean
  partialFrom: number | null
  domain: [number, number]
  plot: Insets & { width: number; height: number }
  ready: boolean
  sparkline: boolean
  animate: boolean
  stacked: boolean
  xFor: (i: number) => number
  yFor: (v: number) => number
  yForRight: (v: number) => number
  hasRight: boolean
  baseline: number
  baselineRight: number
  ink: string
  band: number
  ticks: (count: number) => number[]
  ticksRight: (count: number) => number[]
  active: number | null
  lastActive: number
  setActive: (i: number | null) => void
  registerBars: () => () => void
  highlights: Record<string, { color: ChartColor; indices: number[] }>
  markHighlight: (key: string, color: ChartColor, indices: number[]) => () => void
  pie: { colors: ChartColor[]; dataKey: string } | null
  registerPie: (colors: ChartColor[], dataKey?: string) => () => void
  funnel: string | null
  registerFunnel: (key: string) => () => void
  registerAnnotation: () => () => void
  slots: { top: HTMLElement | null; bottom: HTMLElement | null; sr: HTMLElement | null }
  measure: () => void
}

const [ChartProvider, useChartContext] = createContext<ChartContextValue>("Chart")

/**
 * @internal The chart context, for parts built outside this file (bar list, heatmap…). Throws
 * outside a `Chart`; `consumerName` names the caller in that error.
 */
export function useChart(consumerName = "useChart"): ChartContextValue {
  return useChartContext(consumerName)
}

const ChartHostContext = React.createContext<ChartContextValue | null>(null)

export interface ChartSeriesStateOptions {
  hiddenSeries?: string[]
  defaultHiddenSeries?: string[]
  onHiddenSeriesChange?: (keys: string[]) => void
  focusedSeries?: string | null
  onFocusedSeriesChange?: (key: string | null) => void
  /** Two keys that light together (a series and the period it is compared against). */
  related?: (a: string, b: string) => boolean
}

export interface ChartSeriesState {
  hidden: string[]
  /** `keys` minus the hidden ones, in order. */
  visible: string[]
  setHidden: (keys: string[]) => void
  /** Hides or shows `key`; never hides the last visible key. */
  toggleSeries: (key: string) => void
  /** Shows `key` alone, or everything again when it already is alone. */
  isolateSeries: (key: string) => void
  focused: string | null
  setFocused: (key: string | null) => void
  /** True when another key is focused and `key` is not related to it. */
  isDimmed: (key: string) => boolean
}

/**
 * @internal The legend's hidden/focused series state (controlled or not), shared by `Chart` and
 * any standalone chart (a scatter) that keys its own series.
 */
export function useChartSeriesState(keys: string[], options: ChartSeriesStateOptions = {}): ChartSeriesState {
  const { hiddenSeries, defaultHiddenSeries, onHiddenSeriesChange, focusedSeries, onFocusedSeriesChange, related } =
    options
  const [hiddenState, setHiddenState] = React.useState<string[]>(defaultHiddenSeries ?? [])
  const hidden = hiddenSeries ?? hiddenState
  const setHidden = React.useCallback(
    (next: string[]) => {
      if (hiddenSeries === undefined) setHiddenState(next)
      onHiddenSeriesChange?.(next)
    },
    [hiddenSeries, onHiddenSeriesChange],
  )
  const keySignature = keys.join("\u0000")
  const hiddenSignature = hidden.join("\u0000")
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allKeys = React.useMemo(() => keys, [keySignature])
  const visible = React.useMemo(
    () => allKeys.filter((k) => !hidden.includes(k)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allKeys, hiddenSignature],
  )
  const [focusedState, setFocusedState] = React.useState<string | null>(null)
  const focused = focusedSeries !== undefined ? focusedSeries : focusedState
  const setFocused = React.useCallback(
    (key: string | null) => {
      if (key === focused) return
      if (focusedSeries === undefined) setFocusedState(key)
      onFocusedSeriesChange?.(key)
    },
    [focused, focusedSeries, onFocusedSeriesChange],
  )
  const toggleSeries = React.useCallback(
    (key: string) => {
      if (hidden.includes(key)) setHidden(hidden.filter((k) => k !== key))
      else if (visible.length > 1) setHidden([...hidden, key])
    },
    [hidden, visible.length, setHidden],
  )
  const isolateSeries = React.useCallback(
    (key: string) => {
      const alone = visible.length === 1 && visible[0] === key
      setHidden(alone ? [] : allKeys.filter((k) => k !== key))
    },
    [visible, allKeys, setHidden],
  )
  const isDimmed = React.useCallback(
    (key: string) => {
      if (focused == null || focused === key) return false
      return !related?.(focused, key)
    },
    [focused, related],
  )
  return React.useMemo(
    () => ({ hidden, visible, setHidden, toggleSeries, isolateSeries, focused, setFocused, isDimmed }),
    [hidden, visible, setHidden, toggleSeries, isolateSeries, focused, setFocused, isDimmed],
  )
}

export interface ChartProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  data: ChartDatum[] | number[]
  index?: string
  config?: ChartConfig
  domain?: [number, number] | "auto" | "fit"
  sparkline?: boolean
  stack?: boolean
  /**
   * `categorical` (the default, also for stacks: nominal series need distinct hues) or `tonal`,
   * an opt-in ordinal ramp for series that are ordered steps of one thing (tiers, age bands).
   */
  palette?: "categorical" | "tonal"
  /**
   * Fills bars, areas and pie slices with a per-series 45°/135° line texture, so series stay
   * apart without hue (full color-vision deficiency, grayscale print, forced colors). Opt-in.
   */
  texture?: boolean
  padding?: Partial<Insets>
  animate?: boolean
  crosshair?: boolean
  activeIndex?: number | null
  onActiveIndexChange?: (index: number | null) => void
  hiddenSeries?: string[]
  defaultHiddenSeries?: string[]
  onHiddenSeriesChange?: (keys: string[]) => void
  focusedSeries?: string | null
  onFocusedSeriesChange?: (key: string | null) => void
  partial?: boolean | number
  loading?: boolean
  empty?: React.ReactNode
  label?: string
  children?: React.ReactNode
}

function numericKeys(row: ChartDatum | undefined, index?: string): string[] {
  if (!row) return []
  return Object.keys(row).filter((k) => k !== index && typeof row[k] === "number")
}

function niceNum(range: number, round: boolean): number {
  const exp = Math.floor(Math.log10(range || 1))
  const frac = (range || 1) / 10 ** exp
  const nf = round
    ? frac < 1.5
      ? 1
      : frac < 3
        ? 2
        : frac < 7
          ? 5
          : 10
    : frac <= 1
      ? 1
      : frac <= 2
        ? 2
        : frac <= 5
          ? 5
          : 10
  return nf * 10 ** exp
}

function niceScale(min: number, max: number, count: number): { lo: number; hi: number; step: number } {
  if (min === max) max = min + 1
  const step = niceNum(niceNum(max - min, false) / Math.max(count, 1), true)
  return {
    lo: Math.floor(min / step) * step,
    hi: Math.ceil(max / step) * step,
    step,
  }
}

export function niceDomain(
  extent: [number, number],
  mode: "zero" | "fit" = "zero",
  count = 4,
): { domain: [number, number]; ticks: number[] } {
  let [min, max] = extent
  if (mode === "zero") min = Math.min(0, min)
  else {
    // A fitted band breathes: 5% of the span past each extreme (a flat series, 10% of its value),
    // so the lowest and highest marks never sit on the plot's edge, the axis line included. The
    // pad never pushes a one-signed band across zero.
    const pad = min === max ? Math.abs(min) * 0.1 || 1 : (max - min) * 0.05
    min = min >= 0 ? Math.max(0, min - pad) : min - pad
    max = max <= 0 ? Math.min(0, max + pad) : max + pad
  }
  const { lo, hi, step } = niceScale(min, max, count)
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(Number(v.toPrecision(12)))
  return { domain: [lo, hi], ticks }
}

export function autoTickInterval(
  count: number,
  spacing: number,
  labelWidth: number,
  gap = 12,
  min = 1,
): number {
  const floor = Math.max(1, Math.floor(min))
  if (count <= 1 || spacing <= 0 || labelWidth <= 0) return floor
  return Math.max(floor, Math.ceil((labelWidth + gap) / spacing))
}

export function tickShownFromEnd(i: number, count: number, step: number): boolean {
  return (count - 1 - i) % Math.max(1, step) === 0
}

interface Point {
  x: number
  y: number
}

function monotoneSlopes(points: Point[]): number[] {
  const n = points.length
  const m = new Array<number>(n).fill(0)
  if (n < 2) return m
  const secant: number[] = []
  for (let k = 0; k < n - 1; k++) {
    const h = points[k + 1].x - points[k].x
    secant.push(h ? (points[k + 1].y - points[k].y) / h : 0)
  }
  m[0] = secant[0]
  m[n - 1] = secant[n - 2]
  for (let k = 1; k < n - 1; k++) {
    m[k] = secant[k - 1] * secant[k] <= 0 ? 0 : (secant[k - 1] + secant[k]) / 2
  }
  for (let k = 0; k < n - 1; k++) {
    if (secant[k] === 0) {
      m[k] = 0
      m[k + 1] = 0
      continue
    }
    const a = m[k] / secant[k]
    const b = m[k + 1] / secant[k]
    const r = a * a + b * b
    if (r > 9) {
      const t = 3 / Math.sqrt(r)
      m[k] = t * a * secant[k]
      m[k + 1] = t * b * secant[k]
    }
  }
  return m
}

export function curveThrough(
  points: Point[],
  curve: ChartCurve = "linear",
  start: "M" | "L" = "M",
  reverse = false,
): string {
  if (!points.length) return ""
  const order = reverse ? [...points].reverse() : points
  if (curve === "linear" || points.length < 3) {
    return order.map((p, k) => `${k === 0 ? start : "L"}${p.x},${p.y}`).join(" ")
  }
  const m = monotoneSlopes(points)
  const segments: string[] = []
  for (let k = 0; k < points.length - 1; k++) {
    const p0 = points[k]
    const p1 = points[k + 1]
    const third = (p1.x - p0.x) / 3
    const c0 = `${p0.x + third},${p0.y + m[k] * third}`
    const c1 = `${p1.x - third},${p1.y - m[k + 1] * third}`
    segments.push(reverse ? `C${c1} ${c0} ${p0.x},${p0.y}` : `C${c0} ${c1} ${p1.x},${p1.y}`)
  }
  if (reverse) segments.reverse()
  return `${start}${order[0].x},${order[0].y} ${segments.join(" ")}`
}

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") return ref(node)
  if (ref) (ref as React.RefObject<T | null>).current = node
}

function useMergedRef<T>(own: React.RefObject<T | null>, theirs: React.Ref<T> | undefined) {
  return React.useCallback(
    (node: T | null) => {
      assignRef(own, node)
      const cleanup = assignRef(theirs, node)
      return () => {
        assignRef(own, null)
        if (typeof cleanup === "function") cleanup()
        else assignRef(theirs, null)
      }
    },
    [own, theirs],
  )
}

export function Chart({
  data,
  index,
  config,
  domain: domainProp = "auto",
  sparkline = false,
  stack = false,
  palette: paletteProp,
  texture = false,
  padding,
  animate = true,
  crosshair,
  activeIndex,
  onActiveIndexChange,
  hiddenSeries,
  defaultHiddenSeries,
  onHiddenSeriesChange,
  focusedSeries,
  onFocusedSeriesChange,
  partial,
  loading = false,
  empty,
  label,
  className,
  children,
  ref: refProp,
  ...props
}: ChartProps) {
  const [size, setSize] = React.useState({ width: 0, height: 0 })
  const [activeState, setActiveState] = React.useState<number | null>(null)
  const [lastActive, setLastActive] = React.useState(0)
  const [ink, setInk] = React.useState("")
  const [barLayers, setBarLayers] = React.useState(0)
  const registerBars = React.useCallback(() => {
    setBarLayers((count) => count + 1)
    return () => setBarLayers((count) => count - 1)
  }, [])
  const [pie, setPie] = React.useState<ChartContextValue["pie"]>(null)
  const registerPie = React.useCallback((colors: ChartColor[], dataKey = "value") => {
    setPie((prev) =>
      prev && prev.dataKey === dataKey && prev.colors.join() === colors.join() ? prev : { colors, dataKey },
    )
    return () => setPie(null)
  }, [])
  const [layouts, setLayouts] = React.useState(0)
  const layoutOptions = React.useRef<ChartLayoutOptions | undefined>(undefined)
  // The render-time half of the options (keys, table); the functions are read through the ref.
  const [layoutSpec, setLayoutSpec] = React.useState<{ keys?: string[]; table: boolean } | null>(null)
  const registerLayout = React.useCallback((options?: ChartLayoutOptions) => {
    layoutOptions.current = options
    const spec = { keys: options?.keys, table: options?.table !== false }
    setLayoutSpec(spec)
    setLayouts((count) => count + 1)
    return () => {
      if (layoutOptions.current === options) layoutOptions.current = undefined
      setLayoutSpec((prev) => (prev === spec ? null : prev))
      setLayouts((count) => count - 1)
    }
  }, [])
  const layout = layouts > 0
  const layoutKeys = layoutSpec?.keys
  const layoutKeySignature = layoutKeys ? layoutKeys.join("\u0000") : null
  const [tints, setTints] = React.useState<Record<string, string>>({})
  const registerTint = React.useCallback((key: string, of: string) => {
    setTints((prev) => (prev[key] === of ? prev : { ...prev, [key]: of }))
    return () =>
      setTints((prev) => {
        if (prev[key] !== of) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
  }, [])
  const [keyboard, setKeyboard] = React.useState(false)
  const [funnel, setFunnel] = React.useState<string | null>(null)
  const registerFunnel = React.useCallback((key: string) => {
    setFunnel(key)
    return () => setFunnel(null)
  }, [])
  const [annotations, setAnnotations] = React.useState(0)
  const registerAnnotation = React.useCallback(() => {
    setAnnotations((count) => count + 1)
    return () => setAnnotations((count) => count - 1)
  }, [])
  const [topSlot, setTopSlot] = React.useState<HTMLElement | null>(null)
  const [bottomSlot, setBottomSlot] = React.useState<HTMLElement | null>(null)
  const [srSlot, setSrSlot] = React.useState<HTMLElement | null>(null)
  const htmlSlots = React.useMemo(() => ({ top: topSlot, bottom: bottomSlot, sr: srSlot }), [topSlot, bottomSlot, srSlot])

  const [highlights, setHighlights] = React.useState<ChartContextValue["highlights"]>({})
  const markHighlight = React.useCallback((key: string, color: ChartColor, indices: number[]) => {
    setHighlights((prev) => {
      const current = prev[key]
      if (current && current.color === color && current.indices.join() === indices.join()) return prev
      return { ...prev, [key]: { color, indices } }
    })
    return () =>
      setHighlights((prev) => {
        if (!(key in prev)) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
  }, [])

  const plotRef = React.useRef<HTMLDivElement | null>(null)
  const [plotNode, setPlotNode] = React.useState<HTMLDivElement | null>(null)
  const plotRefCallback = React.useCallback((node: HTMLDivElement | null) => {
    plotRef.current = node
    setPlotNode(node)
  }, [])
  const measure = React.useCallback(() => {
    const el = plotRef.current
    if (!el) return
    const w = el.clientWidth
    const h = el.clientHeight
    if (!w || !h) return
    setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }))
  }, [])
  React.useEffect(() => {
    const el = plotRef.current
    if (!el) return
    const apply = (w: number, h: number) =>
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }))
    const readInk = () => setInk(getComputedStyle(el).color)
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (box) apply(box.width, box.height)
      readInk()
    })
    ro.observe(el)
    const mo = new MutationObserver(readInk)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [])

  const rows = React.useMemo<ChartDatum[]>(
    () =>
      Array.isArray(data) && typeof data[0] === "number"
        ? (data as number[]).map((value) => ({ value }))
        : (data as ChartDatum[]) ?? [],
    [data],
  )

  const palette = paletteProp ?? "categorical"
  const { allSeries, overflow } = React.useMemo(() => {
    // Color follows the entity: a key's slot comes from its place in the (unfiltered) config, so
    // a series keeps its hue when another one has no data, is hidden, or is filtered out.
    // A registered layout may declare its own series (a scatter's groups): those keys, in config
    // order, then any the config doesn't name, in the order the layout gave them.
    const own = layoutKeySignature != null ? layoutKeySignature.split("\u0000").filter(Boolean) : null
    const base = config ? Object.keys(config) : (own ?? numericKeys(rows[0], index))
    const declared = own ? [...base, ...own.filter((k) => !base.includes(k))] : base
    const keys = own
      ? declared.filter((k) => own.includes(k))
      : config
        ? declared.filter((k) => rows.some((r) => typeof r[k] === "number"))
        : declared
    const targets = new Set<string>()
    for (const key of declared) {
      const target = config?.[key]?.compare
      if (target && target !== key && declared.includes(target)) targets.add(target)
    }
    // Compared-against periods take their partner's hue, so they claim no slot of their own.
    const primary = declared.filter((key) => !targets.has(key))
    const auto = primary.filter((key) => !config?.[key]?.color)
    const tones = palette === "tonal" ? tonalRamp(auto.length) : null
    const colorOf = (key: string): ChartColor => {
      const own = config?.[key]?.color
      if (own) return own
      if (sparkline) return "current"
      const slot = auto.indexOf(key)
      return tones ? tones[slot] : seriesColorAt(slot)
    }
    const ownerOf = (key: string) => declared.find((k) => k !== key && config?.[k]?.compare === key)
    const resolved = keys.map<ResolvedSeries>((key) => {
      const cfg = config?.[key]
      const of = keys.find((k) => k !== key && config?.[k]?.compare === key)
      const owner = targets.has(key) ? ownerOf(key) : undefined
      const color = cfg?.color ?? (owner ? colorOf(owner) : colorOf(key))
      return {
        key,
        label: cfg?.label ?? key,
        color,
        slot: Math.max(0, primary.indexOf(owner ?? key)),
        format: cfg?.format,
        axis: cfg?.axis ?? "left",
        compare: cfg?.compare && keys.includes(cfg.compare) ? cfg.compare : undefined,
        inverted: cfg?.inverted ?? false,
        ghost: of !== undefined,
        colorExplicit: !!cfg?.color,
      }
    })
    // A tinted series wears its partner's hue as the lighter (ghost) step.
    for (const s of resolved) {
      const partner = tints[s.key] ? resolved.find((p) => p.key === tints[s.key]) : undefined
      if (!partner) continue
      s.color = partner.color
      s.slot = partner.slot
      s.ghost = true
    }
    return {
      allSeries: resolved,
      overflow: palette === "categorical" && !sparkline && auto.length > PALETTE.length ? auto.length : 0,
    }
  }, [rows, index, config, sparkline, palette, layoutKeySignature, tints])

  React.useEffect(() => {
    if (overflow > 0) warnOverflow("Chart", overflow)
  }, [overflow])
  const dualAxis = allSeries.some((s) => s.axis === "right")
  React.useEffect(() => {
    if (dualAxis)
      warnOnce(
        'Chart: `axis: "right"` is deprecated. A second y-axis invites false readings of where two ' +
          "measures cross; draw them as two aligned charts sharing the x-axis, or index both to 100.",
      )
  }, [dualAxis])

  const seriesByKey = React.useMemo(
    () => Object.fromEntries(allSeries.map((s) => [s.key, s])),
    [allSeries],
  )
  const related = React.useCallback(
    (a: string, b: string) => seriesByKey[a]?.compare === b || seriesByKey[b]?.compare === a,
    [seriesByKey],
  )
  const seriesKeys = React.useMemo(() => allSeries.map((s) => s.key), [allSeries])
  const { hidden, toggleSeries, isolateSeries, focused, setFocused, isDimmed } = useChartSeriesState(seriesKeys, {
    hiddenSeries,
    defaultHiddenSeries,
    onHiddenSeriesChange,
    focusedSeries,
    onFocusedSeriesChange,
    related,
  })

  const series = React.useMemo(() => allSeries.filter((s) => !hidden.includes(s.key)), [allSeries, hidden])

  const signature = `${hidden.join("|")}`
  const [seen, setSeen] = React.useState({ rows, signature })
  const [morph, setMorph] = React.useState(false)
  if (seen.rows !== rows || seen.signature !== signature) {
    setSeen({ rows, signature })
    setMorph(true)
  }
  React.useEffect(() => {
    if (!morph) return
    const timer = window.setTimeout(() => setMorph(false), duration.slow + duration.fast)
    return () => window.clearTimeout(timer)
  }, [morph, seen])

  const partialCount = partial === true ? 1 : typeof partial === "number" ? Math.max(0, Math.floor(partial)) : 0
  const partialFrom = partialCount > 0 && rows.length > 0 ? Math.max(0, rows.length - partialCount) : null

  const barSparkline = sparkline && barLayers > 0
  const pointLayout = sparkline && !barSparkline
  const fixedDomain = Array.isArray(domainProp) ? domainProp : null
  const fit = domainProp === "fit"

  const extentOf = React.useCallback(
    (subset: ResolvedSeries[]): [number, number] => {
      let min = Infinity
      let max = -Infinity
      if (stack) {
        for (const row of rows) {
          let pos = 0
          let neg = 0
          for (const s of subset) {
            const v = row[s.key]
            if (typeof v !== "number") continue
            if (v >= 0) pos += v
            else neg += v
          }
          if (pos > max) max = pos
          if (neg < min) min = neg
        }
      } else {
        for (const row of rows)
          for (const s of subset) {
            const v = row[s.key]
            if (typeof v !== "number") continue
            if (v < min) min = v
            if (v > max) max = v
          }
      }
      if (!Number.isFinite(max)) return [0, 1]
      return [Number.isFinite(min) ? min : 0, max]
    },
    [rows, stack],
  )

  const makeScale = React.useCallback(
    (ext: [number, number], allowProp: boolean): { domain: [number, number]; ticks: number[] | null } => {
      if (allowProp && fixedDomain) return { domain: fixedDomain, ticks: null }
      if (pointLayout) return { domain: ext, ticks: null }
      if (sparkline) return { domain: [Math.min(0, ext[0]), Math.max(0, ext[1])], ticks: null }
      return niceDomain(ext, fit ? "fit" : "zero")
    },
    [fixedDomain, pointLayout, sparkline, fit],
  )

  const hasRight = React.useMemo(() => series.some((s) => s.axis === "right"), [series])
  const leftScale = React.useMemo(
    () => makeScale(extentOf(series.filter((s) => s.axis !== "right")), true),
    [makeScale, extentOf, series],
  )
  const rightScale = React.useMemo(
    () => makeScale(extentOf(series.filter((s) => s.axis === "right")), false),
    [makeScale, extentOf, series],
  )
  const domain = leftScale.domain
  const niceTicks = leftScale.ticks
  const domainRight = rightScale.domain
  const niceTicksRight = rightScale.ticks

  const plotInsets: Insets = sparkline
    ? { top: 2, right: 0, bottom: 0, left: 0, ...padding }
    : { top: 8, right: 8, bottom: 8, left: 8, ...padding }
  if (annotations > 0) plotInsets.top += ANNOTATION_LANE

  const plot = {
    ...plotInsets,
    width: Math.max(0, size.width - plotInsets.left - plotInsets.right),
    height: Math.max(0, size.height - plotInsets.top - plotInsets.bottom),
  }
  const ready = plot.width > 0 && plot.height > 0 && rows.length > 0

  const n = rows.length
  const band = pointLayout ? (n > 1 ? plot.width / (n - 1) : plot.width) : plot.width / Math.max(n, 1)

  const xFor = React.useCallback(
    (i: number) =>
      pointLayout
        ? plot.left + (n > 1 ? (i / (n - 1)) * plot.width : plot.width / 2)
        : plot.left + (i + 0.5) * band,
    [pointLayout, n, plot.left, plot.width, band],
  )
  const scaleFor = React.useCallback(
    (d: [number, number]) => (v: number) =>
      plot.top + (1 - (v - d[0]) / (d[1] - d[0] || 1)) * plot.height,
    [plot.top, plot.height],
  )
  const yFor = React.useMemo(() => scaleFor(domain), [scaleFor, domain])
  const yForRight = React.useMemo(() => scaleFor(domainRight), [scaleFor, domainRight])

  const tickFor = React.useCallback(
    (nice: number[] | null, d: [number, number]) => (count: number) => {
      if (nice) return nice
      return Array.from({ length: count + 1 }, (_, i) => d[0] + ((d[1] - d[0]) * i) / count)
    },
    [],
  )
  const ticks = React.useMemo(() => tickFor(niceTicks, domain), [tickFor, niceTicks, domain])
  const ticksRight = React.useMemo(
    () => tickFor(niceTicksRight, domainRight),
    [tickFor, niceTicksRight, domainRight],
  )

  const controlled = activeIndex !== undefined
  const active = controlled ? activeIndex : activeState
  const moveActive = React.useCallback(
    (i: number | null) => {
      if (i === active) return
      if (!controlled) setActiveState(i)
      onActiveIndexChange?.(i)
    },
    [active, controlled, onActiveIndexChange],
  )
  // Pointer and legend paths: any of them hands the active index back from the keyboard.
  const setActive = React.useCallback(
    (i: number | null) => {
      setKeyboard(false)
      moveActive(i)
    },
    [moveActive],
  )

  if (active != null && active !== lastActive) setLastActive(active)

  const slots = chartVariants()

  const showCrosshair = (crosshair ?? !sparkline) && !pie && !layout
  const crosshairX = xFor(active ?? lastActive)

  const pieValues = React.useMemo(() => {
    if (!pie) return null
    return rows.map((row) => {
      const v = row[pie.dataKey]
      return typeof v === "number" && v > 0 ? v : 0
    })
  }, [pie, rows])

  const onPlotKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    const count = layoutOptions.current?.count?.() ?? rows.length
    if (count <= 0) return
    // A pie is a ring: arrows cycle its slices (skipping empty ones). An axis has ends: arrows stop.
    const step = (from: number, dir: 1 | -1): number => {
      if (!pieValues) return Math.max(0, Math.min(count - 1, from + dir))
      for (let k = 1; k <= count; k++) {
        const i = (((from + dir * k) % count) + count) % count
        if ((pieValues[i] ?? 0) > 0) return i
      }
      return from
    }
    const first = pieValues ? step(-1, 1) : 0
    const last = pieValues ? step(count, -1) : count - 1
    let next: number | null
    switch (event.key) {
      case "ArrowRight":
        next = active == null ? first : step(active, 1)
        break
      case "ArrowLeft":
        next = active == null ? last : step(active, -1)
        break
      case "Home":
        next = first
        break
      case "End":
        next = last
        break
      case "Escape":
        if (active == null) return
        next = null
        break
      default:
        return
    }
    event.preventDefault()
    setKeyboard(next != null)
    moveActive(next)
  }
  const onPlotBlur = () => {
    if (!keyboard) return
    setKeyboard(false)
    moveActive(null)
  }

  const describeActive = (i: number): string => {
    const custom = layoutOptions.current?.describe
    if (custom) return custom(i)
    const row = rows[i]
    if (!row) return ""
    const category = String(categoryOf(row, index, i))
    if (pie && pieValues) {
      const s = seriesByKey[pie.dataKey]
      const v = pieValues[i]
      const total = pieValues.reduce((a, b) => a + b, 0)
      const share = total > 0 ? `, ${PERCENT.format(v / total)}` : ""
      return `${category}: ${s?.label ?? pie.dataKey} ${(s?.format ?? defaultFormat)(v)}${share}`
    }
    const values = series
      .filter((s) => typeof row[s.key] === "number")
      .map((s) => `${s.label} ${(s.format ?? defaultFormat)(row[s.key] as number)}`)
    return values.length ? `${category}: ${values.join(", ")}` : category
  }
  const navigable = !sparkline && !loading && rows.length > 0

  const floor = plot.top + plot.height
  const baseline = pointLayout ? floor : Math.max(plot.top, Math.min(floor, yFor(0)))
  const baselineRight = pointLayout ? floor : Math.max(plot.top, Math.min(floor, yForRight(0)))

  const isEmpty = !loading && rows.length === 0

  return (
    <ChartProvider
      data={rows}
      index={index}
      series={series}
      seriesByKey={seriesByKey}
      domain={domain}
      plot={plot}
      ready={ready}
      sparkline={sparkline}
      animate={animate}
      stacked={stack}
      xFor={xFor}
      yFor={yFor}
      yForRight={yForRight}
      hasRight={hasRight}
      baseline={baseline}
      baselineRight={baselineRight}
      ink={ink}
      band={band}
      ticks={ticks}
      ticksRight={ticksRight}
      active={active}
      lastActive={lastActive}
      setActive={setActive}
      registerBars={registerBars}
      highlights={highlights}
      markHighlight={markHighlight}
      allSeries={allSeries}
      hidden={hidden}
      toggleSeries={toggleSeries}
      isolateSeries={isolateSeries}
      focused={focused}
      setFocused={setFocused}
      isDimmed={isDimmed}
      morph={morph}
      partialFrom={partialFrom}
      pie={pie}
      registerPie={registerPie}
      funnel={funnel}
      registerFunnel={registerFunnel}
      registerAnnotation={registerAnnotation}
      slots={htmlSlots}
      measure={measure}
      keyboard={keyboard}
      plotNode={plotNode}
      texture={texture}
      layout={layout}
      registerLayout={registerLayout}
      registerTint={registerTint}
    >
      <ChartHostBridge>
      <div
        ref={refProp}
        data-slot="chart"
        className={slots.root({ className })}
        aria-busy={loading || undefined}
        {...props}
      >
        <div ref={setTopSlot} data-slot="chart-legend-top" className="empty:hidden" />
        <div
          ref={plotRefCallback}
          data-slot="chart-plot"
          className={slots.plot({ className: sparkline && "focus-visible:ring-inset focus-visible:ring-offset-0" })}
          tabIndex={navigable ? 0 : undefined}
          role={navigable ? "group" : undefined}
          aria-label={navigable ? (label ?? "Chart") : undefined}
          aria-keyshortcuts={navigable ? "ArrowLeft ArrowRight Home End" : undefined}
          onKeyDown={navigable ? onPlotKeyDown : undefined}
          onBlur={navigable ? onPlotBlur : undefined}
        >
        {loading ? (
          <Skeleton data-slot="chart-skeleton" className="absolute inset-0 size-full rounded-lg" />
        ) : isEmpty ? (
          <div
            data-slot="chart-empty"
            className="absolute inset-0 flex items-center justify-center p-4 text-center"
          >
            {empty ?? <p className="text-sm text-muted-foreground">No data to display</p>}
          </div>
        ) : (
          <svg
            className={slots.svg()}
            width={size.width || undefined}
            height={size.height || undefined}
            aria-hidden
            onPointerLeave={() => setActive(null)}
          >
            {ready && showCrosshair && (
              <line
                data-slot="chart-crosshair"
                x1={crosshairX}
                x2={crosshairX}
                y1={plot.top}
                y2={plot.top + plot.height}
                strokeWidth={1}
                shapeRendering="crispEdges"
                className={cn(
                  "origin-center stroke-foreground/20 [transform-box:fill-box]",
                  "transition-[opacity,scale] duration-fast ease-out motion-reduce:transition-opacity",
                  active != null ? "scale-y-100 opacity-100" : "scale-y-90 opacity-0",
                )}
              />
            )}
            {ready ? children : null}
          </svg>
        )}
        </div>
        <div ref={setBottomSlot} data-slot="chart-legend-bottom" className="empty:hidden" />
        {navigable && (
          <div data-slot="chart-live" aria-live="polite" aria-atomic className="sr-only">
            {keyboard && active != null ? describeActive(active) : ""}
          </div>
        )}

        {!loading && !isEmpty && !sparkline && layoutSpec?.table !== false && (
          <div className="sr-only">
            <table data-slot="chart-table">
              {label && <caption>{label}</caption>}
              <thead>
                <tr>
                  <th scope="col">{index ?? "Point"}</th>
                  {series.map((s) => (
                    <th key={s.key} scope="col">
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    <th scope="row">{String((index ? row[index] : i + 1) ?? i + 1)}</th>
                    {series.map((s) => {
                      const v = row[s.key]
                      return <td key={s.key}>{typeof v === "number" ? NUMBER.format(v) : ""}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div ref={setSrSlot} data-slot="chart-notes" className="sr-only" />
      </div>
      </ChartHostBridge>
    </ChartProvider>
  )
}

function ChartHostBridge({ children }: { children: React.ReactNode }) {
  const context = useChartContext("Chart")
  return <ChartHostContext.Provider value={context}>{children}</ChartHostContext.Provider>
}

const ANNOTATION_LANE = 24

/**
 * @internal A bar as a path: square on the baseline, `radius` rounding only the value end
 * (`top` for an upward bar, `bottom` for a downward one, `none` for an inner stack segment).
 */
export function barPath(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  round: "top" | "bottom" | "none",
): string {
  const width = Math.max(0, w)
  const height = Math.max(0, h)
  const r = round === "none" ? 0 : Math.max(0, Math.min(radius, width / 2, height))
  const t = round === "top" ? r : 0
  const b = round === "bottom" ? r : 0
  const x1 = x + width
  const y1 = y + height
  return [
    `M${x},${y + t}`,
    `A${t},${t} 0 0 1 ${x + t},${y}`,
    `H${x1 - t}`,
    `A${t},${t} 0 0 1 ${x1},${y + t}`,
    `V${y1 - b}`,
    `A${b},${b} 0 0 1 ${x1 - b},${y1}`,
    `H${x + b}`,
    `A${b},${b} 0 0 1 ${x},${y1 - b}`,
    "Z",
  ].join(" ")
}

function changeOf(value: number, previous: unknown): number | null {
  if (typeof previous !== "number" || previous === 0) return null
  return (value - previous) / Math.abs(previous)
}

function categoryOf(row: ChartDatum | undefined, index: string | undefined, i: number): string | number {
  return (index ? row?.[index] : i + 1) ?? i + 1
}

function SplitClips({ x, ids }: { x: number; ids: [string, string] }) {
  const reach = 100000
  return (
    <defs>
      <clipPath id={ids[0]}>
        <rect x={-reach} y={-reach} width={reach + x} height={reach * 2} />
      </clipPath>
      <clipPath id={ids[1]}>
        <rect x={x} y={-reach} width={reach} height={reach * 2} />
      </clipPath>
    </defs>
  )
}

/**
 * @internal The partial-period hatch: a faint wash crossed by 2px stripes at 45°, in the
 * series' currentColor. Reads as "not final yet", so it stays lighter than any texture fill.
 */
export function HatchPattern({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(45)">
        <rect width={6} height={6} fill="currentColor" fillOpacity={0.16} />
        <rect width={2} height={6} fill="currentColor" fillOpacity={0.6} />
      </pattern>
    </defs>
  )
}

/**
 * @internal The texture fill of slot `slot`: lines at 45° (even slots) or their 135° mirror (odd
 * slots), the spacing widening every pair so eight slots stay apart. Tone-on-tone in the series'
 * currentColor: `solid` (bars, slices) is a full-strength body under its own lines, `wash`
 * (areas) a light body. Both read heavier than the partial hatch's faint wash.
 */
export function TexturePattern({ id, slot, weight = "solid" }: { id: string; slot: number; weight?: "solid" | "wash" }) {
  const period = 4 + 2 * Math.floor((slot % 8) / 2)
  const line = Math.max(1, period / 3)
  const solid = weight === "solid"
  return (
    <defs>
      <pattern
        id={id}
        data-slot="chart-texture"
        patternUnits="userSpaceOnUse"
        width={period}
        height={period}
        patternTransform={`rotate(${slot % 2 ? 135 : 45})`}
      >
        <rect width={period} height={period} fill="currentColor" fillOpacity={solid ? 0.55 : 0.1} />
        <rect width={line} height={period} fill="currentColor" fillOpacity={solid ? 1 : 0.5} />
      </pattern>
    </defs>
  )
}

function runsOf(data: ChartDatum[], key: string, connectNulls: boolean): number[][] {
  const runs: number[][] = []
  let run: number[] = []
  data.forEach((row, i) => {
    if (typeof row[key] === "number") run.push(i)
    else if (!connectNulls && run.length) {
      runs.push(run)
      run = []
    }
  })
  if (run.length) runs.push(run)
  return runs
}

function linePath(
  data: ChartDatum[],
  key: string,
  xFor: (i: number) => number,
  yFor: (v: number) => number,
  connectNulls = false,
  curve: ChartCurve = "linear",
): string {
  return runsOf(data, key, connectNulls)
    .map((run) => curveThrough(run.map((i) => ({ x: xFor(i), y: yFor(data[i][key] as number) })), curve))
    .join(" ")
}

function areaPath(
  data: ChartDatum[],
  key: string,
  xFor: (i: number) => number,
  yFor: (v: number) => number,
  baseline: number,
  connectNulls = false,
  curve: ChartCurve = "linear",
): string {
  return runsOf(data, key, connectNulls)
    .map((run) => {
      const first = xFor(run[0])
      const last = xFor(run[run.length - 1])
      const edge = curveThrough(run.map((i) => ({ x: xFor(i), y: yFor(data[i][key] as number) })), curve, "L")
      return `M${first},${baseline} ${edge} L${last},${baseline} Z`
    })
    .join(" ")
}

function buildAreaPaths(
  data: ChartDatum[],
  series: ResolvedSeries[],
  key: string,
  xFor: (i: number) => number,
  yFor: (v: number) => number,
  baseline: number,
  stacked: boolean,
  connectNulls: boolean,
  curve: ChartCurve = "linear",
): { band: string; line: string } {
  const bands: string[] = []
  const lines: string[] = []
  for (const run of runsOf(data, key, connectNulls)) {
    const tops: Point[] = []
    const bots: Point[] = []
    for (const i of run) {
      const x = xFor(i)
      if (stacked) {
        const r = stackedRange(data, series, i, key) as [number, number]
        tops.push({ x, y: yFor(Math.max(r[0], r[1])) })
        bots.push({ x, y: yFor(Math.min(r[0], r[1])) })
      } else {
        const yv = yFor(data[i][key] as number)
        tops.push({ x, y: Math.min(yv, baseline) })
        bots.push({ x, y: Math.max(yv, baseline) })
      }
    }
    bands.push(
      `M${tops[0].x},${tops[0].y} ${curveThrough(tops, curve, "L")} ${curveThrough(bots, curve, "L", true)} Z`,
    )
    lines.push(curveThrough(tops, curve))
  }
  return { band: bands.join(" "), line: lines.join(" ") }
}

function stackedRange(
  data: ChartDatum[],
  series: ResolvedSeries[],
  i: number,
  key: string,
): [number, number] | null {
  const v = data[i]?.[key]
  if (typeof v !== "number") return null
  let base = 0
  for (const s of series) {
    if (s.key === key) break
    const sv = data[i]?.[s.key]
    if (typeof sv === "number" && sv >= 0 === v >= 0) base += sv
  }
  return [base, base + v]
}

function isOuterSegment(data: ChartDatum[], series: ResolvedSeries[], i: number, key: string): boolean {
  const v = data[i]?.[key]
  if (typeof v !== "number") return false
  const at = series.findIndex((s) => s.key === key)
  for (const s of series.slice(at + 1)) {
    const sv = data[i]?.[s.key]
    if (typeof sv === "number" && sv !== 0 && sv >= 0 === v >= 0) return false
  }
  return true
}

/**
 * @internal The `<g>` every series' marks sit in: sets the series ink as currentColor, recedes
 * when another series is focused, and opts out of forced-colors so series stay apart there.
 */
export function SeriesGroup({
  color,
  dimmed = false,
  className,
  children,
  ...props
}: { color: ChartColor; dimmed?: boolean } & React.ComponentProps<"g">) {
  return (
    <g
      className={cn(
        SERIES_TEXT[color],
        "transition-opacity duration-fast ease-out forced-colors:forced-color-adjust-none",
        dimmed && "opacity-25",
        className,
      )}
      {...props}
    >
      {children}
    </g>
  )
}

export interface ChartLineProps extends Omit<React.ComponentProps<"path">, "d"> {
  dataKey?: string
  color?: ChartColor
  strokeWidth?: number
  hideActiveDot?: boolean
  connectNulls?: boolean
  dashed?: boolean
  markEnd?: boolean
  curve?: ChartCurve
  variant?: "default" | "comparison"
}

export function ChartLine({
  dataKey = "value",
  color,
  strokeWidth,
  hideActiveDot = false,
  connectNulls = false,
  dashed = false,
  markEnd = false,
  curve = "linear",
  variant,
  className,
  ...props
}: ChartLineProps) {
  const { data, seriesByKey, xFor, yFor, yForRight, active, lastActive, animate, hidden, isDimmed, morph, partialFrom } =
    useChartContext("ChartLine")
  const clipId = React.useId()
  if (hidden.includes(dataKey)) return null
  const series = seriesByKey[dataKey]
  const ghost = (variant ?? (series?.ghost ? "comparison" : "default")) === "comparison"
  const hue = color ?? series?.color ?? "chart-1"
  const sy = series?.axis === "right" ? yForRight : yFor
  const d = linePath(data, dataKey, xFor, sy, connectNulls, curve)
  const idx = active ?? lastActive
  const mv = data[idx]?.[dataKey] as number | undefined
  const shown = active != null && typeof mv === "number"
  const dash = ghost ? "4 4" : dashed ? "6 5" : undefined
  const draw = animate && !dash
  let endIdx = -1
  for (let i = data.length - 1; i >= 0; i--) {
    if (typeof data[i]?.[dataKey] === "number") {
      endIdx = i
      break
    }
  }
  const split = !dash && partialFrom != null && endIdx >= partialFrom
  const seamX = split ? xFor(Math.max(0, (partialFrom as number) - 1)) : 0
  const clips: [string, string] = [`${clipId}-done`, `${clipId}-open`]
  const width = strokeWidth ?? (ghost ? 1.5 : 2)
  const stroke = {
    d,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: width,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  }
  const tween = morph && "transition-[d] duration-base ease-out motion-reduce:transition-none"

  return (
    <SeriesGroup color={hue} dimmed={isDimmed(dataKey)} data-slot="chart-line" data-variant={ghost ? "comparison" : undefined}>
      {split && <SplitClips x={seamX} ids={clips} />}
      <path
        {...stroke}
        strokeDasharray={dash}
        pathLength={draw ? 1 : undefined}
        clipPath={split ? `url(#${clips[0]})` : undefined}
        className={cn(
          ghost && GHOST.stroke,
          draw && "[stroke-dasharray:1] animate-chart-draw motion-reduce:animate-none",
          tween,
          className,
        )}
        {...props}
      />
      {split && (
        <path
          {...stroke}
          strokeDasharray="2 5"
          clipPath={`url(#${clips[1]})`}
          className={cn(
            animate && "animate-in fade-in-0 fill-mode-both duration-base ease-out motion-reduce:animate-none",
            tween,
            className,
          )}
          style={animate ? { animationDelay: `${duration.slow}ms` } : undefined}
        />
      )}
      {markEnd && endIdx >= 0 && (
        <circle
          cx={xFor(endIdx)}
          cy={sy(data[endIdx][dataKey] as number)}
          r={4}
          className="fill-current stroke-[var(--surface,var(--background))]"
          strokeWidth={2}
        />
      )}
      {!hideActiveDot && typeof mv === "number" && (
        <circle
          data-slot="chart-line-dot"
          cx={xFor(idx)}
          cy={sy(mv)}
          r={4}
          strokeWidth={2}
          className={cn(
            // Filled with the series ink, ringed 2px in the surface so it lifts off the line.
            "origin-center stroke-[var(--surface,var(--background))] [transform-box:fill-box]",
            ghost ? GHOST.fill : "fill-current",
            "transition-[opacity,scale] duration-fast ease-out motion-reduce:transition-opacity",
            shown ? "scale-100 opacity-100" : "scale-[0.25] opacity-0",
          )}
        />
      )}
    </SeriesGroup>
  )
}

/** An area is a wash under its line, never a saturated block: the gradient's top stop. */
const AREA_WASH = 0.12
/** A stacked band is flat (no fade), so each band reads at its full height. */
const STACK_WASH = 0.14

export interface ChartAreaProps extends Omit<React.ComponentProps<"path">, "d"> {
  dataKey?: string
  color?: ChartColor
  connectNulls?: boolean
  curve?: ChartCurve
}

export function ChartArea({
  dataKey = "value",
  color,
  connectNulls = false,
  curve = "linear",
  className,
  ...props
}: ChartAreaProps) {
  const {
    data,
    seriesByKey,
    xFor,
    yFor,
    yForRight,
    baseline,
    baselineRight,
    animate,
    hidden,
    isDimmed,
    morph,
    partialFrom,
    texture,
  } = useChartContext("ChartArea")
  const gradientId = React.useId()
  if (hidden.includes(dataKey)) return null
  const hue = color ?? seriesByKey[dataKey]?.color ?? "chart-1"
  const textureId = `${gradientId}-texture`
  const onRight = seriesByKey[dataKey]?.axis === "right"
  const sy = onRight ? yForRight : yFor
  const base = onRight ? baselineRight : baseline
  const area = areaPath(data, dataKey, xFor, sy, base, connectNulls, curve)
  if (!area) return null
  let last = -1
  for (let i = data.length - 1; i >= 0; i--) {
    if (typeof data[i]?.[dataKey] === "number") {
      last = i
      break
    }
  }
  const split = partialFrom != null && last >= partialFrom
  const clips: [string, string] = [`${gradientId}-done`, `${gradientId}-open`]
  const fill = {
    d: area,
    fill: texture ? `url(#${textureId})` : `url(#${gradientId})`,
    className: cn(
      animate && "origin-bottom [transform-box:fill-box] animate-chart-area motion-reduce:animate-none",
      morph && "transition-[d] duration-base ease-out motion-reduce:transition-none",
      className,
    ),
  }

  return (
    <SeriesGroup color={hue} dimmed={isDimmed(dataKey)} data-slot="chart-area">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity={AREA_WASH} />
          <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
        </linearGradient>
      </defs>
      {texture && <TexturePattern id={textureId} slot={seriesByKey[dataKey]?.slot ?? 0} weight="wash" />}
      {split && <SplitClips x={xFor(Math.max(0, (partialFrom as number) - 1))} ids={clips} />}
      <path {...fill} clipPath={split ? `url(#${clips[0]})` : undefined} {...props} />
      {split && <path {...fill} clipPath={`url(#${clips[1]})`} opacity={0.45} />}
    </SeriesGroup>
  )
}

export interface ChartAreasProps extends React.ComponentProps<"g"> {
  keys?: string[]
  connectNulls?: boolean
  curve?: ChartCurve
}

export function ChartAreas({
  keys,
  connectNulls = false,
  curve = "linear",
  className,
  ...props
}: ChartAreasProps) {
  const {
    data,
    series,
    seriesByKey,
    xFor,
    yFor,
    yForRight,
    baseline,
    baselineRight,
    animate,
    stacked,
    hidden,
    isDimmed,
    morph,
    partialFrom,
    texture,
  } = useChartContext("ChartAreas")
  const drawKeys = (keys ?? series.map((s) => s.key)).filter((key) => !hidden.includes(key))
  const gradientBase = React.useId()
  const split = partialFrom != null && partialFrom < data.length
  const clips: [string, string] = [`${gradientBase}-done`, `${gradientBase}-open`]
  const tween = morph && "transition-[d] duration-base ease-out motion-reduce:transition-none"

  return (
    <g data-slot="chart-areas" className={className} {...props}>
      {split && <SplitClips x={xFor(Math.max(0, (partialFrom as number) - 1))} ids={clips} />}
      {drawKeys.map((key, j) => {
        const hue = seriesByKey[key]?.color ?? "chart-1"
        const onRight = seriesByKey[key]?.axis === "right"
        const { band, line } = buildAreaPaths(
          data,
          series,
          key,
          xFor,
          onRight ? yForRight : yFor,
          onRight ? baselineRight : baseline,
          stacked,
          connectNulls,
          curve,
        )
        if (!band) return null
        const gid = `${gradientBase}-${j}`
        const tid = `${gid}-texture`
        const bandProps = {
          d: band,
          fill: texture ? `url(#${tid})` : `url(#${gid})`,
          className: cn(
            animate && "origin-bottom [transform-box:fill-box] animate-chart-area motion-reduce:animate-none",
            tween,
          ),
        }
        const lineProps = {
          d: line,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeLinecap: "round" as const,
          strokeLinejoin: "round" as const,
        }
        return (
          <SeriesGroup key={key} color={hue} dimmed={isDimmed(key)}>
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity={stacked ? STACK_WASH : AREA_WASH} />
                <stop offset="100%" stopColor="currentColor" stopOpacity={stacked ? STACK_WASH : 0} />
              </linearGradient>
            </defs>
            {texture && <TexturePattern id={tid} slot={seriesByKey[key]?.slot ?? j} weight="wash" />}
            <path {...bandProps} clipPath={split ? `url(#${clips[0]})` : undefined} />
            {split && <path {...bandProps} clipPath={`url(#${clips[1]})`} opacity={0.45} />}
            <path
              {...lineProps}
              pathLength={animate ? 1 : undefined}
              clipPath={split ? `url(#${clips[0]})` : undefined}
              className={cn(animate && "[stroke-dasharray:1] animate-chart-draw motion-reduce:animate-none", tween)}
            />
            {split && (
              <path
                {...lineProps}
                strokeDasharray="2 5"
                clipPath={`url(#${clips[1]})`}
                className={cn(
                  animate && "animate-in fade-in-0 fill-mode-both duration-base ease-out motion-reduce:animate-none",
                  tween,
                )}
                style={animate ? { animationDelay: `${duration.slow}ms` } : undefined}
              />
            )}
          </SeriesGroup>
        )
      })}
    </g>
  )
}

export interface ChartBarProps extends Omit<React.ComponentProps<"path">, "d"> {
  dataKey?: string
  color?: ChartColor
  barRatio?: number
  /** The value-end corner radius (default 4). */
  radius?: number
  /** The thickest a bar grows, in px (default 24): past it the band's leftover is air. */
  maxBarWidth?: number
  label?: (value: number, index: number) => React.ReactNode
  highlight?: ChartBarHighlight
  highlightColor?: ChartColor
}

/** The bar class set shared by ChartBar/ChartBars: the morph tween, reduced to a fade under reduced motion. */
function barTween(morph: boolean): string {
  return morph
    ? "transition-[opacity,color,d] duration-base ease-out motion-reduce:transition-[opacity,color]"
    : "transition-[opacity,color] duration-fast ease-out"
}

const BAR_LABEL_HEIGHT = 16
const BAR_LABEL_GAP = 6

function isHighlighted(
  highlight: ChartBarHighlight | undefined,
  row: ChartDatum,
  i: number,
  active: number | null,
): boolean {
  if (highlight === undefined) return false
  if (highlight === "active") return active === i
  if (typeof highlight === "number") return highlight === i
  if (Array.isArray(highlight)) return highlight.includes(i)
  return highlight(row, i, active)
}

export function ChartBar({
  dataKey = "value",
  color,
  barRatio = 0.62,
  radius = 4,
  maxBarWidth = MAX_BAR_WIDTH,
  label,
  highlight,
  highlightColor = "primary",
  className,
  ...props
}: ChartBarProps) {
  const {
    data,
    seriesByKey,
    xFor,
    yFor,
    yForRight,
    baseline,
    baselineRight,
    band,
    active,
    animate,
    registerBars,
    markHighlight,
    hidden,
    isDimmed,
    morph,
    partialFrom,
    texture,
  } = useChartContext("ChartBar")
  const hatchId = React.useId()
  const textureId = `${hatchId}-texture`
  React.useLayoutEffect(registerBars, [registerBars])
  const lit =
    highlight === undefined
      ? ""
      : data
          .flatMap((row, i) => (typeof row[dataKey] === "number" && isHighlighted(highlight, row, i, active) ? [i] : []))
          .join(",")
  React.useLayoutEffect(() => {
    if (!lit) return
    return markHighlight(dataKey, highlightColor, lit.split(",").map(Number))
  }, [markHighlight, dataKey, highlightColor, lit])
  if (hidden.includes(dataKey)) return null
  const hue = color ?? seriesByKey[dataKey]?.color ?? "chart-1"
  const onRight = seriesByKey[dataKey]?.axis === "right"
  const sy = onRight ? yForRight : yFor
  const base = onRight ? baselineRight : baseline
  const width = Math.min(band * barRatio, maxBarWidth)
  const n = data.length
  const dims = highlight !== "active"

  return (
    <SeriesGroup color={hue} dimmed={isDimmed(dataKey)} data-slot="chart-bar">
      {partialFrom != null && <HatchPattern id={hatchId} />}
      {texture && <TexturePattern id={textureId} slot={seriesByKey[dataKey]?.slot ?? 0} />}
      {data.map((row, i) => {
        const v = row[dataKey]
        if (typeof v !== "number") return null
        const y = sy(v)
        const top = Math.min(y, base)
        const h = Math.abs(y - base)
        const negative = v < 0
        const delay = `${(i / Math.max(n, 1)) * duration.slow}ms`
        const on = isHighlighted(highlight, row, i, active)
        const ink = on ? highlightColor : hue
        const open = partialFrom != null && i >= partialFrom
        // The texture's ink is the series'; a highlighted bar wears its own hue, so stays solid.
        const textured = texture && !on
        return (
          <React.Fragment key={i}>
            <path
              d={barPath(xFor(i) - width / 2, top, width, h, radius, negative ? "bottom" : "top")}
              {...props}
              fill={open ? `url(#${hatchId})` : textured ? `url(#${textureId})` : undefined}
              className={cn(
                !open && !textured && "fill-current",
                barTween(morph),
                on && SERIES_TEXT[highlightColor],
                active === i && !on && barLift(hue),
                active != null && active !== i && dims ? barDim(ink) : "opacity-100",
                animate &&
                  cn(
                    negative ? "origin-top" : "origin-bottom",
                    "[transform-box:fill-box] animate-chart-bar motion-reduce:animate-none",
                  ),
                className,
              )}
              style={animate ? { animationDelay: delay, ...props.style } : props.style}
            />
            {label && (
              <foreignObject
                x={xFor(i) - band / 2}
                y={negative ? top + h + BAR_LABEL_GAP : top - BAR_LABEL_GAP - BAR_LABEL_HEIGHT}
                width={band}
                height={BAR_LABEL_HEIGHT}
                className="pointer-events-none overflow-visible"
              >
                <div
                  data-slot="chart-bar-label"
                  className={cn(
                    "flex h-full items-center justify-center gap-1 whitespace-nowrap text-[11px] font-medium leading-none tabular-nums text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0",
                    animate && "animate-in fade-in-0 fill-mode-both duration-slow ease-out motion-reduce:animate-none",
                  )}
                  style={animate ? { animationDelay: delay } : undefined}
                >
                  {label(v, i)}
                </div>
              </foreignObject>
            )}
          </React.Fragment>
        )
      })}
    </SeriesGroup>
  )
}

export interface ChartBarsProps extends Omit<React.ComponentProps<"path">, "d"> {
  keys?: string[]
  barRatio?: number
  /** The value-end corner radius (default 4). */
  radius?: number
  /** The thickest one bar (or one stack) grows, in px (default 24). */
  maxBarWidth?: number
}

export function ChartBars({
  keys,
  barRatio = 0.7,
  radius = 4,
  maxBarWidth = MAX_BAR_WIDTH,
  className,
  ...props
}: ChartBarsProps) {
  const {
    data,
    series,
    seriesByKey,
    xFor,
    yFor,
    yForRight,
    baseline,
    baselineRight,
    band,
    active,
    animate,
    stacked,
    registerBars,
    hidden,
    isDimmed,
    morph,
    partialFrom,
    texture,
  } = useChartContext("ChartBars")
  const hatchBase = React.useId()
  React.useLayoutEffect(registerBars, [registerBars])
  const drawKeys = (keys ?? series.map((s) => s.key)).filter((key) => !hidden.includes(key))
  const count = Math.max(drawKeys.length, 1)
  // Each bar caps at maxBarWidth; a capped group closes up around its centre instead of
  // spreading thin bars across the band.
  const fullGroup = band * barRatio
  const barWidth = stacked ? Math.min(fullGroup, maxBarWidth) : Math.min((fullGroup / count) * 0.82, maxBarWidth)
  const slot = stacked ? barWidth : Math.min(fullGroup / count, barWidth / 0.82)
  const groupWidth = stacked ? barWidth : slot * count
  const segGap = stacked ? 2 : 0
  const n = data.length

  return (
    <g data-slot="chart-bars">
      {drawKeys.map((key, j) => {
        const onRight = seriesByKey[key]?.axis === "right"
        const sy = onRight ? yForRight : yFor
        const base = onRight ? baselineRight : baseline
        const hue = seriesByKey[key]?.color ?? "chart-1"
        const ghost = !stacked && seriesByKey[key]?.ghost
        const hatchId = `${hatchBase}-${j}`
        const textureId = `${hatchBase}-${j}-texture`
        return (
        // A ghost paints its solid bars in the ghost step; patterned ones (texture, hatched
        // partial period) keep the 40% fade, since the pattern draws in the series ink.
        <SeriesGroup
          key={key}
          color={hue}
          dimmed={isDimmed(key)}
          opacity={ghost && (texture || partialFrom != null) ? 0.4 : undefined}
        >
          {partialFrom != null && <HatchPattern id={hatchId} />}
          {texture && <TexturePattern id={textureId} slot={seriesByKey[key]?.slot ?? j} />}
          {data.map((row, i) => {
            const v = row[key]
            if (typeof v !== "number") return null
            const negative = v < 0
            let top: number
            let h: number
            let round: "top" | "bottom" | "none" = negative ? "bottom" : "top"
            if (stacked) {
              const r = stackedRange(data, series, i, key)
              if (!r) return null
              const ya = sy(r[0])
              const yb = sy(r[1])
              top = Math.min(ya, yb)
              const seam = r[0] === 0 ? 0 : segGap
              h = Math.max(0, Math.abs(ya - yb) - seam)
              if (negative) top += seam
              if (!isOuterSegment(data, series, i, key)) round = "none"
            } else {
              const yv = sy(v)
              top = Math.min(yv, base)
              h = Math.abs(yv - base)
            }
            const x = stacked
              ? xFor(i) - groupWidth / 2
              : xFor(i) - groupWidth / 2 + j * slot + (slot - barWidth) / 2
            const open = partialFrom != null && i >= partialFrom
            return (
              <path
                key={i}
                d={barPath(x, top, barWidth, h, radius, round)}
                {...props}
                fill={open ? `url(#${hatchId})` : texture ? `url(#${textureId})` : undefined}
                className={cn(
                  !open && !texture && (ghost && partialFrom == null ? GHOST.fill : "fill-current"),
                  barTween(morph),
                  active === i && barLift(hue),
                  active != null && active !== i ? barDim(hue) : "opacity-100",
                  animate &&
                    cn(
                      negative ? "origin-top" : "origin-bottom",
                      "[transform-box:fill-box] animate-chart-bar motion-reduce:animate-none",
                    ),
                  className,
                )}
                style={
                  animate
                    ? { animationDelay: `${(i / Math.max(n, 1)) * duration.slow}ms`, ...props.style }
                    : props.style
                }
              />
            )
          })}
        </SeriesGroup>
        )
      })}
    </g>
  )
}

export interface ChartGridProps extends React.ComponentProps<"g"> {
  rows?: number
  showVertical?: boolean
  baseline?: boolean
}

export function ChartGrid({ rows = 4, showVertical = false, baseline = true, className, ...props }: ChartGridProps) {
  const { plot, ticks, data, xFor, yFor, layout } = useChartContext("ChartGrid")
  if (layout) return null
  const left = plot.left
  const right = plot.left + plot.width
  return (
    <g data-slot="chart-grid" className={cn("stroke-border", className)} {...props}>
      {ticks(rows).map((t, i) => {
        const y = yFor(t)
        return (
          <line
            key={`h${i}`}
            x1={left}
            x2={right}
            y1={y}
            y2={y}
            data-baseline={baseline && t === 0 ? "" : undefined}
            className={baseline && t === 0 ? "stroke-foreground/20" : undefined}
          />
        )
      })}
      {showVertical &&
        data.map((_, i) => (
          <line key={`v${i}`} x1={xFor(i)} x2={xFor(i)} y1={plot.top} y2={plot.top + plot.height} />
        ))}
    </g>
  )
}

export interface ChartAxisProps extends React.ComponentProps<"g"> {
  tickFormatter?: (value: string | number, index: number) => string
  interval?: number | "auto"
  minTickGap?: number
  minInterval?: number
  label?: string
}

const AXIS_TITLE_GAP = 20

export function ChartXAxis({
  tickFormatter,
  interval = 1,
  minTickGap = 12,
  minInterval = 1,
  label: title,
  className,
  ref,
  ...props
}: ChartAxisProps) {
  const { data, index, xFor, plot, band, active, layout } = useChartContext("ChartXAxis")
  const baseline = plot.top + plot.height
  const auto = interval === "auto"
  const labels = data.map((row, i) => {
    const raw = (index ? row[index] : i + 1) ?? i + 1
    return tickFormatter ? tickFormatter(raw, i) : String(raw)
  })

  const groupRef = React.useRef<SVGGElement>(null)
  const axisRef = useMergedRef(groupRef, ref)
  const [labelWidth, setLabelWidth] = React.useState(0)
  const signature = auto ? labels.join("\n") : ""
  React.useLayoutEffect(() => {
    const group = groupRef.current
    if (!auto || !group) return
    let live = true
    const measure = () => {
      if (!live) return
      let widest = 0
      group.querySelectorAll<SVGTextElement>("text:not([data-slot=chart-axis-title])").forEach((text) => {
        if (typeof text.getComputedTextLength === "function") {
          widest = Math.max(widest, text.getComputedTextLength())
        }
      })
      setLabelWidth((prev) => (Math.abs(prev - widest) < 0.5 ? prev : widest))
    }
    measure()
    document.fonts?.ready.then(measure)
    return () => {
      live = false
    }
  }, [auto, signature, className])
  const step = auto ? autoTickInterval(data.length, band, labelWidth, minTickGap, minInterval) : interval
  if (layout) return null

  return (
    <g
      ref={axisRef}
      data-slot="chart-x-axis"
      className={cn("fill-muted-foreground text-[11px] tabular-nums", className)}
      {...props}
    >
      {labels.map((label, i) => {
        const shown = auto ? tickShownFromEnd(i, data.length, step) : i % interval === 0
        if (!shown && !auto) return null
        return (
          <text
            key={i}
            x={xFor(i)}
            y={baseline + 16}
            textAnchor="middle"
            visibility={shown ? undefined : "hidden"}
            className={cn("transition-[fill] duration-fast ease-out", active === i && "fill-foreground")}
          >
            {label}
          </text>
        )
      })}
      {title && (
        <text
          data-slot="chart-axis-title"
          x={plot.left + plot.width / 2}
          y={baseline + 16 + AXIS_TITLE_GAP}
          textAnchor="middle"
          className="text-xs font-medium"
        >
          {title}
        </text>
      )}
    </g>
  )
}

export interface ChartYAxisProps extends React.ComponentProps<"g"> {
  count?: number
  tickFormatter?: (value: number) => string
  side?: "left" | "right"
  label?: string
}

export function ChartYAxis({ count = 4, tickFormatter, side = "left", label: title, className, ...props }: ChartYAxisProps) {
  const { ticks, ticksRight, yFor, yForRight, plot, layout } = useChartContext("ChartYAxis")
  if (layout) return null
  const right = side === "right"
  const scaleY = right ? yForRight : yFor
  const x = right ? plot.left + plot.width + 8 : plot.left - 8
  const titleX = right ? plot.left + plot.width + plot.right - 6 : 6
  const titleY = plot.top + plot.height / 2
  return (
    <g
      data-slot="chart-y-axis"
      className={cn("fill-muted-foreground text-[11px] tabular-nums", className)}
      {...props}
    >
      {(right ? ticksRight : ticks)(count).map((t, i) => (
        <text key={i} x={x} y={scaleY(t) + 3} textAnchor={right ? "start" : "end"}>
          {tickFormatter ? tickFormatter(t) : COMPACT.format(t)}
        </text>
      ))}
      {title && (
        <text
          data-slot="chart-axis-title"
          x={titleX}
          y={titleY}
          textAnchor="middle"
          dominantBaseline="text-before-edge"
          transform={`rotate(${right ? 90 : -90} ${titleX} ${titleY})`}
          className="text-xs font-medium"
        >
          {title}
        </text>
      )}
    </g>
  )
}

export interface ChartReferenceLineProps extends Omit<React.ComponentProps<"line">, "x" | "y"> {
  y?: number
  x?: number
  label?: string
  variant?: "dashed" | "solid"
  color?: ChartColor
}

export function ChartReferenceLine({
  y,
  x,
  label,
  variant = "dashed",
  color,
  className,
  ...props
}: ChartReferenceLineProps) {
  const { plot, xFor, yFor } = useChartContext("ChartReferenceLine")
  if (y == null && x == null) return null
  const left = plot.left
  const right = plot.left + plot.width
  const top = plot.top
  const bottom = plot.top + plot.height
  const isH = y != null
  const yPix = y != null ? yFor(y) : 0
  const xPix = xFor(x ?? 0)

  return (
    <g
      data-slot="chart-reference-line"
      className={cn(color ? SERIES_TEXT[color] : "text-muted-foreground", className)}
    >
      <line
        x1={isH ? left : xPix}
        x2={isH ? right : xPix}
        y1={isH ? yPix : top}
        y2={isH ? yPix : bottom}
        stroke="currentColor"
        strokeWidth={1}
        strokeDasharray={variant === "dashed" ? "5 4" : undefined}
        className="opacity-70"
        {...props}
      />
      {label && (
        <text
          x={isH ? right : xPix}
          y={isH ? yPix - 5 : top - 5}
          textAnchor={isH ? "end" : "middle"}
          // Text never wears the data color: the rule carries the hue, its label stays ink.
          className="fill-muted-foreground text-[10px] font-medium"
        >
          {label}
        </text>
      )}
    </g>
  )
}

/** @internal The value format every part falls back to (en-US, up to two decimals). */
export function defaultFormat(v: number): string {
  return NUMBER.format(v)
}

function formatChange(change: number): string {
  const sign = change > 0 ? "+" : change < 0 ? "−" : ""
  return `${sign}${PERCENT.format(Math.abs(change))}`
}

export interface ChartTooltipProps {
  valueFormatter?: (value: number) => string
  labelFormatter?: (value: string | number, datum: ChartDatum, index: number) => React.ReactNode
  footer?: (datum: ChartDatum, index: number) => React.ReactNode
  sort?: "none" | "desc" | "asc"
  total?: boolean | string
  maxItems?: number
  partialLabel?: React.ReactNode
  className?: string
}

export interface ChartTooltipItemProps extends Omit<React.ComponentProps<"span">, "children"> {
  color?: ChartColor
  label: React.ReactNode
  value: React.ReactNode
  change?: number | null
  inverted?: boolean
  ghost?: boolean
  dimmed?: boolean
}

export function ChartTooltipItem({
  color,
  label,
  value,
  change,
  inverted = false,
  ghost = false,
  dimmed = false,
  className,
  ...props
}: ChartTooltipItemProps) {
  const ink = React.useContext(ChartHostContext)?.ink ?? ""
  const slots = chartVariants()
  const good = change != null && (inverted ? change < 0 : change > 0)
  const bad = change != null && (inverted ? change > 0 : change < 0)
  return (
    <span
      data-slot="chart-tooltip-item"
      className={cn(
        "flex items-center gap-2 text-xs transition-opacity duration-fast ease-out",
        dimmed && "opacity-45",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          slots.swatch(),
          "size-2 rounded-[2px]",
          color && color !== "current" && (ghost ? cn(SERIES_TEXT[color], GHOST.bg) : SERIES_BG[color]),
          ghost && (!color || color === "current") && "opacity-40",
        )}
        style={color === "current" ? { backgroundColor: ink || "currentColor" } : undefined}
      />
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto flex items-baseline gap-2 pl-4">
        {change != null && (
          <span
            data-slot="chart-tooltip-change"
            className={cn(
              "text-[11px] font-medium",
              good ? "text-success-strong" : bad ? "text-destructive-strong" : "text-muted-foreground",
            )}
          >
            {formatChange(change)}
          </span>
        )}
        <span className="font-medium text-popover-foreground">{value}</span>
      </span>
    </span>
  )
}

export function ChartTooltip({
  valueFormatter = defaultFormat,
  labelFormatter,
  footer,
  sort = "none",
  total,
  maxItems,
  partialLabel = "In progress",
  className,
}: ChartTooltipProps) {
  const {
    data,
    index,
    series,
    xFor,
    plot,
    band,
    active,
    keyboard,
    plotNode,
    setActive,
    highlights,
    isDimmed,
    partialFrom,
    funnel,
    pie,
    layout,
  } = useChartContext("ChartTooltip")
  if (pie || layout) return null
  const slots = chartVariants()
  const left = plot.left
  const top = plot.top
  const bottom = plot.top + plot.height

  const contentFor = (row: ChartDatum, i: number) => {
    const heading = labelFormatter
      ? labelFormatter(categoryOf(row, index, i), row, i)
      : String(categoryOf(row, index, i))
    const extra = footer?.(row, i)
    const open = partialFrom != null && i >= partialFrom

    const plotted = series.filter((s) => typeof row[s.key] === "number")
    const groups: ResolvedSeries[][] = []
    const placed = new Set<string>()
    for (const s of plotted) {
      if (placed.has(s.key)) continue
      if (s.ghost && plotted.some((p) => p.compare === s.key)) continue
      const group = [s]
      placed.add(s.key)
      const partner = s.compare ? plotted.find((p) => p.key === s.compare) : undefined
      if (partner) {
        group.push(partner)
        placed.add(partner.key)
      }
      groups.push(group)
    }
    if (sort !== "none") {
      const dir = sort === "desc" ? -1 : 1
      groups.sort((a, b) => dir * ((row[a[0].key] as number) - (row[b[0].key] as number)))
    }
    const ordered = groups.flat()
    const shown = maxItems != null ? ordered.slice(0, Math.max(0, maxItems)) : ordered
    const folded = ordered.length - shown.length
    const sum = plotted.filter((s) => !s.ghost).reduce((acc, s) => acc + (row[s.key] as number), 0)

    const step = funnel != null && i > 0 ? row[funnel] : null
    const first = funnel != null ? data[0]?.[funnel] : null
    const before = funnel != null ? data[i - 1]?.[funnel] : null
    const funnelRows =
      typeof step === "number" && typeof first === "number" && typeof before === "number" && first > 0 && before > 0
        ? { converted: step / first, dropped: before - step, dropRate: (before - step) / before }
        : null

    return (
      <div className={slots.tooltip()}>
        <span className="mb-0.5 flex items-center justify-between gap-4 text-[11px] text-muted-foreground">
          <span>{heading}</span>
          {open && (
            <span data-slot="chart-tooltip-partial" className="font-normal text-muted-foreground/80">
              {partialLabel}
            </span>
          )}
        </span>
        {shown.map((s) => {
          const v = row[s.key] as number
          const lit = highlights[s.key]
          return (
            <ChartTooltipItem
              key={s.key}
              color={lit?.indices.includes(i) ? lit.color : s.color}
              label={s.label}
              value={(s.format ?? valueFormatter)(v)}
              change={s.compare ? changeOf(v, row[s.compare]) : null}
              inverted={s.inverted}
              ghost={s.ghost}
              dimmed={isDimmed(s.key)}
            />
          )
        })}
        {folded > 0 && (
          <span data-slot="chart-tooltip-more" className="pl-4.5 text-[11px] text-muted-foreground">
            +{folded} more
          </span>
        )}
        {funnelRows && (
          <div className="mt-1 flex flex-col gap-1">
            <ChartTooltipItem label="Converted" value={PERCENT.format(funnelRows.converted)} />
            <ChartTooltipItem
              label="Dropped off"
              value={`${PERCENT.format(funnelRows.dropRate)} · ${valueFormatter(funnelRows.dropped)}`}
            />
          </div>
        )}
        {total && plotted.length > 1 && (
          <ChartTooltipItem
            data-slot="chart-tooltip-total"
            className="mt-1 [&>span:last-child>span:last-child]:font-semibold"
            label={typeof total === "string" ? total : "Total"}
            value={valueFormatter(sum)}
          />
        )}
        {extra != null && extra !== false && (
          <div data-slot="chart-tooltip-footer" className="mt-1 flex flex-col gap-1">
            {extra}
          </div>
        )}
      </div>
    )
  }

  return (
    <g data-slot="chart-tooltip">
      <TooltipGroup variant="graph" touch className={cn("px-2.5 py-2", className)} offset={[0, 10]}>
        {data.map((row, i) => {
          const bx = Math.max(left, xFor(i) - band / 2)
          const bw = Math.min(plot.left + plot.width - bx, band)
          return (
            <Tooltip key={i} content={contentFor(row, i)} placement="top">
              <rect
                x={bx}
                y={top}
                width={bw}
                height={Math.max(0, bottom - top)}
                className="fill-transparent"
                onPointerEnter={() => setActive(i)}
              />
            </Tooltip>
          )
        })}
      </TooltipGroup>
      {keyboard && active != null && data[active] && (
        <KeyboardTooltip
          plotNode={plotNode}
          x={xFor(active)}
          y={top}
          className={cn("px-2.5 py-2", className)}
          content={contentFor(data[active], active)}
        />
      )}
    </g>
  )
}

/**
 * @internal The tooltip the keyboard path shows: the same readout hover shows, anchored to the
 * active column (or slice, or row) instead of a pointer target, since nothing under the plot holds
 * focus. `x`/`y` are plot coordinates.
 */
export function KeyboardTooltip({
  plotNode,
  x,
  y,
  content,
  className,
}: {
  plotNode: HTMLElement | null
  x: number
  y: number
  content: React.ReactNode
  className?: string
}) {
  const box = plotNode?.getBoundingClientRect()
  const anchor = React.useMemo(
    () => ({ x: (box?.left ?? 0) + x, y: (box?.top ?? 0) + y }),
    [box?.left, box?.top, x, y],
  )
  return (
    <foreignObject width={0} height={0} className="overflow-visible" data-slot="chart-keyboard-tooltip">
      <Tooltip anchor={anchor} open variant="graph" placement="top" offset={[0, 10]} className={className} content={content} />
    </foreignObject>
  )
}

export interface ChartLegendItem {
  label: string
  color?: ChartColor
  value?: React.ReactNode
  dataKey?: string
}

export type ChartLegendValue = "last" | "sum" | "average" | ((key: string) => React.ReactNode)

export interface ChartLegendProps extends React.ComponentProps<"div"> {
  config?: ChartConfig
  items?: ChartLegendItem[]
  align?: "start" | "center" | "end"
  placement?: "top" | "bottom"
  interactive?: boolean
  max?: number
  value?: ChartLegendValue
}

const LEGEND_ALIGN: Record<NonNullable<ChartLegendProps["align"]>, string> = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
}

interface LegendEntry {
  id: string
  label: string
  color: ChartColor
  value?: React.ReactNode
  dataKey?: string
  slice?: number
  ghost: boolean
  hidden: boolean
}

function summarise(value: ChartLegendValue, data: ChartDatum[], key: string, format?: (v: number) => string) {
  if (typeof value === "function") return value(key)
  const values = data.map((row) => row[key]).filter((v): v is number => typeof v === "number")
  if (!values.length) return null
  const figure =
    value === "last"
      ? values[values.length - 1]
      : value === "sum"
        ? values.reduce((a, b) => a + b, 0)
        : values.reduce((a, b) => a + b, 0) / values.length
  return (format ?? defaultFormat)(figure)
}

export function ChartLegend({
  config,
  items,
  align = "start",
  placement = "top",
  interactive = true,
  max,
  value,
  className,
  ...props
}: ChartLegendProps) {
  const host = React.useContext(ChartHostContext)
  const slot = host ? (placement === "bottom" ? host.slots.bottom : host.slots.top) : null
  const measure = host?.measure

  let entries: LegendEntry[]
  if (items) {
    entries = items.map((item, i) => ({
      id: item.dataKey ?? `${i}`,
      label: item.label,
      color: item.color ?? (item.dataKey ? host?.seriesByKey[item.dataKey]?.color : undefined) ?? "chart-1",
      value: item.value,
      dataKey: item.dataKey && host?.seriesByKey[item.dataKey] ? item.dataKey : undefined,
      ghost: !!(item.dataKey && host?.seriesByKey[item.dataKey]?.ghost),
      hidden: !!(item.dataKey && host?.hidden.includes(item.dataKey)),
    }))
  } else if (host?.pie) {
    const colors = host.pie.colors
    entries = host.data.map((row, i) => ({
      id: `${i}`,
      label: String(categoryOf(row, host.index, i)),
      color: colors[i] ?? seriesColorAt(i),
      value: typeof value === "function" ? value(String(categoryOf(row, host.index, i))) : undefined,
      slice: i,
      ghost: false,
      hidden: false,
    }))
  } else if (host) {
    entries = host.allSeries.map((s) => ({
      id: s.key,
      label: s.label,
      color: s.color,
      value: value ? summarise(value, host.data, s.key, s.format) : undefined,
      dataKey: s.key,
      ghost: s.ghost,
      hidden: host.hidden.includes(s.key),
    }))
  } else {
    entries = config
      ? Object.entries(config).map(([key, cfg], i) => ({
          id: key,
          label: cfg.label ?? key,
          color: cfg.color ?? seriesColorAt(i),
          ghost: false,
          hidden: false,
        }))
      : []
  }

  const signature = entries.map((e) => e.id).join("|")
  React.useLayoutEffect(() => {
    if (slot) measure?.()
  }, [slot, measure, signature])

  if (!entries.length) return null
  if (host && !slot) return null

  const live = !!host && interactive
  const cap = live && max != null && entries.length > max ? Math.max(1, max) : entries.length
  const inline = entries.slice(0, cap)
  const overflow = entries.slice(cap)

  const row = (
    <div
      data-slot="chart-legend"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1.5",
        LEGEND_ALIGN[align],
        host && (placement === "bottom" ? "pt-3" : "pb-4"),
        className,
      )}
      {...props}
    >
      {inline.map((entry) => (
        <LegendKey key={entry.id} entry={entry} live={live} />
      ))}
      {overflow.length > 0 && <LegendOverflow entries={overflow} />}
    </div>
  )

  return slot ? createPortal(row, slot) : row
}

function LegendKey({ entry, live, inMenu = false }: { entry: LegendEntry; live: boolean; inMenu?: boolean }) {
  const host = React.useContext(ChartHostContext)
  const slots = chartVariants()
  const controls = live && host && (entry.dataKey !== undefined || entry.slice !== undefined)
  const swatch = (
    <span
      aria-hidden
      className={cn(
        slots.swatch(),
        "transition-opacity duration-fast ease-out",
        entry.color !== "current" && (entry.ghost ? cn(SERIES_TEXT[entry.color], GHOST.bg) : SERIES_BG[entry.color]),
        entry.ghost && entry.color === "current" && "opacity-40",
        entry.hidden && "opacity-25",
      )}
      style={entry.color === "current" && host?.ink ? { backgroundColor: host.ink } : undefined}
    />
  )
  const text = (
    <>
      <span className={cn("truncate", entry.hidden && "line-through decoration-muted-foreground/60")}>
        {entry.label}
      </span>
      {entry.value != null && (
        <span className={cn("font-medium tabular-nums text-foreground", inMenu && "ml-auto pl-4")}>{entry.value}</span>
      )}
    </>
  )
  if (!controls) {
    return (
      <span data-slot="chart-legend-item" className={slots.legendItem()}>
        {swatch}
        {entry.value != null && !inMenu ? (
          <>
            {entry.label}:
            <span className="font-medium tabular-nums text-foreground">{entry.value}</span>
          </>
        ) : (
          text
        )}
      </span>
    )
  }

  const focus = () => {
    if (entry.slice !== undefined) host.setActive(entry.slice)
    else if (entry.dataKey && !entry.hidden) host.setFocused(entry.dataKey)
  }
  const blur = () => {
    if (entry.slice !== undefined) host.setActive(null)
    else host.setFocused(null)
  }
  const pressable = entry.dataKey !== undefined
  return (
    <button
      type="button"
      data-slot="chart-legend-item"
      data-hidden={entry.hidden ? "" : undefined}
      aria-pressed={pressable ? !entry.hidden : undefined}
      disabled={!pressable && entry.slice === undefined}
      onPointerEnter={focus}
      onPointerLeave={blur}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) focus()
      }}
      onBlur={blur}
      onClick={(event) => {
        if (!entry.dataKey) return
        if (event.altKey) host.isolateSeries(entry.dataKey)
        else host.toggleSeries(entry.dataKey)
        host.setFocused(null)
      }}
      className={cn(
        slots.legendItem(),
        pressable ? "cursor-pointer" : "cursor-default",
        "hover:text-foreground focus-visible:text-foreground",
        "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "after:absolute after:-inset-x-1.5 after:-inset-y-3",
        entry.hidden && "text-muted-foreground/70",
        inMenu && "w-full rounded-sm px-2 py-1.5 hover:bg-accent after:hidden",
      )}
    >
      {swatch}
      {text}
    </button>
  )
}

function LegendOverflow({ entries }: { entries: LegendEntry[] }) {
  const slots = chartVariants()
  return (
    <Popover>
      <PopoverTrigger
        data-slot="chart-legend-more"
        className={cn(
          slots.legendItem(),
          "cursor-pointer font-medium hover:text-foreground focus-visible:text-foreground",
          "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "after:absolute after:-inset-x-1.5 after:-inset-y-3",
        )}
      >
        <span aria-hidden className="flex -space-x-1">
          {entries.slice(0, 3).map((entry) => (
            <span
              key={entry.id}
              className={cn(
                slots.swatch(),
                "ring-2 ring-[var(--surface,var(--background))]",
                entry.color !== "current" && SERIES_BG[entry.color],
              )}
            />
          ))}
        </span>
        +{entries.length} more
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-56 flex-col gap-0.5 p-2">
        {entries.map((entry) => (
          <LegendKey key={entry.id} entry={entry} live inMenu />
        ))}
      </PopoverContent>
    </Popover>
  )
}

export interface ChartAnnotationProps extends Omit<React.ComponentProps<"g">, "title"> {
  index: number
  label?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  color?: ChartColor
}

export function ChartAnnotation({ index: at, label, title, description, color, className, ...props }: ChartAnnotationProps) {
  const { data, index, xFor, plot, registerAnnotation, slots, animate } = useChartContext("ChartAnnotation")
  React.useLayoutEffect(registerAnnotation, [registerAnnotation])
  if (at < 0 || at >= data.length) return null
  const x = xFor(at)
  const y = plot.top - ANNOTATION_LANE / 2 - 2
  const category = categoryOf(data[at], index, at)
  const size = 20
  const content = (
    <div className="flex max-w-60 flex-col gap-0.5 text-xs">
      <span className="text-[11px] font-medium text-muted-foreground">{String(category)}</span>
      <span className="font-medium text-popover-foreground">{title}</span>
      {description && <span className="text-pretty text-muted-foreground">{description}</span>}
    </div>
  )

  return (
    <g
      data-slot="chart-annotation"
      className={cn(color ? SERIES_TEXT[color] : "text-foreground", className)}
      {...props}
    >
      <line
        x1={x}
        x2={x}
        y1={y + size / 2}
        y2={plot.top + plot.height}
        stroke="currentColor"
        strokeDasharray="2 3"
        className="pointer-events-none opacity-25"
      />
      <foreignObject x={x - 60} y={y - size / 2} width={120} height={size} className="pointer-events-none overflow-visible">
        <div className="flex h-full items-center justify-center">
          <Tooltip variant="graph" touch content={content} placement="top" offset={[0, 8]}>
            <span
              data-slot="chart-annotation-marker"
              className={cn(
                "pointer-events-auto relative inline-flex h-5 min-w-5 cursor-default items-center justify-center rounded-full px-1.5",
                "after:absolute after:-inset-2.5 after:rounded-full",
                "text-[11px] font-semibold leading-none tabular-nums text-background shadow-xs",
                color && color !== "current" ? SERIES_BG[color] : "bg-foreground",
                label == null && "h-2.5 min-w-2.5 px-0",
                animate && "animate-in fade-in-0 zoom-in-50 fill-mode-both duration-base ease-out motion-reduce:animate-none",
              )}
              style={animate ? { animationDelay: `${duration.slow}ms` } : undefined}
            >
              {label}
            </span>
          </Tooltip>
        </div>
      </foreignObject>
      {slots.sr &&
        createPortal(
          <p>
            {String(category)}: {title}
            {description ? <>. {description}</> : null}
          </p>,
          slots.sr,
        )}
    </g>
  )
}

export interface ChartFunnelProps extends Omit<React.ComponentProps<"path">, "d"> {
  dataKey?: string
  color?: ChartColor
  barRatio?: number
  radius?: number
  label?: false | ((value: number, index: number, conversion: number) => React.ReactNode)
}

export function ChartFunnel({
  dataKey = "value",
  color,
  barRatio = 0.62,
  radius = 4,
  label,
  className,
  ...props
}: ChartFunnelProps) {
  const { data, seriesByKey, xFor, yFor, baseline, band, active, animate, registerBars, registerFunnel, morph } =
    useChartContext("ChartFunnel")
  React.useLayoutEffect(registerBars, [registerBars])
  React.useLayoutEffect(() => registerFunnel(dataKey), [registerFunnel, dataKey])
  const hue = color ?? seriesByKey[dataKey]?.color ?? "chart-1"
  const width = band * barRatio
  const first = data[0]?.[dataKey]
  const n = data.length
  const tween = morph
    ? "transition-[opacity,d] duration-base ease-out motion-reduce:transition-opacity"
    : "transition-opacity duration-fast ease-out"

  return (
    <SeriesGroup color={hue} data-slot="chart-funnel">
      {data.map((row, i) => {
        const v = row[dataKey]
        if (typeof v !== "number") return null
        const prev = i > 0 ? data[i - 1]?.[dataKey] : null
        const x = xFor(i) - width / 2
        const y = yFor(v)
        const h = Math.max(0, baseline - y)
        const lost = typeof prev === "number" && prev > v
        const ghostTop = lost ? yFor(prev) : y
        const conversion = typeof first === "number" && first > 0 ? v / first : 1
        const delay = `${(i / Math.max(n, 1)) * duration.slow}ms`
        const dim = active != null && active !== i
        return (
          <React.Fragment key={i}>
            {lost && (
              <path
                data-slot="chart-funnel-dropoff"
                d={barPath(x, ghostTop, width, y - ghostTop, radius, "top")}
                className={cn(
                  "fill-current",
                  tween,
                  dim ? "opacity-[0.06]" : "opacity-[0.14]",
                  animate && "animate-in fade-in-0 fill-mode-both duration-slow ease-out motion-reduce:animate-none",
                )}
                style={animate ? { animationDelay: delay } : undefined}
              />
            )}
            <path
              d={barPath(x, y, width, h, radius, lost ? "none" : "top")}
              {...props}
              className={cn(
                "fill-current",
                tween,
                dim ? "opacity-40" : "opacity-100",
                animate && "origin-bottom [transform-box:fill-box] animate-chart-bar motion-reduce:animate-none",
                className,
              )}
              style={animate ? { animationDelay: delay, ...props.style } : props.style}
            />
            {label !== false && (
              <foreignObject
                x={xFor(i) - band / 2}
                y={ghostTop - BAR_LABEL_GAP - 20}
                width={band}
                height={20}
                className="pointer-events-none overflow-visible"
              >
                <div
                  data-slot="chart-funnel-label"
                  className={cn(
                    "flex h-full items-center justify-center",
                    animate && "animate-in fade-in-0 fill-mode-both duration-slow ease-out motion-reduce:animate-none",
                  )}
                  style={animate ? { animationDelay: delay } : undefined}
                >
                  {label ? (
                    label(v, i, conversion)
                  ) : (
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-foreground">
                      {PERCENT.format(conversion)}
                    </span>
                  )}
                </div>
              </foreignObject>
            )}
          </React.Fragment>
        )
      })}
    </SeriesGroup>
  )
}

export interface ChartPieProps extends Omit<React.ComponentProps<"g">, "children"> {
  dataKey?: string
  innerRadius?: number
  gap?: number
  colors?: ChartColor[]
  valueFormatter?: (value: number) => string
  tooltip?: boolean
  children?: React.ReactNode
}

function polar(cx: number, cy: number, r: number, a: number): string {
  return `${cx + r * Math.sin(a)},${cy - r * Math.cos(a)}`
}

function sliceAngles(values: number[], total: number): { i: number; v: number; a0: number; a1: number }[] {
  const shapes: { i: number; v: number; a0: number; a1: number }[] = []
  let angle = 0
  for (let i = 0; i < values.length; i++) {
    const turn = (values[i] / total) * Math.PI * 2
    shapes.push({ i, v: values[i], a0: angle, a1: angle + Math.min(turn, Math.PI * 2 - 1e-4) })
    angle += turn
  }
  return shapes
}

/**
 * @internal An annular slice from angle `a0` to `a1` (radians, clockwise from 12 o'clock) between
 * radii `r0` (0 for a pie wedge) and `r1`, with `gap` px of air trimmed off each straight edge.
 */
export function slicePath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, gap: number): string {
  const outerPad = r1 > 0 ? gap / 2 / r1 : 0
  const innerPad = r0 > 0 ? gap / 2 / r0 : 0
  const mid = (a0 + a1) / 2
  const o0 = Math.min(a0 + outerPad, mid)
  const o1 = Math.max(a1 - outerPad, mid)
  const i0 = Math.min(a0 + innerPad, mid)
  const i1 = Math.max(a1 - innerPad, mid)
  const largeOuter = o1 - o0 > Math.PI ? 1 : 0
  const largeInner = i1 - i0 > Math.PI ? 1 : 0
  const outer = `M${polar(cx, cy, r1, o0)} A${r1},${r1} 0 ${largeOuter} 1 ${polar(cx, cy, r1, o1)}`
  if (r0 <= 0) return `${outer} L${cx},${cy} Z`
  return `${outer} L${polar(cx, cy, r0, i1)} A${r0},${r0} 0 ${largeInner} 0 ${polar(cx, cy, r0, i0)} Z`
}

export function ChartPie({
  dataKey = "value",
  innerRadius = 0.62,
  gap = 2,
  colors,
  valueFormatter = defaultFormat,
  tooltip = true,
  className,
  children,
  ...props
}: ChartPieProps) {
  const { data, index, plot, active, setActive, animate, registerPie, seriesByKey, morph, keyboard, plotNode, texture } =
    useChartContext("ChartPie")
  const maskId = React.useId()
  // Colors follow the row, assigned before empty slices drop out, so a slice keeps its hue.
  const hues = React.useMemo(
    () => data.map((_, i) => colors?.[i] ?? seriesColorAt(i)),
    [data, colors],
  )
  const overflow = data.length > PALETTE.length && data.slice(PALETTE.length).some((_, k) => !colors?.[PALETTE.length + k])
  React.useEffect(() => {
    if (overflow) warnOverflow("ChartPie", data.length)
  }, [overflow, data.length])
  React.useLayoutEffect(() => registerPie(hues, dataKey), [registerPie, hues, dataKey])

  const values = data.map((row) => {
    const v = row[dataKey]
    return typeof v === "number" && v > 0 ? v : 0
  })
  const total = values.reduce((a, b) => a + b, 0)
  if (total <= 0) return null
  const lift = 4
  const cx = plot.left + plot.width / 2
  const cy = plot.top + plot.height / 2
  const r1 = Math.max(0, Math.min(plot.width, plot.height) / 2 - lift)
  const r0 = r1 * Math.min(Math.max(innerRadius, 0), 0.95)
  const slices = values.filter((v) => v > 0).length
  const pad = slices > 1 ? gap : 0
  const label = seriesByKey[dataKey]?.label ?? dataKey
  const format = seriesByKey[dataKey]?.format ?? valueFormatter

  const shapes = sliceAngles(values, total)
  const contentFor = (i: number, v: number) => (
    <div className="flex flex-col gap-1.5 tabular-nums">
      <span className="text-[11px] font-medium text-muted-foreground">{String(categoryOf(data[i], index, i))}</span>
      <ChartTooltipItem color={hues[i]} label={label} value={format(v)} />
      <ChartTooltipItem label="Share" value={PERCENT.format(v / total)} />
    </div>
  )

  const slicesNode = shapes.map(({ i, v, a0, a1 }) => {
    if (v <= 0) return null
    const on = active === i
    const path = (
      <path
        key={i}
        d={slicePath(cx, cy, r0, on ? r1 + lift : r1, a0, a1, pad)}
        onPointerEnter={() => setActive(i)}
        fill={texture ? `url(#${maskId}-texture-${i})` : undefined}
        className={cn(
          !texture && "fill-current",
          SERIES_TEXT[hues[i]],
          "forced-colors:forced-color-adjust-none",
          morph || active != null
            ? "transition-[opacity,d] duration-fast ease-out motion-reduce:transition-opacity"
            : "transition-opacity duration-fast ease-out",
          active != null && !on && barDim(hues[i]),
        )}
      />
    )
    if (!tooltip) return path
    return (
      <Tooltip key={i} placement="top" content={contentFor(i, v)}>
        {path}
      </Tooltip>
    )
  })

  const focusedSlice = keyboard && tooltip && active != null ? shapes[active] : undefined

  return (
    <g data-slot="chart-pie" className={className} {...props} onPointerLeave={() => setActive(null)}>
      {texture && (
        <g aria-hidden>
          {hues.map((hue, i) => (
            <g key={i} className={SERIES_TEXT[hue]}>
              <TexturePattern id={`${maskId}-texture-${i}`} slot={i} />
            </g>
          ))}
        </g>
      )}
      {focusedSlice && focusedSlice.v > 0 && (
        <KeyboardTooltip
          plotNode={plotNode}
          x={cx + (r1 + lift) * Math.sin((focusedSlice.a0 + focusedSlice.a1) / 2)}
          y={cy - (r1 + lift) * Math.cos((focusedSlice.a0 + focusedSlice.a1) / 2)}
          className="px-2.5 py-2"
          content={contentFor(focusedSlice.i, focusedSlice.v)}
        />
      )}
      {animate && (
        <defs>
          <mask id={maskId}>
            <circle
              cx={cx}
              cy={cy}
              r={(r1 + lift) / 2}
              fill="none"
              stroke="white"
              strokeWidth={r1 + lift + 2}
              pathLength={1}
              transform={`rotate(-90 ${cx} ${cy})`}
              className="[stroke-dasharray:1] animate-chart-draw motion-reduce:animate-none"
            />
          </mask>
        </defs>
      )}
      <g mask={animate ? `url(#${maskId})` : undefined}>
        <path
          d={slicePath(cx, cy, r0, r1 + lift, 0, Math.PI * 2 - 1e-4, 0)}
          className="fill-transparent"
        />
        {tooltip ? (
          <TooltipGroup variant="graph" touch className="px-2.5 py-2" offset={[0, 10]}>
            {slicesNode}
          </TooltipGroup>
        ) : (
          slicesNode
        )}
      </g>
      {children != null && r0 > 0 && (
        <foreignObject
          x={cx - r0}
          y={cy - r0}
          width={r0 * 2}
          height={r0 * 2}
          className="pointer-events-none overflow-visible"
        >
          <div
            data-slot="chart-pie-center"
            className="flex size-full flex-col items-center justify-center text-center tabular-nums"
          >
            {children}
          </div>
        </foreignObject>
      )}
    </g>
  )
}
