// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Warning, WarningOctagon } from "koala-icons"

import { tv } from "@/lib/tv"

/* The radial counterpart of Meter: one ratio against a limit, drawn as an arc with the number at
 * its heart. It exists so a single percentage never ships as a two-slice pie (dataviz
 * anti-patterns). Geometry is computed per render; the fill is one dashed path whose
 * `stroke-dashoffset` transitions on the motion tokens, so mount and every value change ease
 * along the same clock and `motion-reduce` simply lands.
 *
 * Everything scales off the diameter: stroke, ring gap, then the center type, which is fitted to
 * the hole left inside the innermost ring so the number never touches an arc. A caption that will
 * not fit is hidden visually (it stays in the accessibility tree) rather than truncated. */

export const radialMeterVariants = tv({
  slots: {
    root: "inline-flex w-fit flex-col items-center gap-2 align-middle",
    figure: "relative shrink-0",
    svg: "block size-full overflow-visible",
    /* A tint of the muted text rather than the near-white `muted` surface, so the unfilled arc
     * still reads as the meter's extent on a light card. */
    track: "fill-none stroke-muted-foreground/15 dark:stroke-muted-foreground/20",
    notch: "fill-none stroke-[var(--surface,var(--background))]",
    indicator:
      "fill-none transition-[stroke-dashoffset,stroke,stroke-opacity] duration-slow ease-out motion-reduce:transition-none",
    center:
      "pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center justify-center text-center",
    value: "font-heading font-semibold leading-none tracking-tight tabular-nums text-foreground",
    caption: "whitespace-nowrap leading-tight text-muted-foreground",
    status:
      "inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground [&>svg]:size-3.5 [&>svg]:shrink-0",
    list: "sr-only",
  },
  variants: {
    /* Type is sized inline from the geometry (see fitCenter); the tiers only pick the diameter. */
    size: { sm: {}, md: {}, lg: {} },
    variant: { ring: {}, gauge: {} },
  },
  defaultVariants: { size: "md", variant: "ring" },
})

export type RadialMeterColor =
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "chart-6"
  | "chart-7"
  | "chart-8"
export type RadialMeterStatus = "normal" | "warning" | "critical"
export type RadialMeterSize = "sm" | "md" | "lg"

/* Complete class strings so the Tailwind compiler sees every one. */
const STROKE: Record<RadialMeterColor | "chart-warning" | "chart-critical", string> = {
  "chart-1": "stroke-chart-1",
  "chart-2": "stroke-chart-2",
  "chart-3": "stroke-chart-3",
  "chart-4": "stroke-chart-4",
  "chart-5": "stroke-chart-5",
  "chart-6": "stroke-chart-6",
  "chart-7": "stroke-chart-7",
  "chart-8": "stroke-chart-8",
  "chart-warning": "stroke-chart-warning",
  "chart-critical": "stroke-chart-critical",
}
const SEGMENT_COLORS: RadialMeterColor[] = ["chart-1", "chart-2", "chart-3"]

const SIZE_PX: Record<RadialMeterSize, number> = { sm: 80, md: 128, lg: 176 }
/** Stroke as a share of the diameter: one ring, and each of several concentric rings. */
const STROKE_RATIO = 0.09
const MULTI_STROKE_RATIO = 0.075
/** Concentric rings always leave at least this share of the diameter as the hole. */
const MIN_HOLE_RATIO = 0.4
/** Width of a threshold notch, and the smallest gap between concentric rings (px). */
const NOTCH_PX = 2
const MIN_RING_GAP = 2
/** Center type: the number is a share of the hole, the caption a share of the number. */
const VALUE_RATIO = 0.25
const CAPTION_RATIO = 0.4
const MIN_CAPTION_PX = 11
const MIN_VALUE_PX = 9
/** Average advance per character (em) for the number and the caption, kept slightly generous. */
const VALUE_ADVANCE = 0.6
const CAPTION_ADVANCE = 0.55
const MAX_SEGMENTS = 3
/** The gauge sweeps 240°: from 120° left of 12 o'clock to 120° right of it. */
const GAUGE_SWEEP = 240

const STATUS_COPY: Record<Exclude<RadialMeterStatus, "normal">, { label: string; icon: typeof Warning; tone: string }> = {
  warning: { label: "Warning", icon: Warning, tone: "text-chart-warning" },
  critical: { label: "Critical", icon: WarningOctagon, tone: "text-chart-critical" },
}

const PERCENT = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 })

function clamp(n: number, min: number, max: number) {
  return Math.min(Math.max(n, min), max)
}

/** Fraction of [min, max] the value fills, clamped to 0…1 (0 for an empty or non-finite range). */
export function radialFraction(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value) || !(max > min)) return 0
  return (clamp(value, min, max) - min) / (max - min)
}

/** Higher is worse: `critical` wins over `warning`, both inclusive. */
export function getRadialMeterStatus(
  value: number,
  thresholds?: { warning?: number; critical?: number },
): RadialMeterStatus {
  if (!thresholds) return "normal"
  if (thresholds.critical !== undefined && value >= thresholds.critical) return "critical"
  if (thresholds.warning !== undefined && value >= thresholds.warning) return "warning"
  return "normal"
}

/**
 * Fits the number (and caption, if any) inside a hole of diameter `hole`: every corner of the
 * text block stays inside the circle, less a breathing margin. Pure and SSR-safe: widths are
 * estimated from the character count, so no measuring pass or layout shift.
 */
export function fitCenter(hole: number, valueText: string, caption?: string) {
  const r = hole / 2 - Math.max(2, hole * 0.08)
  const valueChars = Math.max(valueText.length, 2)
  const gapFor = (value: number) => Math.max(2, Math.round(value * 0.12))
  const fits = (value: number, cap: number) => {
    const gap = cap ? gapFor(value) : 0
    const h = value + (cap ? gap + cap * 1.25 : 0)
    const corner = (w: number, y: number) => (w / 2) ** 2 + y ** 2 <= r ** 2
    // Rows stack from the top of a block centred on the hole.
    const top = -h / 2
    const valueRow = corner(valueChars * VALUE_ADVANCE * value, Math.max(-top, Math.abs(top + value)))
    if (!cap) return valueRow
    const capW = (caption?.length ?? 0) * CAPTION_ADVANCE * cap
    return valueRow && corner(capW, Math.max(Math.abs(top + value + gap), h / 2))
  }
  let value = Math.max(1, Math.round(hole * VALUE_RATIO))
  while (value > 6 && !fits(value, 0)) value -= 1
  // A long caption steps down to the floor size before it is dropped.
  const ideal = Math.max(MIN_CAPTION_PX, Math.round(value * CAPTION_RATIO))
  const cap = fits(value, ideal) ? ideal : MIN_CAPTION_PX
  // Below a legible size the rings carry the reading alone; the text stays for assistive tech.
  const showValue = value >= MIN_VALUE_PX && fits(value, 0)
  const showCaption = showValue && Boolean(caption) && fits(value, cap)
  return { value, caption: cap, gap: gapFor(value), showValue, showCaption }
}

function resolveSize(size: RadialMeterSize | number | undefined): { px: number; tier: RadialMeterSize } {
  if (typeof size === "number" && Number.isFinite(size) && size > 0) {
    return { px: size, tier: size < 104 ? "sm" : size < 152 ? "md" : "lg" }
  }
  const tier = (typeof size === "string" ? size : "md") as RadialMeterSize
  return { px: SIZE_PX[tier], tier }
}

/** A point on a circle at `deg` degrees clockwise from 12 o'clock. */
function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) }
}

const round = (n: number) => Math.round(n * 1000) / 1000

/** The arc a meter fills, starting at its zero end and running clockwise. */
export function radialArcPath(cx: number, cy: number, r: number, sweep: number): string {
  if (sweep >= 360) {
    // Two half-circles: a single 360° arc command collapses to nothing.
    return `M ${round(cx)} ${round(cy - r)} A ${r} ${r} 0 1 1 ${round(cx)} ${round(cy + r)} A ${r} ${r} 0 1 1 ${round(cx)} ${round(cy - r)}`
  }
  const start = polar(cx, cy, r, -sweep / 2)
  const end = polar(cx, cy, r, sweep / 2)
  const large = sweep > 180 ? 1 : 0
  return `M ${round(start.x)} ${round(start.y)} A ${r} ${r} 0 ${large} 1 ${round(end.x)} ${round(end.y)}`
}

/** Fill starts empty and draws in after mount; a value change then eases from where it is. */
function useDrawn() {
  const [drawn, setDrawn] = React.useState(false)
  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setDrawn(true))
    return () => cancelAnimationFrame(raf)
  }, [])
  return drawn
}

export interface RadialMeterSegment {
  value: number
  /** Per-ring limit (an activity goal); defaults to the meter's `max`. */
  max?: number
  color?: RadialMeterColor
  label: string
}

export interface RadialMeterProps extends Omit<React.ComponentProps<"div">, "children"> {
  value: number
  min?: number
  max?: number
  /** `ring` is a full 360° circle; `gauge` a 240° arc open at the bottom. */
  variant?: "ring" | "gauge"
  size?: RadialMeterSize | number
  /** Stroke width in px; defaults to the size's step. */
  thickness?: number
  color?: RadialMeterColor
  /** Higher is worse: at or past a threshold the fill takes the status hue and a labelled chip appears. */
  thresholds?: { warning?: number; critical?: number }
  /** Up to three concentric rings (outermost first). Turns the meter into a labelled list. */
  segments?: RadialMeterSegment[]
  /** Accessible name and the caption under the number. */
  label?: string
  valueFormatter?: (value: number) => string
  /** Replaces the number and caption in the center. */
  children?: React.ReactNode
}

interface Ring {
  key: string
  r: number
  fraction: number
  stroke: string
  notches: number[]
}

export function RadialMeter({
  value,
  min = 0,
  max = 100,
  variant = "ring",
  size,
  thickness,
  color = "chart-1",
  thresholds,
  segments,
  label,
  valueFormatter,
  className,
  children,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-valuetext": ariaValueText,
  ...props
}: RadialMeterProps) {
  const drawn = useDrawn()
  const listId = React.useId()
  const { px, tier } = resolveSize(size)
  const slots = radialMeterVariants({ size: tier, variant })

  const reading = Number.isFinite(value) ? clamp(value, min, max) : min
  const fraction = radialFraction(reading, min, max)
  const format = (v: number, lo = min, hi = max) =>
    valueFormatter ? valueFormatter(v) : PERCENT.format(radialFraction(v, lo, hi))
  const formatted = format(reading)

  const multi = segments && segments.length > 0 ? segments.slice(0, MAX_SEGMENTS) : null
  const count = multi ? multi.length : 1

  // Stroke and ring gap scale with the diameter; concentric rings shrink their stroke rather
  // than close the hole the number sits in.
  const ringGap = multi ? Math.max(MIN_RING_GAP, Math.round(px * 0.02)) : 0
  const maxStroke = multi ? ((1 - MIN_HOLE_RATIO) * (px / 2) - (count - 1) * ringGap) / count : px / 4
  const stroke = Math.max(
    2,
    Math.min(
      thickness && thickness > 0 ? thickness : Math.round(px * (multi ? MULTI_STROKE_RATIO : STROKE_RATIO)),
      Math.floor(maxStroke),
    ),
  )
  const status = multi ? "normal" : getRadialMeterStatus(reading, thresholds)
  const sweep = variant === "gauge" ? GAUGE_SWEEP : 360

  // Geometry: width is the size; a gauge crops the empty bottom below its arc ends.
  const cx = px / 2
  const outerR = px / 2 - stroke / 2
  const cy = px / 2
  const height = variant === "gauge" ? Math.ceil(cy + outerR * Math.cos(((180 - sweep / 2) * Math.PI) / 180) + stroke / 2) : px

  const notches = multi
    ? []
    : [thresholds?.warning, thresholds?.critical]
        .filter((t): t is number => t !== undefined && t > min && t < max)
        .map((t) => radialFraction(t, min, max))

  const rings: Ring[] = multi
    ? multi.map((segment, i) => ({
        key: `${segment.label}-${i}`,
        r: outerR - i * (stroke + ringGap),
        fraction: radialFraction(segment.value, min, segment.max ?? max),
        stroke: STROKE[segment.color ?? SEGMENT_COLORS[i]],
        notches: [],
      }))
    : [
        {
          key: "value",
          r: outerR,
          fraction,
          stroke: STROKE[status === "normal" ? color : (`chart-${status}` as const)],
          notches,
        },
      ]

  const statusText = status === "normal" ? "" : `, ${STATUS_COPY[status].label.toLowerCase()}`
  const valueText = ariaValueText ?? `${formatted}${statusText}`
  const name = ariaLabelledBy ? undefined : (ariaLabel ?? label)

  // The hole inside the innermost ring is the only room the center may use.
  const hole = Math.max(0, (rings[rings.length - 1].r - stroke / 2) * 2)
  const fit = fitCenter(hole, formatted, label)

  const centerContent =
    children ??
    (
      <>
        <span
          data-slot="radial-meter-value"
          data-hidden={fit.showValue ? undefined : ""}
          className={slots.value({ className: fit.showValue ? undefined : "sr-only" })}
          style={fit.showValue ? { fontSize: fit.value } : undefined}
        >
          {formatted}
        </span>
        {label && (
          <span
            data-slot="radial-meter-caption"
            data-hidden={fit.showCaption ? undefined : ""}
            className={slots.caption({ className: fit.showCaption ? undefined : "sr-only" })}
            style={fit.showCaption ? { fontSize: fit.caption, marginTop: fit.gap } : undefined}
          >
            {label}
          </span>
        )}
      </>
    )

  const statusCopy = status === "normal" ? null : STATUS_COPY[status]

  const a11y = multi
    ? { role: "group" as const, "aria-describedby": listId }
    : {
        role: "meter" as const,
        "aria-valuenow": reading,
        "aria-valuemin": min,
        "aria-valuemax": max,
        "aria-valuetext": valueText,
      }

  return (
    <div
      data-slot="radial-meter"
      data-variant={variant}
      data-status={multi ? undefined : status}
      aria-label={name}
      aria-labelledby={ariaLabelledBy}
      className={slots.root({ className })}
      {...a11y}
      {...props}
    >
      <div
        data-slot="radial-meter-figure"
        className={slots.figure()}
        style={{ width: px, height, "--radial-meter-hole": `${round(hole)}px` } as React.CSSProperties}
      >
        <svg
          data-slot="radial-meter-svg"
          aria-hidden="true"
          focusable="false"
          viewBox={`0 0 ${px} ${height}`}
          className={slots.svg()}
        >
          {rings.map((ring) => {
            const d = radialArcPath(cx, cy, ring.r, sweep)
            const shown = drawn ? ring.fraction : 0
            return (
              <g key={ring.key} data-slot="radial-meter-ring">
                <path
                  data-slot="radial-meter-track"
                  d={d}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  className={slots.track()}
                />
                {ring.notches.map((share, i) => {
                  // A 2px gap in the surface colour, across the track: the threshold reads as a
                  // break in the unfilled arc, and the fill paints straight over it.
                  const deg = -sweep / 2 + share * sweep
                  const inner = polar(cx, cy, ring.r - stroke / 2, deg)
                  const outer = polar(cx, cy, ring.r + stroke / 2, deg)
                  return (
                    <line
                      key={i}
                      data-slot="radial-meter-notch"
                      x1={round(inner.x)}
                      y1={round(inner.y)}
                      x2={round(outer.x)}
                      y2={round(outer.y)}
                      strokeWidth={NOTCH_PX}
                      className={slots.notch()}
                    />
                  )
                })}
                <path
                  data-slot="radial-meter-indicator"
                  data-fraction={round(ring.fraction)}
                  d={d}
                  pathLength={100}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray="100 100"
                  className={slots.indicator({ className: ring.stroke })}
                  style={{
                    strokeDashoffset: 100 - shown * 100,
                    // A round cap on a zero-length dash still paints a dot; hide an empty fill.
                    strokeOpacity: shown > 0 ? 1 : 0,
                  }}
                />
              </g>
            )
          })}
        </svg>
        <div
          data-slot="radial-meter-center"
          aria-hidden={multi && !children ? true : undefined}
          className={slots.center()}
          style={{ height: `${((2 * cy) / height) * 100}%` }}
        >
          {centerContent}
        </div>
      </div>
      {statusCopy && (
        <span data-slot="radial-meter-status" data-status={status} className={slots.status()}>
          <statusCopy.icon aria-hidden className={statusCopy.tone} />
          {statusCopy.label}
        </span>
      )}
      {multi && (
        <ul id={listId} data-slot="radial-meter-list" className={slots.list()}>
          {multi.map((segment, i) => (
            <li key={`${segment.label}-${i}`}>
              {segment.label}: {format(segment.value, min, segment.max ?? max)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
