// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { tv } from "@/lib/tv"
import { duration } from "@/lib/motion"
import { Tooltip, TooltipGroup } from "@/components/ui/tooltip"

import {
  barDim,
  barLift,
  COMPACT,
  defaultFormat,
  niceDomain,
  PERCENT,
  SERIES_TEXT,
  TexturePattern,
  ChartTooltipItem,
  KeyboardTooltip,
  useChart,
  type ChartColor,
  type ChartDatum,
  type ResolvedSeries,
} from "./chart"

/* Horizontal bars: a band-y / linear-x layout that takes the plot over from the cartesian chrome
 * (registerLayout), so it draws its own category lane, x ticks and hairline grid.
 *
 *  - `none`      grouped bars, one per key, side by side inside a category band
 *  - `stack`     segments accumulate from zero (negatives to the left)
 *  - `expand`    each row is normalized to 100%: part-to-whole across long-named categories
 *  - `diverging` a centered Likert: negative keys run left of zero, positive keys right, the
 *                neutral key straddles the zero line
 *
 * Segments are separated by a 2px surface gap (never a stroke); only the outer end of a row is
 * rounded. Every segment is its own hit target with its own tooltip; the arrow keys walk rows. */

export const chartBarsHorizontalVariants = tv({
  slots: {
    root: "",
    grid: "stroke-border",
    zero: "stroke-foreground/20",
    tick: "fill-muted-foreground text-[11px] tabular-nums",
    category: "pointer-events-none overflow-visible",
    categoryText: [
      "flex h-full min-w-0 items-center text-xs leading-none text-muted-foreground",
      "transition-colors duration-fast ease-out data-active:text-foreground",
    ],
    segment: [
      "forced-colors:forced-color-adjust-none",
      "transition-[opacity,color] duration-fast ease-out",
    ],
    hit: "fill-transparent outline-none",
    label: "pointer-events-none overflow-visible",
    labelText: [
      "flex h-full items-center whitespace-nowrap px-1.5 text-[11px] font-medium leading-none tabular-nums",
    ],
    tooltip: "flex flex-col gap-1.5 tabular-nums",
    tooltipHeading: "text-[11px] font-medium text-muted-foreground",
  },
})

export type ChartBarsHorizontalOffset = "none" | "stack" | "expand" | "diverging"

export interface ChartBarsHorizontalProps extends React.ComponentProps<"g"> {
  /** The keys to draw, in order (default: every series in `config`). */
  keys?: string[]
  /** `none` groups, `stack` stacks, `expand` stacks to 100%, `diverging` centers a Likert scale. */
  offset?: ChartBarsHorizontalOffset
  /** Diverging: the key split across the zero line (the "Neutral" answer). */
  neutralKey?: string
  /** Diverging: the keys drawn left of center (default: the first half of the non-neutral keys). */
  negativeKeys?: string[]
  /** Bar thickness in px (default 20, never past 24). */
  barSize?: number
  /** Width of the category-label lane in px, or `auto` to fit the longest label (≤ 40% of the plot). */
  categoryWidth?: number | "auto"
  /** Formats values in ticks, labels and tooltips (a series' own `format` wins). */
  valueFormatter?: (value: number) => string
  /** Draws the x ticks and the hairline grid (default true). */
  axis?: boolean
  /** In-segment labels, drawn only where the measured text fits with padding. */
  label?: boolean | ((value: number, key: string, row: number) => React.ReactNode)
}

const MAX_BAR = 24
const GAP = 2
const RADIUS = 4
const AXIS_LANE = 24
const LANE_GAP = 12
const LABEL_PAD = 6
/** A rough 11px glyph advance, used before (or without) a layout pass to measure with. */
const GLYPH = 6.2

interface Segment {
  id: string
  row: number
  key: string
  series: ResolvedSeries
  value: number
  /** The row share (`expand` and `diverging`), else null. */
  share: number | null
  x0: number
  x1: number
  y: number
  h: number
  roundLeft: boolean
  roundRight: boolean
  /** The hit target: the segment plus its gap, and the band's full height. */
  hit: { x: number; y: number; w: number; h: number }
}

/** @internal A horizontal bar as a path: square where it meets a neighbour, `radius` rounding on outer ends. */
export function hBarPath(x: number, y: number, w: number, h: number, radius: number, left: boolean, right: boolean) {
  const width = Math.max(0, w)
  const height = Math.max(0, h)
  const max = Math.max(0, Math.min(radius, height / 2, left && right ? width / 2 : width))
  const l = left ? max : 0
  const r = right ? max : 0
  const x1 = x + width
  const y1 = y + height
  return [
    `M${x + l},${y}`,
    `H${x1 - r}`,
    `A${r},${r} 0 0 1 ${x1},${y + r}`,
    `V${y1 - r}`,
    `A${r},${r} 0 0 1 ${x1 - r},${y1}`,
    `H${x + l}`,
    `A${l},${l} 0 0 1 ${x},${y1 - l}`,
    `V${y + l}`,
    `A${l},${l} 0 0 1 ${x + l},${y}`,
    "Z",
  ].join(" ")
}

/** Relative luminance (0…1) of a computed CSS color, or null when it can't be read. */
function luminanceOf(color: string): number | null {
  const c = color.trim()
  const ok = /^okl(?:ch|ab)\(\s*([\d.]+)(%?)/i.exec(c)
  if (ok) {
    const l = Number(ok[1]) / (ok[2] ? 100 : 1)
    return l ** 3
  }
  // CIE lab()/lch(): L is 0…100; Y = ((L + 16) / 116)³ above the linear toe.
  const cie = /^(?:lab|lch)\(\s*([\d.]+)/i.exec(c)
  if (cie) {
    const l = Number(cie[1])
    return l > 8 ? ((l + 16) / 116) ** 3 : l / 903.3
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c)
  const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i.exec(c)
  const parts = rgb ? rgb.slice(1, 4).map((v) => Number(v) / 255) : srgb ? srgb.slice(1, 4).map(Number) : null
  if (!parts) return null
  const [r, g, b] = parts.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function textOf(node: React.ReactNode): string | null {
  if (typeof node === "string") return node
  if (typeof node === "number") return String(node)
  return null
}

export function ChartBarsHorizontal({
  keys,
  offset = "none",
  neutralKey,
  negativeKeys,
  barSize = 20,
  categoryWidth = "auto",
  valueFormatter,
  axis = true,
  label,
  className,
  ...props
}: ChartBarsHorizontalProps) {
  const {
    data,
    index,
    allSeries,
    seriesByKey,
    hidden,
    isDimmed,
    active,
    setActive,
    plot,
    animate,
    morph,
    texture,
    keyboard,
    plotNode,
    ink,
    registerLayout,
  } = useChart("ChartBarsHorizontal")
  const slots = chartBarsHorizontalVariants()
  const uid = React.useId()
  const [hot, setHot] = React.useState<{ row: number; key: string } | null>(null)

  /* ------------------------------------------------------------- keys & sides --- */
  const orderKeys = (keys ?? allSeries.map((s) => s.key)).filter((k) => seriesByKey[k])
  const drawKeys = orderKeys.filter((k) => !hidden.includes(k))
  const diverging = offset === "diverging"
  const expand = offset === "expand"
  const stacked = offset !== "none"
  // Sides come from every key (hidden or not), so hiding one never flips another across zero.
  const sided = orderKeys.filter((k) => k !== neutralKey)
  const negSet = new Set(diverging ? (negativeKeys ?? sided.slice(0, Math.floor(sided.length / 2))) : [])
  const neutral = diverging && neutralKey && drawKeys.includes(neutralKey) ? neutralKey : null
  const negKeys = drawKeys.filter((k) => negSet.has(k) && k !== neutralKey)
  const posKeys = drawKeys.filter((k) => !negSet.has(k) && k !== neutralKey)
  const drawSig = drawKeys.join("\u0000")
  const negSig = negKeys.join("\u0000")

  const formatFor = React.useCallback(
    (key: string) => seriesByKey[key]?.format ?? valueFormatter ?? defaultFormat,
    [seriesByKey, valueFormatter],
  )
  const categoryOf = (i: number) => String((index ? data[i]?.[index] : i + 1) ?? i + 1)
  const num = (row: ChartDatum, key: string): number | null => {
    const v = row[key]
    return typeof v === "number" && Number.isFinite(v) ? v : null
  }
  const totalOf = (row: ChartDatum) =>
    drawKeys.reduce((sum, k) => sum + Math.abs(num(row, k) ?? 0), 0)

  /* ------------------------------------------------------------------- domain --- */
  const { domain, ticks } = React.useMemo(() => {
    let min = 0
    let max = 0
    for (const row of data) {
      if (expand) break
      if (diverging) {
        const half = neutral ? Math.abs(num(row, neutral) ?? 0) / 2 : 0
        const left = negKeys.reduce((s, k) => s + Math.abs(num(row, k) ?? 0), half)
        const right = posKeys.reduce((s, k) => s + Math.abs(num(row, k) ?? 0), half)
        max = Math.max(max, left, right)
      } else if (stacked) {
        let pos = 0
        let neg = 0
        for (const k of drawKeys) {
          const v = num(row, k) ?? 0
          if (v >= 0) pos += v
          else neg += v
        }
        max = Math.max(max, pos)
        min = Math.min(min, neg)
      } else {
        for (const k of drawKeys) {
          const v = num(row, k) ?? 0
          max = Math.max(max, v)
          min = Math.min(min, v)
        }
      }
    }
    const count = Math.max(2, Math.min(6, Math.floor(plot.width / 96)))
    if (expand) return { domain: [0, 1] as [number, number], ticks: [0, 0.25, 0.5, 0.75, 1] }
    if (diverging) {
      // Nice out one side, then mirror it: the center stays at the middle of the plot.
      const half = niceDomain([0, max || 1], "zero", Math.max(2, Math.floor(count / 2)))
      const hi = half.domain[1]
      const mirrored = half.ticks.filter((t) => t > 0).map((t) => -t).reverse()
      return { domain: [-hi, hi] as [number, number], ticks: [...mirrored, ...half.ticks] }
    }
    return niceDomain([min, max || 1], "zero", count)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, drawSig, neutral, negSig, offset, plot.width])

  /* ----------------------------------------------------------- category lane --- */
  const categories = data.map((_, i) => categoryOf(i))
  const measureRef = React.useRef<SVGGElement>(null)
  const [measured, setMeasured] = React.useState(0)
  const auto = categoryWidth === "auto"
  const categorySignature = auto ? categories.join("\n") : ""
  React.useLayoutEffect(() => {
    const group = measureRef.current
    if (!auto || !group) return
    let live = true
    const measure = () => {
      if (!live) return
      let widest = 0
      group.querySelectorAll<SVGTextElement>("text").forEach((text) => {
        if (typeof text.getComputedTextLength === "function") widest = Math.max(widest, text.getComputedTextLength())
      })
      setMeasured((prev) => (Math.abs(prev - widest) < 0.5 ? prev : widest))
    }
    measure()
    document.fonts?.ready.then(measure)
    return () => {
      live = false
    }
  }, [auto, categorySignature])
  const estimated = Math.max(0, ...categories.map((c) => c.length * 6.5))
  const lane = auto
    ? Math.min(Math.max(32, (measured || estimated) + LANE_GAP), plot.width * 0.4)
    : Math.max(0, Math.min(categoryWidth, plot.width * 0.6))

  /* --------------------------------------------------------------- geometry --- */
  const left = plot.left + lane
  const right = plot.left + plot.width
  const innerW = Math.max(0, right - left)
  const top = plot.top
  const bottom = plot.top + plot.height - (axis ? AXIS_LANE : 0)
  const innerH = Math.max(0, bottom - top)
  const n = data.length
  const band = innerH / Math.max(n, 1)
  const span = domain[1] - domain[0] || 1
  const xOf = (v: number) => left + ((v - domain[0]) / span) * innerW
  const zeroX = xOf(Math.max(domain[0], Math.min(domain[1], 0)))
  const size = Math.max(1, Math.min(barSize, MAX_BAR))

  const segments = React.useMemo(() => {
    const out: Segment[] = []
    data.forEach((row, i) => {
      const bandTop = top + i * band
      const total = totalOf(row)
      const shareOf = (v: number) => (expand || diverging) && total > 0 ? Math.abs(v) / total : null
      const push = (
        key: string,
        value: number,
        a: number,
        b: number,
        y: number,
        h: number,
        seamStart: number,
        roundLeft: boolean,
        roundRight: boolean,
        hit: { y: number; h: number },
      ) => {
        const series = seriesByKey[key]
        if (!series) return
        // a → b runs inner → outer; the seam is trimmed off the inner end.
        const pa = xOf(a)
        const pb = xOf(b)
        const dir = pb >= pa ? 1 : -1
        const inner = pa + dir * seamStart
        const x0 = Math.min(inner, pb)
        const x1 = Math.max(inner, pb)
        if (x1 - x0 <= 0 && value !== 0) return
        const hx0 = Math.min(pa, pb) - (dir < 0 ? GAP / 2 : 0)
        const hx1 = Math.max(pa, pb) + (dir > 0 ? GAP / 2 : 0)
        out.push({
          id: `${i}:${key}`,
          row: i,
          key,
          series,
          value,
          share: shareOf(value),
          x0,
          x1,
          y,
          h,
          roundLeft,
          roundRight,
          hit: { x: hx0, y: hit.y, w: Math.max(1, hx1 - hx0), h: hit.h },
        })
      }

      if (!stacked) {
        const k = Math.max(drawKeys.length, 1)
        const t = Math.max(1, Math.min(size, (band * 0.8 - GAP * (k - 1)) / k))
        const groupH = k * t + GAP * (k - 1)
        const start = bandTop + (band - groupH) / 2
        drawKeys.forEach((key, j) => {
          const v = num(row, key)
          if (v == null) return
          const y = start + j * (t + GAP)
          const hy = j === 0 ? bandTop : y - GAP / 2
          const hEnd = j === k - 1 ? bandTop + band : y + t + GAP / 2
          push(key, v, 0, v, y, t, 0, v < 0, v >= 0, { y: hy, h: hEnd - hy })
        })
        return
      }

      const t = Math.max(1, Math.min(size, band * 0.72))
      const y = bandTop + (band - t) / 2
      const hit = { y: bandTop, h: band }
      // One side of a row: values stacked outward from `from`, each after the first trimmed by the gap.
      const side = (list: { key: string; v: number; raw: number }[], from: number, sign: 1 | -1, abuts: number) => {
        const shown = list.filter((s) => s.v !== 0)
        let cursor = from
        shown.forEach((s, k) => {
          const next = cursor + sign * Math.abs(s.v)
          const outer = k === shown.length - 1
          const seam = k === 0 ? abuts : GAP
          push(s.key, s.raw, cursor, next, y, t, seam, outer && sign < 0, outer && sign > 0, hit)
          cursor = next
        })
        return shown.length
      }
      const valuesOf = (list: string[]) =>
        list.flatMap((key) => {
          const v = num(row, key)
          if (v == null) return []
          const scaled = expand ? (total > 0 ? Math.max(0, v) / total : 0) : diverging ? Math.abs(v) : v
          return [{ key, raw: v, v: scaled }]
        })

      if (diverging) {
        const nv = neutral ? Math.abs(num(row, neutral) ?? 0) : 0
        const half = nv / 2
        // Negatives run outward from the center, so the key listed last sits next to it.
        const negs = side(valuesOf([...negKeys].reverse()), -half, -1, nv > 0 ? GAP : GAP / 2)
        const poss = side(valuesOf(posKeys), half, 1, nv > 0 ? GAP : GAP / 2)
        if (neutral && nv > 0) push(neutral, nv, -half, half, y, t, 0, negs === 0, poss === 0, hit)
        return
      }
      const all = valuesOf(drawKeys)
      side(all.filter((s) => s.v > 0), 0, 1, 0)
      side(all.filter((s) => s.v < 0), 0, -1, 0)
    })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, drawSig, negSig, neutral, offset, seriesByKey, top, band, left, innerW, domain, size])

  /* ----------------------------------------------------- keyboard & live text --- */
  const rowSegments = React.useCallback(
    (i: number) => {
      const own = segments.filter((s) => s.row === i)
      return own.sort((a, b) => drawKeys.indexOf(a.key) - drawKeys.indexOf(b.key))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [segments, drawSig],
  )
  const readValue = (s: Segment) => {
    const value = formatFor(s.key)(s.value)
    return s.share != null ? `${value} (${PERCENT.format(s.share)})` : value
  }
  const describe = (i: number) => {
    const parts = rowSegments(i).map((s) => `${s.series.label} ${readValue(s)}`)
    return parts.length ? `${categoryOf(i)}: ${parts.join(", ")}` : categoryOf(i)
  }
  const latest = React.useRef({ count: n, describe })
  React.useLayoutEffect(() => {
    latest.current = { count: n, describe }
  })
  React.useLayoutEffect(
    () =>
      registerLayout({
        count: () => latest.current.count,
        describe: (i) => latest.current.describe(i),
      }),
    [registerLayout],
  )

  /* ---------------------------------------------------------- mount: grow out --- */
  // Each row plays the chart-bar-x keyframe once, out from the zero line, staggered top → bottom.
  // The flag drops once the cascade lands, so rows added later (or a re-render) never replay it;
  // reduced motion skips it at the call site (motion-reduce:animate-none).
  const [intro, setIntro] = React.useState(animate)
  React.useEffect(() => {
    if (!intro) return
    const timer = window.setTimeout(() => setIntro(false), duration.base + duration.slow)
    return () => window.clearTimeout(timer)
  }, [intro])
  const delayOf = (i: number) => (i / Math.max(n, 1)) * duration.slow

  /* -------------------------------------------------------- label ink & fit --- */
  const probes = React.useRef<Record<string, SVGGElement | null>>({})
  const [dark, setDark] = React.useState<Record<string, boolean>>({})
  const labelRefs = React.useRef<Record<string, HTMLSpanElement | null>>({})
  const [widths, setWidths] = React.useState<Record<string, number>>({})
  const labelFor = (s: Segment): React.ReactNode => {
    if (!label) return null
    if (typeof label === "function") return label(s.value, s.key, s.row)
    return expand && s.share != null ? PERCENT.format(s.share) : formatFor(s.key)(s.value)
  }
  const labelSignature = label
    ? segments.map((s) => `${s.id}=${textOf(labelFor(s)) ?? "?"}`).join("|")
    : ""
  React.useLayoutEffect(() => {
    if (!label) return
    let live = true
    const measure = () => {
      if (!live) return
      const next: Record<string, number> = {}
      for (const [id, el] of Object.entries(labelRefs.current)) {
        if (el) next[id] = el.getBoundingClientRect().width
      }
      setWidths((prev) => {
        const ids = Object.keys(next)
        const same =
          ids.length === Object.keys(prev).length && ids.every((id) => Math.abs((prev[id] ?? -1) - next[id]) < 0.5)
        return same ? prev : next
      })
    }
    measure()
    document.fonts?.ready.then(measure)
    return () => {
      live = false
    }
  }, [label, labelSignature])
  const colorSignature = drawKeys.map((k) => seriesByKey[k]?.color).join("|")
  React.useLayoutEffect(() => {
    if (!label) return
    const read = () => {
      const next: Record<string, boolean> = {}
      for (const [key, el] of Object.entries(probes.current)) {
        if (!el) continue
        const l = luminanceOf(getComputedStyle(el).color)
        // Whichever ink clears more contrast on this fill: black past ~18% luminance, else white.
        next[key] = l != null && l > 0.179
      }
      setDark((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    read()
  }, [label, colorSignature, ink])

  const placeLabel = (s: Segment, node: React.ReactNode) => {
    const text = textOf(node)
    const need = (widths[s.id] || (text != null ? text.length * GLYPH : Infinity)) + LABEL_PAD * 2
    const inside = s.x1 - s.x0
    if (s.h >= 14 && need <= inside) return { x: s.x0, width: inside, outside: false }
    // A whole bar (grouped) may carry its value past its tip when there's air; a stack segment can't.
    if (!stacked && s.value >= 0 && need <= right - s.x1) return { x: s.x1, width: need, outside: true }
    return null
  }

  if (!n) return null

  /* ------------------------------------------------------------------ render --- */
  const hotNow = hot && active === hot.row ? hot : null
  const tickFormat = (v: number) =>
    expand ? PERCENT.format(v) : (valueFormatter ?? COMPACT.format)(diverging ? Math.abs(v) : v)

  const tooltipFor = (s: Segment) => (
    <div className={slots.tooltip()}>
      <span className={slots.tooltipHeading()}>{categoryOf(s.row)}</span>
      <ChartTooltipItem color={s.series.color} label={s.series.label} value={formatFor(s.key)(s.value)} />
      {s.share != null && <ChartTooltipItem label="Share" value={PERCENT.format(s.share)} />}
    </div>
  )
  const rowTooltipFor = (i: number) => (
    <div className={slots.tooltip()}>
      <span className={slots.tooltipHeading()}>{categoryOf(i)}</span>
      {rowSegments(i).map((s) => (
        <ChartTooltipItem
          key={s.key}
          color={s.series.color}
          label={s.series.label}
          value={s.share != null ? `${formatFor(s.key)(s.value)} · ${PERCENT.format(s.share)}` : formatFor(s.key)(s.value)}
        />
      ))}
    </div>
  )

  const segmentClass = (s: Segment) => {
    const color: ChartColor = s.series.color
    const lit = hotNow ? hotNow.row === s.row && hotNow.key === s.key : active != null ? active === s.row : null
    return cn(
      slots.segment(),
      !texture && "fill-current",
      SERIES_TEXT[color],
      morph && "transition-[opacity,color,d] duration-base ease-out motion-reduce:transition-[opacity,color]",
      isDimmed(s.key) ? "opacity-25" : lit === false ? barDim(color) : "opacity-100",
      lit === true && barLift(color),
    )
  }

  const keyboardRow = keyboard && active != null && active < n ? active : null
  const keyboardSegs = keyboardRow != null ? rowSegments(keyboardRow) : []
  const anchorX = keyboardSegs.length
    ? (Math.min(...keyboardSegs.map((s) => s.x0)) + Math.max(...keyboardSegs.map((s) => s.x1))) / 2
    : zeroX
  const anchorY = keyboardSegs.length ? Math.min(...keyboardSegs.map((s) => s.y)) : 0

  return (
    <g
      data-slot="chart-bars-horizontal"
      data-offset={offset}
      className={slots.root({ className })}
      {...props}
      onPointerLeave={(event) => {
        setHot(null)
        props.onPointerLeave?.(event)
      }}
    >
      {texture &&
        drawKeys.map((key) => (
          <g key={key} className={SERIES_TEXT[seriesByKey[key].color]} aria-hidden>
            <TexturePattern id={`${uid}-texture-${key}`} slot={seriesByKey[key].slot} />
          </g>
        ))}
      {label &&
        drawKeys.map((key) => (
          <g
            key={key}
            ref={(el) => {
              probes.current[key] = el
            }}
            className={SERIES_TEXT[seriesByKey[key].color]}
            visibility="hidden"
          />
        ))}
      {auto && (
        <g ref={measureRef} visibility="hidden" aria-hidden className="text-xs">
          {categories.map((c, i) => (
            <text key={i}>{c}</text>
          ))}
        </g>
      )}

      {axis && (
        <g data-slot="chart-bars-horizontal-axis">
          <g className={slots.grid()} shapeRendering="crispEdges">
            {ticks.map((t) =>
              t === 0 ? null : <line key={t} x1={xOf(t)} x2={xOf(t)} y1={top} y2={bottom} />,
            )}
          </g>
          <g className={slots.tick()}>
            {ticks.map((t) => (
              <text key={t} x={xOf(t)} y={bottom + 16} textAnchor="middle">
                {tickFormat(t)}
              </text>
            ))}
          </g>
        </g>
      )}

      {data.map((_, i) => (
        <foreignObject
          key={i}
          data-slot="chart-bars-horizontal-category"
          x={plot.left}
          y={top + i * band}
          width={Math.max(0, lane - LANE_GAP)}
          height={band}
          className={slots.category()}
        >
          <div className={slots.categoryText()} data-active={active === i ? "" : undefined}>
            <span className="truncate" title={categories[i]}>
              {categories[i]}
            </span>
          </div>
        </foreignObject>
      ))}

      {data.map((_, i) => {
        const own = segments.filter((s) => s.row === i)
        if (!own.length) return null
        return (
          <g
            key={i}
            data-slot="chart-bars-horizontal-row"
            className={cn(intro && "[transform-box:view-box] animate-chart-bar-x motion-reduce:animate-none")}
            style={intro ? { transformOrigin: `${zeroX}px 0px`, animationDelay: `${delayOf(i)}ms` } : undefined}
          >
            {own.map((s) => (
              <path
                key={s.key}
                data-slot="chart-bars-horizontal-segment"
                data-key={s.key}
                d={hBarPath(s.x0, s.y, s.x1 - s.x0, s.h, RADIUS, s.roundLeft, s.roundRight)}
                fill={texture ? `url(#${uid}-texture-${s.key})` : undefined}
                className={segmentClass(s)}
              />
            ))}
          </g>
        )
      })}

      <line
        data-slot="chart-bars-horizontal-zero"
        x1={zeroX}
        x2={zeroX}
        y1={top}
        y2={bottom}
        shapeRendering="crispEdges"
        className={slots.zero()}
      />

      {label &&
        segments.map((s) => {
          const node = labelFor(s)
          if (node == null || node === false) return null
          const place = placeLabel(s, node)
          return (
            <foreignObject
              key={s.id}
              data-slot="chart-bars-horizontal-label"
              x={place?.x ?? s.x0}
              y={s.y}
              width={place?.width ?? Math.max(0, s.x1 - s.x0)}
              height={s.h}
              visibility={place ? undefined : "hidden"}
              className={slots.label()}
            >
              <div
                className={cn(
                  slots.labelText(),
                  place?.outside ? "justify-start text-muted-foreground" : "justify-center",
                  !place?.outside && (dark[s.key] ? "text-black/80" : "text-white"),
                  isDimmed(s.key) && "opacity-25",
                  intro && "animate-in fade-in-0 fill-mode-both duration-base ease-out motion-reduce:animate-none",
                )}
                style={intro ? { animationDelay: `${delayOf(s.row) + duration.base}ms` } : undefined}
              >
                <span
                  ref={(el) => {
                    labelRefs.current[s.id] = el
                  }}
                  className="inline-block shrink-0"
                >
                  {node}
                </span>
              </div>
            </foreignObject>
          )
        })}

      <TooltipGroup variant="graph" touch className="px-2.5 py-2" offset={[0, 10]}>
        {segments.map((s) => (
          <Tooltip key={s.id} placement="top" content={tooltipFor(s)}>
            <rect
              data-slot="chart-bars-horizontal-hit"
              data-key={s.key}
              x={s.hit.x}
              y={s.hit.y}
              width={s.hit.w}
              height={Math.max(0, s.hit.h)}
              className={slots.hit()}
              onPointerEnter={() => {
                setHot({ row: s.row, key: s.key })
                setActive(s.row)
              }}
            />
          </Tooltip>
        ))}
      </TooltipGroup>

      {keyboardRow != null && keyboardSegs.length > 0 && (
        <KeyboardTooltip
          plotNode={plotNode}
          x={anchorX}
          y={anchorY}
          className="px-2.5 py-2"
          content={rowTooltipFor(keyboardRow)}
        />
      )}
    </g>
  )
}
