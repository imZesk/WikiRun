// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { tv } from "@/lib/tv"
import { duration } from "@/lib/motion"
import { GHOST, SERIES_TEXT, defaultFormat, useChart, type ChartColor, type ResolvedSeries } from "./chart"

/**
 * A dumbbell (before → after per category) drawn on the chart's vertical value scale, so the
 * cartesian chrome (grid, axes, column tooltip + crosshair, legend) composes with it unchanged.
 *
 * Encoding (dataviz "choosing a form": one hue, two shades): the `to` end is the series hue,
 * solid and one step larger; the `from` end is a paler step of that same hue (the legend's
 * ghost swatch: washed toward the surface on light grounds and toward the foreground on dark
 * ones, so it never sinks into the card). Direction therefore reads without color: the
 * bigger, solid dot is always "after". When neither key names a color in the config, the part
 * tints `from` off `to`'s palette slot (`registerTint`), so the legend and tooltip draw the same
 * ghost step the marks do. Pair the keys with `compare` (`q2: { compare: "q1" }`) to also get the
 * change in the tooltip; give both keys explicit, different colors and each end wears its own.
 */
export const chartDumbbellVariants = tv({
  slots: {
    root: "forced-colors:forced-color-adjust-none",
    item: "transition-opacity duration-fast ease-out",
    connector: "fill-none transition-[color] duration-fast ease-out",
    dot: "stroke-[var(--surface,var(--background))]",
    label: "pointer-events-none select-none fill-current text-[11px] tabular-nums",
  },
})

export interface ChartDumbbellProps extends React.ComponentProps<"g"> {
  /**
   * The "before" end. A series key for a dumbbell; for `orientation="slope"`, the index value of
   * the "before" row (e.g. `"Q1"`), falling back to the first row.
   */
  from: string
  /**
   * The "after" end. A series key for a dumbbell; for `orientation="slope"`, the index value of
   * the "after" row (e.g. `"Q2"`), falling back to the last row.
   */
  to: string
  /**
   * `neutral` (default) draws a 2px recessive connector; `direction` paints rises in the series
   * hue and falls muted. Never status colors: up is not automatically "good".
   */
  connector?: "neutral" | "direction"
  /** Direct value labels on the endpoints (text tokens only). Default `"to"`. */
  label?: "to" | "both" | "none"
  valueFormatter?: (value: number) => string
  /** The `to` dot's radius (default 5); the `from` dot sits one step smaller, never under 4. */
  dotSize?: number
  /**
   * `dumbbell` (default): one row per category, `from`/`to` are two series. `slope`: the same
   * marks transposed, two rows (the periods) and one line per visible series.
   */
  orientation?: "dumbbell" | "slope"
}

const LABEL_GAP = 6
/** Slope end-labels closer than this collide; the later one yields to the legend + tooltip. */
const LABEL_LANE = 13
/** An 11px label's line box: a label that would cross the plot's top or bottom edge by this much moves beside its dot. */
const LABEL_HEIGHT = 12

interface EndLabel {
  x: number
  y: number
  textAnchor: "middle" | "start" | "end"
  dominantBaseline: "auto" | "hanging" | "central"
}

/**
 * Where an end's label sits: on the far side of its dot (`above` or below), unless that would
 * leave the plot (and collide with the x-axis labels or the top edge); then it turns to the side
 * (`side`), vertically centred on the dot.
 */
function placeLabel(
  x: number,
  y: number,
  r: number,
  above: boolean,
  side: "start" | "end",
  bounds: { top: number; bottom: number },
): EndLabel {
  const off = r + LABEL_GAP
  const fits = above ? y - off - LABEL_HEIGHT >= bounds.top : y + off + LABEL_HEIGHT <= bounds.bottom
  if (fits) return { x, y: above ? y - off : y + off, textAnchor: "middle", dominantBaseline: above ? "auto" : "hanging" }
  return { x: side === "start" ? x + off : x - off, y, textAnchor: side, dominantBaseline: "central" }
}

type Direction = "up" | "down" | "flat"

function directionOf(from: number, to: number): Direction {
  return to > from ? "up" : to < from ? "down" : "flat"
}

/** A straight connector as a path, so a data change can tween its `d`. */
function segment(x1: number, y1: number, x2: number, y2: number): string {
  return `M${x1},${y1}L${x2},${y2}`
}

/** The "after" dot enters from where the "before" one sits: the slide *is* the change. */
function slideFrom(dx: number, dy: number, delay: number): React.CSSProperties {
  return {
    "--tw-enter-translate-x": `${dx}px`,
    "--tw-enter-translate-y": `${dy}px`,
    animationDelay: `${delay}ms`,
  } as React.CSSProperties
}

interface EndProps {
  cx: number
  cy: number
  r: number
  color: ChartColor
  tint: boolean
  end: "from" | "to"
  dimmed: boolean
  motion: string
  style?: React.CSSProperties
}

/** One endpoint: a solid dot, or a tint (the opaque ghost step), both ringed 2px in the surface. */
function End({ cx, cy, r, color, tint, end, dimmed, motion, style }: EndProps) {
  const slots = chartDumbbellVariants()
  return (
    <g
      data-slot={`chart-dumbbell-${end}`}
      className={cn(SERIES_TEXT[color], "transition-opacity duration-fast ease-out", dimmed && "opacity-25")}
    >
      <circle
        cx={cx}
        cy={cy}
        r={r}
        strokeWidth={2}
        data-tint={tint ? "" : undefined}
        className={cn(slots.dot(), tint ? GHOST.fill : "fill-current", motion)}
        style={style}
      />
    </g>
  )
}

export function ChartDumbbell({
  from,
  to,
  connector = "neutral",
  label = "to",
  valueFormatter,
  dotSize = 5,
  orientation = "dumbbell",
  className,
  ...props
}: ChartDumbbellProps) {
  const {
    data,
    index,
    series,
    seriesByKey,
    hidden,
    isDimmed,
    xFor,
    yFor,
    yForRight,
    active,
    animate,
    morph,
    registerTint,
    plot,
  } = useChart("ChartDumbbell")
  const slots = chartDumbbellVariants()
  const rTo = Math.max(4, dotSize)
  const rFrom = Math.max(4, dotSize - 1)
  const n = Math.max(data.length, 1)

  // Mount: the connector draws from→to while the "after" dot slides along it (same token, same
  // curve); labels land once it arrives. A data change tweens positions instead. Reduced motion
  // leaves everything at its end state.
  const draw = animate && "[stroke-dasharray:1] animate-chart-draw motion-reduce:animate-none"
  const slide = animate && "animate-in fill-mode-both duration-slow ease-out motion-reduce:animate-none"
  const appear = animate && "animate-in fade-in-0 fill-mode-both duration-fast ease-out motion-reduce:animate-none"
  const settle = animate && "animate-in fade-in-0 fill-mode-both duration-base ease-out motion-reduce:animate-none"
  const tween = morph
    ? "transition-[cx,cy,d,opacity] duration-base ease-out motion-reduce:transition-opacity"
    : undefined

  const connectorInk = (dir: Direction, hue: ChartColor, lit: boolean) =>
    connector === "direction" && dir === "up"
      ? SERIES_TEXT[hue]
      : lit
        ? "text-foreground/45"
        : "text-foreground/25"

  // One hue, two shades by default: with no explicit color on either end, `from` becomes the
  // lighter step of `to`'s slot for the whole chart (legend swatch and tooltip included).
  const fromConfigured = seriesByKey[from]
  const toConfigured = seriesByKey[to]
  const shade =
    orientation === "dumbbell" &&
    !!fromConfigured &&
    !!toConfigured &&
    !fromConfigured.colorExplicit &&
    !toConfigured.colorExplicit
  React.useLayoutEffect(() => (shade ? registerTint(from, to) : undefined), [shade, from, to, registerTint])

  if (orientation === "slope") {
    const rowOf = (value: string, fallback: number) => {
      const at = index ? data.findIndex((row) => String(row[index]) === value) : -1
      return at >= 0 ? at : fallback
    }
    const a = rowOf(from, 0)
    const b = rowOf(to, data.length - 1)
    const xa = xFor(a)
    const xb = xFor(b)
    const lines = series
      .map((s) => {
        const va = data[a]?.[s.key]
        const vb = data[b]?.[s.key]
        if (typeof va !== "number" || typeof vb !== "number") return null
        const sy = s.axis === "right" ? yForRight : yFor
        return { s, va, vb, ya: sy(va), yb: sy(vb) }
      })
      .filter((line): line is NonNullable<typeof line> => line !== null)

    // Direct end-labels only where they separate (dataviz: never stack colliding labels).
    const keep = (ys: { key: string; y: number }[]) => {
      const shown = new Set<string>()
      let last = -Infinity
      for (const { key, y } of [...ys].sort((p, q) => p.y - q.y)) {
        if (y - last < LABEL_LANE) continue
        shown.add(key)
        last = y
      }
      return shown
    }
    const rightLabels = label === "none" ? new Set<string>() : keep(lines.map((l) => ({ key: l.s.key, y: l.yb })))
    const leftLabels = label === "both" ? keep(lines.map((l) => ({ key: l.s.key, y: l.ya }))) : new Set<string>()

    return (
      <g data-slot="chart-dumbbell" data-orientation="slope" className={slots.root({ className })} {...props}>
        {lines.map(({ s, va, vb, ya, yb }) => {
          const dir = directionOf(va, vb)
          const dimmed = isDimmed(s.key)
          const format = valueFormatter ?? s.format ?? defaultFormat
          return (
            <g
              key={s.key}
              data-slot="chart-dumbbell-item"
              data-series={s.key}
              data-direction={dir}
              className={cn(slots.item(), dimmed && "opacity-25")}
            >
              <path
                data-slot="chart-dumbbell-connector"
                d={segment(xa, ya, xb, yb)}
                pathLength={animate ? 1 : undefined}
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                className={cn(
                  slots.connector(),
                  connector === "direction" && dir !== "up" ? "text-foreground/25" : SERIES_TEXT[s.color],
                  draw,
                  tween,
                )}
              />
              <End cx={xa} cy={ya} r={rFrom} color={s.color} tint end="from" dimmed={false} motion={cn(appear, tween)} />
              <End
                cx={xb}
                cy={yb}
                r={rTo}
                color={s.color}
                tint={false}
                end="to"
                dimmed={false}
                motion={cn(slide, tween)}
                style={animate ? slideFrom(xa - xb, ya - yb, 0) : undefined}
              />
              {leftLabels.has(s.key) && (
                <text
                  data-slot="chart-dumbbell-label"
                  data-end="from"
                  x={xa - rFrom - LABEL_GAP - 2}
                  y={ya}
                  textAnchor="end"
                  dominantBaseline="central"
                  className={cn(slots.label(), "text-muted-foreground", settle)}
                  style={animate ? { animationDelay: `${duration.slow}ms` } : undefined}
                >
                  {format(va)}
                </text>
              )}
              {rightLabels.has(s.key) && (
                <text
                  data-slot="chart-dumbbell-label"
                  data-end="to"
                  x={xb + rTo + LABEL_GAP + 2}
                  y={yb}
                  dominantBaseline="central"
                  className={cn(slots.label(), "text-muted-foreground", settle)}
                  style={animate ? { animationDelay: `${duration.slow}ms` } : undefined}
                >
                  <tspan className="fill-foreground font-medium">{format(vb)}</tspan> {s.label}
                </text>
              )}
            </g>
          )
        })}
      </g>
    )
  }

  const fromSeries: ResolvedSeries | undefined = fromConfigured
  const toSeries: ResolvedSeries | undefined = toConfigured
  const showFrom = !hidden.includes(from)
  const showTo = !hidden.includes(to)
  const hue: ChartColor = toSeries?.color ?? fromSeries?.color ?? "chart-1"
  // One hue, two shades when the keys share a hue (a `compare` pair or the same config color);
  // two explicit, different colors are honored as given, matching the legend.
  const tint = shade || !fromSeries || fromSeries.ghost || fromSeries.color === hue
  const fromHue: ChartColor = tint ? hue : (fromSeries?.color ?? hue)
  const fromY = fromSeries?.axis === "right" ? yForRight : yFor
  const toY = toSeries?.axis === "right" ? yForRight : yFor
  const formatTo = valueFormatter ?? toSeries?.format ?? defaultFormat
  const formatFrom = valueFormatter ?? fromSeries?.format ?? toSeries?.format ?? defaultFormat
  const dimFrom = isDimmed(from)
  const dimTo = isDimmed(to)
  const bounds = { top: plot.top, bottom: plot.top + plot.height }

  return (
    <g data-slot="chart-dumbbell" data-orientation="dumbbell" className={slots.root({ className })} {...props}>
      {data.map((row, i) => {
        const vf = row[from]
        const vt = row[to]
        const hasFrom = showFrom && typeof vf === "number"
        const hasTo = showTo && typeof vt === "number"
        if (!hasFrom && !hasTo) return null
        const x = xFor(i)
        const yf = hasFrom ? fromY(vf as number) : 0
        const yt = hasTo ? toY(vt as number) : 0
        const both = hasFrom && hasTo
        const dir = both ? directionOf(vf as number, vt as number) : "flat"
        const lit = active === i
        const delay = (i / n) * duration.base
        // Labels sit on the far side of each end, away from the connector.
        const toAbove = dir !== "down"
        const labelStyle = animate ? { animationDelay: `${delay + duration.slow}ms` } : undefined
        return (
          <g
            key={i}
            data-slot="chart-dumbbell-item"
            data-index={i}
            data-direction={both ? dir : undefined}
            data-active={lit ? "" : undefined}
            className={cn(slots.item(), active != null && !lit ? "opacity-40" : "opacity-100")}
          >
            {both && (
              <path
                data-slot="chart-dumbbell-connector"
                d={segment(x, yf, x, yt)}
                pathLength={animate ? 1 : undefined}
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                className={cn(
                  slots.connector(),
                  connectorInk(dir, hue, lit),
                  dimTo && dimFrom && "opacity-25",
                  draw,
                  tween,
                )}
                style={animate ? { animationDelay: `${delay}ms` } : undefined}
              />
            )}
            {hasFrom && (
              <End
                cx={x}
                cy={yf}
                r={rFrom}
                color={fromHue}
                tint={tint}
                end="from"
                dimmed={dimFrom}
                motion={cn(appear, tween)}
                style={animate ? { animationDelay: `${delay}ms` } : undefined}
              />
            )}
            {hasTo && (
              <End
                cx={x}
                cy={yt}
                r={rTo}
                color={hue}
                tint={false}
                end="to"
                dimmed={dimTo}
                motion={cn(both ? slide : appear, tween)}
                style={animate ? (both ? slideFrom(0, yf - yt, delay) : { animationDelay: `${delay}ms` }) : undefined}
              />
            )}
            {hasTo && label !== "none" && (
              <text
                data-slot="chart-dumbbell-label"
                data-end="to"
                {...placeLabel(x, yt, rTo, toAbove, "start", bounds)}
                className={cn(slots.label(), "font-medium text-foreground", settle)}
                style={labelStyle}
              >
                {formatTo(vt as number)}
              </text>
            )}
            {hasFrom && label === "both" && !(both && dir === "flat") && (
              <text
                data-slot="chart-dumbbell-label"
                data-end="from"
                {...placeLabel(x, yf, rFrom, !toAbove, "end", bounds)}
                className={cn(slots.label(), "text-muted-foreground", settle)}
                style={labelStyle}
              >
                {formatFrom(vf as number)}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}
