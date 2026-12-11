// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"
import { tv } from "@/lib/tv"
import { duration } from "@/lib/motion"
import { Tooltip } from "@/components/ui/tooltip"
import {
  COMPACT,
  SERIES_BG,
  SERIES_TEXT,
  chartVariants,
  ChartTooltipItem,
  defaultFormat,
  niceDomain,
  useChart,
  warnOnce,
  type ChartColor,
  type ChartDatum,
} from "./chart"

/* A scatter / bubble plot as a Chart child. It registers a custom layout, so the Chart's
 * cartesian chrome (crosshair, column tooltip, category grid and axes) stands down and this part
 * draws its own two numeric axes, a solid hairline grid, the marks and one nearest-point tooltip.
 * The Chart still provides the data, the series config, legend toggling and the arrow keys
 * (which step the visible points in x order), so it composes like any other part:
 *
 *   <Chart data={deals} index="account" config={{ enterprise: {…}, smb: {…} }}>
 *     <ChartScatter x="cycle" y="deal" size="arr" group="segment" />
 *     <ChartLegend />
 *   </Chart>
 *
 * Series. With `group`, each row's `row[group]` names a config key (the series it belongs to: its
 * label, hue and legend toggle). Without `group` the plot is one series, styled by `config[y]`.
 * The part registers those keys with the Chart (`registerLayout({ keys })`), so they are the
 * chart's series: hues follow the config's key order and a plain `<ChartLegend />` toggles them.
 * A scatter is an all-pairs form (any two points can sit side by side), and the validated palette
 * only keeps its first three hues apart pairwise, so more than three groups warns in development:
 * fold the tail into "Other" or facet into small multiples.
 *
 * Scales stay put when a group is hidden: the domains come from every point, so toggling a group
 * filters the picture instead of re-zooming it, and the points that remain hold their place. */

export const chartScatterVariants = tv({
  slots: {
    root: "",
    grid: "stroke-border",
    axis: "fill-muted-foreground text-[11px] tabular-nums",
    axisLine: "stroke-foreground/20",
    title: "fill-muted-foreground text-xs font-medium",
    trend: "fill-none transition-opacity duration-fast ease-out",
    point: cn(
      "stroke-[var(--surface,var(--background))] [transform-box:fill-box] origin-center",
      "forced-colors:forced-color-adjust-none",
      "transition-[opacity,fill-opacity] duration-fast ease-out",
    ),
    lift: "pointer-events-none stroke-[var(--surface,var(--background))] [transform-box:fill-box] origin-center drop-shadow-sm",
    halo: "pointer-events-none fill-none",
    hit: "fill-transparent",
    table: "sr-only",
  },
  variants: {
    animate: {
      true: { point: "animate-in fade-in-0 zoom-in-50 fill-mode-both duration-base ease-out motion-reduce:animate-none" },
      false: {},
    },
  },
  defaultVariants: { animate: false },
})

export interface ChartScatterProps extends Omit<React.ComponentProps<"g">, "children"> {
  /** Numeric field of each row plotted on the x-axis. */
  x: string
  /** Numeric field of each row plotted on the y-axis. Without `group`, also the series key. */
  y: string
  /** Numeric field that sizes each mark (area-proportional). Omit for plain dots. */
  size?: string
  /** Field whose value names the config key (series) a row belongs to. Omit for one series. */
  group?: string
  xDomain?: [number, number] | "auto"
  yDomain?: [number, number] | "auto"
  /** Bubble radius range in px, `[smallest, largest]`. */
  sizeRange?: [number, number]
  xLabel?: string
  yLabel?: string
  /** What the tooltip calls the `size` field (defaults to the field name). */
  sizeLabel?: string
  xFormatter?: (value: number) => string
  yFormatter?: (value: number) => string
  sizeFormatter?: (value: number) => string
  /** Emphasis: points it returns true for keep their hue, the rest recede to a neutral. */
  highlight?: (row: ChartDatum) => boolean
  /** Draws a least-squares line through each visible group. */
  trend?: boolean
}

/** The radius of a plain dot (an 8px marker), and the floor of every bubble. */
const DOT_RADIUS = 4
/** The pointer only has to be closest, within this many px of a mark's edge (or its center). */
const HIT_RADIUS = 24
const TICK_GAP = 8
const X_TICK_LANE = 20
const TITLE_LANE = 18
const ALL_PAIRS_CAP = 3

interface ScatterGroup {
  key: string
  label: string
  color: ChartColor
}

interface ScatterPoint {
  /** Position in the x-ordered list of visible points: the shared `active` index. */
  order: number
  row: ChartDatum
  rowIndex: number
  group: ScatterGroup
  x: number
  y: number
  size: number | null
  cx: number
  cy: number
  r: number
  emphasis: boolean
}

/** @internal Least-squares fit `y = slope·x + intercept`, or null for fewer than two distinct x. */
export function leastSquares(points: { x: number; y: number }[]): { slope: number; intercept: number } | null {
  const n = points.length
  if (n < 2) return null
  let sx = 0
  let sy = 0
  let sxx = 0
  let sxy = 0
  for (const p of points) {
    sx += p.x
    sy += p.y
    sxx += p.x * p.x
    sxy += p.x * p.y
  }
  const denom = n * sxx - sx * sx
  if (Math.abs(denom) < 1e-12) return null
  const slope = (n * sxy - sx * sy) / denom
  return { slope, intercept: (sy - slope * sx) / n }
}

/** @internal Area-proportional radius: zero maps to no area, `max` to `rMax`, never under `rMin`. */
export function bubbleRadius(value: number, max: number, [rMin, rMax]: [number, number]): number {
  if (!(max > 0) || !(value > 0)) return rMin
  return Math.max(rMin, rMax * Math.sqrt(value / max))
}

/**
 * @internal The point nearest to (`px`, `py`), scored by distance to its edge, within
 * `HIT_RADIUS` of the edge or the center (so a small dot still has a 24px target). O(n).
 */
export function nearestPoint<T extends { cx: number; cy: number; r: number }>(
  points: T[],
  px: number,
  py: number,
): T | null {
  let best: T | null = null
  let bestScore = Infinity
  for (const p of points) {
    const d = Math.hypot(p.cx - px, p.cy - py)
    if (d > Math.max(HIT_RADIUS, p.r + HIT_RADIUS / 2)) continue
    const score = d - p.r
    if (score < bestScore) {
      bestScore = score
      best = p
    }
  }
  return best
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

export function ChartScatter({
  x: xKey,
  y: yKey,
  size: sizeKey,
  group: groupKey,
  xDomain = "auto",
  yDomain = "auto",
  sizeRange = [DOT_RADIUS, 20],
  xLabel,
  yLabel,
  sizeLabel,
  xFormatter,
  yFormatter,
  sizeFormatter,
  highlight,
  trend = false,
  className,
  ...props
}: ChartScatterProps) {
  const {
    data,
    index,
    seriesByKey,
    allSeries,
    hidden,
    isDimmed,
    active,
    lastActive,
    setActive,
    plot,
    animate,
    plotNode,
    registerLayout,
    slots: htmlSlots,
  } = useChart("ChartScatter")
  const slots = chartScatterVariants({ animate })
  const clipId = React.useId()

  /* ---------------------------------------------------------------- series --- */

  // The series keys this plot draws: the group values present in the data, or y alone. They are
  // registered with the Chart (below), which resolves them in config order, so the hues, labels
  // and legend toggles all come from one place and the legend always matches the marks.
  const groupKeys = React.useMemo(() => {
    if (!groupKey) return [yKey]
    const seen: string[] = []
    for (const row of data) {
      const g = row[groupKey]
      if (g == null) continue
      const key = String(g)
      if (!seen.includes(key)) seen.push(key)
    }
    return seen
  }, [data, groupKey, yKey])
  const groupSignature = groupKeys.join("\u0000")
  const groups = React.useMemo<ScatterGroup[]>(
    () =>
      allSeries
        .filter((s) => groupKeys.includes(s.key))
        .map((s) => ({
          key: s.key,
          // A lone, unconfigured series is named by the y-axis title.
          label: !groupKey && s.label === s.key ? (yLabel ?? s.label) : s.label,
          color: s.color,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allSeries, groupSignature, groupKey, yLabel],
  )
  const groupByKey = React.useMemo(() => Object.fromEntries(groups.map((g) => [g.key, g])), [groups])

  React.useEffect(() => {
    if (groups.length > ALL_PAIRS_CAP)
      warnOnce(
        `ChartScatter: ${groups.length} groups, but a scatter is an all-pairs form: any two points can ` +
          `sit side by side, and the palette keeps only its first ${ALL_PAIRS_CAP} hues apart pairwise. ` +
          `Fold the rest into "Other" or facet into small multiples.`,
      )
  }, [groups.length])

  /* ---------------------------------------------------------------- scales --- */

  const valid = React.useMemo(
    () =>
      data
        .map((row, rowIndex) => ({ row, rowIndex, x: num(row[xKey]), y: num(row[yKey]) }))
        .filter((p): p is { row: ChartDatum; rowIndex: number; x: number; y: number } => p.x != null && p.y != null)
        .filter((p) => !groupKey || p.row[groupKey] != null),
    [data, xKey, yKey, groupKey],
  )

  const extent = (values: number[]): [number, number] =>
    values.length ? [Math.min(...values), Math.max(...values)] : [0, 1]
  const xScale = React.useMemo(
    () => (Array.isArray(xDomain) ? null : niceDomain(extent(valid.map((p) => p.x)), "fit", 5)),
    [valid, xDomain],
  )
  const yScale = React.useMemo(
    () => (Array.isArray(yDomain) ? null : niceDomain(extent(valid.map((p) => p.y)), "fit", 4)),
    [valid, yDomain],
  )
  const xD: [number, number] = Array.isArray(xDomain) ? xDomain : xScale!.domain
  const yD: [number, number] = Array.isArray(yDomain) ? yDomain : yScale!.domain
  const evenTicks = (d: [number, number], count: number) =>
    Array.from({ length: count + 1 }, (_, i) => d[0] + ((d[1] - d[0]) * i) / count)
  const xTicks = xScale?.ticks ?? evenTicks(xD, 5)
  const yTicks = yScale?.ticks ?? evenTicks(yD, 4)

  const formatXTick = xFormatter ?? ((v: number) => COMPACT.format(v))
  const formatYTick = yFormatter ?? ((v: number) => COMPACT.format(v))
  const formatX = xFormatter ?? defaultFormat
  const formatY = yFormatter ?? seriesByKey[yKey]?.format ?? defaultFormat
  const formatSize = sizeFormatter ?? (sizeKey ? seriesByKey[sizeKey]?.format : undefined) ?? defaultFormat

  // The data area: the plot box minus the y tick gutter (sized to the widest label), the x tick
  // lane and each axis title's lane.
  const yTickWidth = Math.max(...yTicks.map((t) => formatYTick(t).length)) * 6.5
  const left = plot.left + (yLabel ? TITLE_LANE : 0) + yTickWidth + TICK_GAP
  const right = plot.left + plot.width
  const top = plot.top
  const bottom = plot.top + plot.height - X_TICK_LANE - (xLabel ? TITLE_LANE : 0)
  const width = Math.max(0, right - left)
  const height = Math.max(0, bottom - top)
  const xFor = (v: number) => left + ((v - xD[0]) / (xD[1] - xD[0] || 1)) * width
  const yFor = (v: number) => bottom - ((v - yD[0]) / (yD[1] - yD[0] || 1)) * height

  const sizeMax = React.useMemo(() => {
    if (!sizeKey) return 0
    let max = 0
    for (const p of valid) max = Math.max(max, num(p.row[sizeKey]) ?? 0)
    return max
  }, [valid, sizeKey])
  const range: [number, number] = [Math.max(DOT_RADIUS, sizeRange[0]), Math.max(DOT_RADIUS, sizeRange[1])]

  /* ---------------------------------------------------------------- points --- */

  const points: ScatterPoint[] = valid
    .map(({ row, rowIndex, x, y }) => {
      const key = groupKey ? String(row[groupKey]) : yKey
      const size = sizeKey ? num(row[sizeKey]) : null
      return {
        order: 0,
        row,
        rowIndex,
        group: groupByKey[key],
        x,
        y,
        size,
        cx: xFor(x),
        cy: yFor(y),
        r: sizeKey ? bubbleRadius(size ?? 0, sizeMax, range) : DOT_RADIUS,
        emphasis: highlight ? highlight(row) : true,
      }
    })
    .filter((p) => p.group && !hidden.includes(p.group.key))
    .sort((a, b) => a.x - b.x || a.y - b.y)
  points.forEach((p, i) => (p.order = i))

  // Draw order: largest first so small bubbles stay on top, then emphasis over the receding rest.
  const drawn = [...points].sort((a, b) => Number(a.emphasis) - Number(b.emphasis) || b.r - a.r)

  const nameOf = (p: ScatterPoint) => String((index ? p.row[index] : null) ?? p.rowIndex + 1)
  const xName = xLabel ?? xKey
  const yName = yLabel ?? yKey
  const sizeName = sizeLabel ?? sizeKey ?? ""
  const describe = (p: ScatterPoint) => {
    const parts = [`${xName} ${formatX(p.x)}`, `${yName} ${formatY(p.y)}`]
    if (sizeKey && p.size != null) parts.push(`${sizeName} ${formatSize(p.size)}`)
    const group = groupKey ? `, ${p.group.label}` : ""
    return `${nameOf(p)}${group}: ${parts.join(", ")}`
  }

  // The arrow keys step the visible points in x order; read at key time, so through a ref.
  const latest = React.useRef({ points, describe })
  React.useLayoutEffect(() => {
    latest.current = { points, describe }
  })
  React.useLayoutEffect(
    () =>
      registerLayout({
        count: () => latest.current.points.length,
        describe: (i) => {
          const p = latest.current.points[i]
          return p ? latest.current.describe(p) : ""
        },
        keys: groupSignature.split("\u0000").filter(Boolean),
        // This part portals its own x/y/size table; the Chart's per-series one would be empty.
        table: false,
      }),
    [registerLayout, groupSignature],
  )

  const current = active != null ? points[active] : undefined

  const onPointer = (event: React.PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.ownerSVGElement?.getBoundingClientRect()
    const hit = nearestPoint(points, event.clientX - (box?.left ?? 0), event.clientY - (box?.top ?? 0))
    setActive(hit ? hit.order : null)
  }

  /* ----------------------------------------------------------------- trend --- */

  const trends = trend
    ? groups.flatMap((g) => {
        const own = points.filter((p) => p.group.key === g.key)
        const fit = leastSquares(own)
        if (!fit || own.length < 2) return []
        const x0 = own[0].x
        const x1 = own[own.length - 1].x
        return [{ group: g, x0, x1, y0: fit.slope * x0 + fit.intercept, y1: fit.slope * x1 + fit.intercept }]
      })
    : []

  /* --------------------------------------------------------------- tooltip --- */

  // One tooltip for every point. It stays mounted on the last point while closed, so it fades out
  // in place instead of jumping, and glides from point to point as the pointer moves.
  const chart = chartVariants()
  const shown = points[active ?? lastActive] ?? points[0]
  const tooltipContent = shown && (
    <div className="flex flex-col gap-1.5 tabular-nums">
      <span className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
        {groupKey && <span aria-hidden className={cn(chart.swatch(), SERIES_BG[shown.group.color])} />}
        <span>{nameOf(shown)}</span>
        {groupKey && <span className="ml-auto pl-4 font-normal">{shown.group.label}</span>}
      </span>
      <ChartTooltipItem label={xName} value={formatX(shown.x)} />
      <ChartTooltipItem label={yName} value={formatY(shown.y)} />
      {sizeKey && shown.size != null && <ChartTooltipItem label={sizeName} value={formatSize(shown.size)} />}
    </div>
  )
  const plotBox = plotNode?.getBoundingClientRect()
  const anchor = shown
    ? { x: (plotBox?.left ?? 0) + shown.cx, y: (plotBox?.top ?? 0) + shown.cy - shown.r - 2 }
    : null

  /* --------------------------------------------------------------- render --- */

  const lift = current
  const staggerOf = (p: ScatterPoint) =>
    animate ? { animationDelay: `${Math.round((p.order / Math.max(points.length - 1, 1)) * duration.base)}ms` } : undefined

  return (
    <g data-slot="chart-scatter" className={slots.root({ className })} {...props}>
      <defs>
        <clipPath id={clipId}>
          <rect x={left} y={top} width={width} height={height} />
        </clipPath>
      </defs>

      <g data-slot="chart-scatter-grid" className={slots.grid()} shapeRendering="crispEdges" strokeWidth={1}>
        {yTicks.map((t, i) => (
          <line key={`y${i}`} x1={left} x2={right} y1={yFor(t)} y2={yFor(t)} />
        ))}
        {xTicks.map((t, i) => (
          <line key={`x${i}`} x1={xFor(t)} x2={xFor(t)} y1={top} y2={bottom} />
        ))}
      </g>
      <line
        data-slot="chart-scatter-baseline"
        x1={left}
        x2={right}
        y1={bottom}
        y2={bottom}
        strokeWidth={1}
        shapeRendering="crispEdges"
        className={slots.axisLine()}
      />

      <g data-slot="chart-scatter-y-axis" className={slots.axis()}>
        {yTicks.map((t, i) => (
          <text key={i} x={left - TICK_GAP} y={yFor(t) + 3} textAnchor="end">
            {formatYTick(t)}
          </text>
        ))}
        {yLabel && (
          <text
            data-slot="chart-scatter-axis-title"
            x={plot.left}
            y={top + height / 2}
            textAnchor="middle"
            dominantBaseline="text-before-edge"
            transform={`rotate(-90 ${plot.left} ${top + height / 2})`}
            className={slots.title()}
          >
            {yLabel}
          </text>
        )}
      </g>
      <g data-slot="chart-scatter-x-axis" className={slots.axis()}>
        {xTicks.map((t, i) => (
          <text key={i} x={xFor(t)} y={bottom + 16} textAnchor="middle">
            {formatXTick(t)}
          </text>
        ))}
        {xLabel && (
          <text
            data-slot="chart-scatter-axis-title"
            x={left + width / 2}
            y={bottom + X_TICK_LANE + 14}
            textAnchor="middle"
            className={slots.title()}
          >
            {xLabel}
          </text>
        )}
      </g>

      {trends.length > 0 && (
        <g data-slot="chart-scatter-trends" clipPath={`url(#${clipId})`}>
          {trends.map((t) => (
            <line
              key={t.group.key}
              data-slot="chart-scatter-trend"
              data-group={t.group.key}
              x1={xFor(t.x0)}
              x2={xFor(t.x1)}
              y1={yFor(t.y0)}
              y2={yFor(t.y1)}
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              className={cn(
                slots.trend(),
                SERIES_TEXT[t.group.color],
                (isDimmed(t.group.key) || (current && current.group.key !== t.group.key)) && "opacity-40",
              )}
            />
          ))}
        </g>
      )}

      <g data-slot="chart-scatter-points">
        {drawn.map((p) => {
          const on = current === p
          const recede = (current && !on) || isDimmed(p.group.key)
          return (
            <circle
              key={p.rowIndex}
              data-slot="chart-scatter-point"
              data-group={p.group.key}
              data-active={on ? "" : undefined}
              data-emphasis={highlight ? (p.emphasis ? "" : undefined) : undefined}
              cx={p.cx}
              cy={p.cy}
              r={p.r}
              strokeWidth={2}
              fill="currentColor"
              fillOpacity={sizeKey ? 0.6 : 1}
              style={staggerOf(p)}
              className={cn(
                slots.point(),
                p.emphasis ? SERIES_TEXT[p.group.color] : "text-foreground/25",
                recede && "opacity-40",
              )}
            />
          )
        })}
      </g>

      {lift && (
        <g data-slot="chart-scatter-lift" aria-hidden>
          <circle
            cx={lift.cx}
            cy={lift.cy}
            r={lift.r + 4}
            strokeWidth={1.5}
            stroke="currentColor"
            strokeOpacity={0.35}
            className={cn(slots.halo(), lift.emphasis ? SERIES_TEXT[lift.group.color] : "text-foreground/40")}
          />
          <circle
            cx={lift.cx}
            cy={lift.cy}
            r={lift.r}
            strokeWidth={2}
            fill="currentColor"
            className={cn(slots.lift(), lift.emphasis ? SERIES_TEXT[lift.group.color] : "text-foreground/40")}
          />
        </g>
      )}

      <rect
        data-slot="chart-scatter-hit"
        x={plot.left}
        y={plot.top}
        width={plot.width}
        height={plot.height}
        className={slots.hit()}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
      />

      {anchor && (
        <foreignObject width={0} height={0} className="overflow-visible" data-slot="chart-scatter-tooltip">
          <Tooltip
            anchor={anchor}
            open={!!current}
            variant="graph"
            placement="top"
            offset={[0, 10]}
            className="px-2.5 py-2"
            content={tooltipContent}
          />
        </foreignObject>
      )}

      {htmlSlots.sr &&
        createPortal(
          <table data-slot="chart-scatter-table" className={slots.table()}>
            <thead>
              <tr>
                <th scope="col">{index ?? "Point"}</th>
                {groupKey && <th scope="col">{groupKey}</th>}
                <th scope="col">{xName}</th>
                <th scope="col">{yName}</th>
                {sizeKey && <th scope="col">{sizeName}</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.rowIndex}>
                  <th scope="row">{nameOf(p)}</th>
                  {groupKey && <td>{p.group.label}</td>}
                  <td>{formatX(p.x)}</td>
                  <td>{formatY(p.y)}</td>
                  {sizeKey && <td>{p.size != null ? formatSize(p.size) : ""}</td>}
                </tr>
              ))}
            </tbody>
          </table>,
          htmlSlots.sr,
        )}
    </g>
  )
}
