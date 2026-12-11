// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"
import { TrendUp, TrendDown, Minus } from "koala-icons"

import { cn } from "@/lib/utils"
import { useDensity, type Density } from "@/lib/density"
import { inFlowFill, inFlowSurface, tv, type VariantProps } from "@/lib/tv"
import { cubicBezier, countUpDuration, easingPoints } from "@/lib/motion"
import { IN_VIEW_OPTIONS } from "@/lib/in-view"
import { Chart, ChartArea, ChartLine, ChartTooltip } from "@/components/ui/chart"

export const statVariants = tv({
  slots: {
    root: "flex flex-col rounded-xl text-card-foreground",
    header: "flex items-start justify-between gap-3",
    // The inset sheet. Outside `inset` it takes no box, so its children lay out as the tile's own.
    body: "contents",
    label: "text-sm font-medium text-muted-foreground",
    value: "font-figure font-numeral leading-none tracking-figure tabular-nums text-foreground",
    trend:
      "inline-flex w-fit shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-medium tabular-nums [&>svg]:size-3.5",
    caption: "text-sm text-pretty text-muted-foreground",
    footer: "flex items-center gap-2",
    icon: "grid shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground [&>svg]:size-5",
    sparkline: "w-full",
  },
  variants: {
    variant: {
      default: { root: "shadow-xs ring-1 ring-edge" },
      outline: { root: "shadow-none ring-1 ring-edge" },
      elevated: { root: "bg-card shadow-lg ring-1 ring-edge [--surface:var(--card)]" },
      plain: { root: "bg-transparent shadow-none ring-0" },
      // The inset look: a tinted frame that carries the header, the figure on a sheet set 8px in.
      inset: {
        root: "bg-well shadow-none ring-1 ring-edge",
        // The band above the sheet: 40px, the frame's top padding folded in, so a 24px icon sits 8px
        // from the top, the end and the sheet. Round, it is concentric with the corner (20 − 8 = 12).
        header: "min-h-10 items-center py-0 ps-3 pe-0",
        // grow: a tile stretched by its row (a neighbour with a sparkline) stretches the sheet, never the frame.
        body: "flex grow flex-col rounded-md bg-background shadow-xs ring-1 ring-edge [--surface:var(--background)]",
        icon: "rounded-full bg-background ring-1 ring-edge [&>svg]:size-3.5",
      },
    },
    density: {
      compact: {
        root: "gap-2.5 p-4",
        value: "text-3xl",
        icon: "size-9",
        sparkline: "-mx-4 -mb-4 rounded-b-xl",
      },
      comfortable: {
        root: "gap-3 p-5",
        value: "text-4xl",
        icon: "size-10",
        sparkline: "-mx-5 -mb-5 rounded-b-xl",
      },
    },
    interactive: {
      true: {
        root: "cursor-pointer transition-[box-shadow,transform] duration-fast ease-out hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      },
    },
    grouped: {
      true: {
        root: "rounded-none bg-[var(--surface,var(--background))] shadow-none ring-0 [--surface:inherit]",
      },
    },
  },
  compoundVariants: [
    // A grouped tile takes its group's surface instead (statGroupVariants).
    { variant: ["default", "outline"], grouped: false, className: { root: inFlowFill } },
    { variant: "plain", density: "compact", className: { root: "gap-1.5 p-0" } },
    { variant: "plain", density: "comfortable", className: { root: "gap-2 p-0" } },
    { variant: "plain", interactive: true, className: { root: "hover:shadow-none active:scale-100" } },
    // The frame is p-2 at both densities (rounded-xl 20 − 8 = rounded-md 12); the sheet takes the rhythm.
    {
      variant: "inset",
      density: "compact",
      className: { root: "gap-0 p-2 pt-0", body: "gap-2.5 p-3", icon: "size-6", sparkline: "-mx-3 -mb-3 rounded-b-md" },
    },
    {
      variant: "inset",
      density: "comfortable",
      className: { root: "gap-0 p-2 pt-0", header: "ps-4", body: "gap-3 p-4", icon: "size-6", sparkline: "-mx-4 -mb-4 rounded-b-md" },
    },
    // In an inset group the group is the frame: the tile keeps only its header and its sheet.
    { variant: "inset", grouped: true, className: { root: "bg-transparent p-0" } },
  ],
  defaultVariants: {
    variant: "default",
    density: "compact",
  },
})

type StatSlots = ReturnType<typeof statVariants>
interface StatContextValue {
  slots: StatSlots
  density: Density
}

const StatContext = React.createContext<StatContextValue | null>(null)
StatContext.displayName = "StatContext"

const STANDALONE_SLOTS: Record<Density, StatSlots> = {
  compact: statVariants({ variant: "plain", density: "compact" }),
  comfortable: statVariants({ variant: "plain", density: "comfortable" }),
}

function useStatSlots(): StatSlots {
  const context = React.useContext(StatContext)
  const density = useDensity()
  return context ? context.slots : STANDALONE_SLOTS[density]
}

function useStatContext(consumerName: string): StatContextValue {
  const context = React.useContext(StatContext)
  if (context === null) {
    throw new Error(`\`${consumerName}\` must be used within \`Stat\``)
  }
  return context
}

type StatGroupVariant = NonNullable<VariantProps<typeof statGroupVariants>["variant"]>
const StatGroupContext = React.createContext<StatGroupVariant | null>(null)

export interface StatProps
  extends React.ComponentProps<"div">,
    Omit<VariantProps<typeof statVariants>, "grouped"> {
  asChild?: boolean
}

export function Stat({
  className,
  variant,
  density,
  interactive,
  asChild = false,
  ...props
}: StatProps) {
  const resolvedDensity = useDensity(density)
  const groupVariant = React.useContext(StatGroupContext)
  const grouped = groupVariant !== null
  // An inset group makes every tile inset; elsewhere a plain tile keeps the group's padding.
  const resolvedVariant =
    groupVariant === "inset" ? "inset" : grouped && variant === "plain" ? undefined : variant
  const context = React.useMemo<StatContextValue>(
    () => ({
      slots: statVariants({ variant: resolvedVariant, interactive, density: resolvedDensity, grouped }),
      density: resolvedDensity,
    }),
    [resolvedVariant, interactive, resolvedDensity, grouped],
  )
  const Comp = asChild ? Slot.Root : "div"
  return (
    <StatContext.Provider value={context}>
      <Comp data-slot="stat" className={context.slots.root({ className })} {...props} />
    </StatContext.Provider>
  )
}

export function StatHeader({ className, ...props }: React.ComponentProps<"div">) {
  const slots = useStatSlots()
  return <div data-slot="stat-header" className={slots.header({ className })} {...props} />
}

export function StatBody({ className, ...props }: React.ComponentProps<"div">) {
  const slots = useStatSlots()
  return <div data-slot="stat-body" className={slots.body({ className })} {...props} />
}

export function StatLabel({ className, ...props }: React.ComponentProps<"div">) {
  const slots = useStatSlots()
  return <div data-slot="stat-label" className={slots.label({ className })} {...props} />
}

interface ParsedMetric {
  prefix: string
  suffix: string
  target: number
  decimals: number
  grouping: boolean
}

const METRIC_PATTERN = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/

function parseMetric(children: React.ReactNode): ParsedMetric | null {
  if (typeof children !== "string") return null
  const match = METRIC_PATTERN.exec(children.trim())
  if (!match) return null
  const [, prefix, digits, suffix] = match
  const target = Number.parseFloat(digits.replace(/,/g, ""))
  if (Number.isNaN(target)) return null
  const dot = digits.indexOf(".")
  const decimals = dot === -1 ? 0 : digits.length - dot - 1
  return { prefix, suffix, target, decimals, grouping: digits.includes(",") }
}

const countEase = cubicBezier(easingPoints.out)

function RollingNumber({ parsed }: { parsed: ParsedMetric }) {
  const numberRef = React.useRef<HTMLSpanElement>(null)
  const format = React.useMemo(
    () =>
      new Intl.NumberFormat("en-US", {
        minimumFractionDigits: parsed.decimals,
        maximumFractionDigits: parsed.decimals,
        useGrouping: parsed.grouping,
      }),
    [parsed.decimals, parsed.grouping],
  )

  React.useEffect(() => {
    const el = numberRef.current
    if (!el) return
    const write = (value: number) => {
      el.textContent = format.format(value)
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      write(parsed.target)
      return
    }

    let raf = 0
    let start: number | null = null
    const step = (now: number) => {
      if (start === null) start = now
      const t = Math.min((now - start) / countUpDuration, 1)
      if (t < 1) {
        write(parsed.target * countEase(t))
        raf = requestAnimationFrame(step)
      } else {
        write(parsed.target)
      }
    }
    const play = () => {
      cancelAnimationFrame(raf)
      start = null
      raf = requestAnimationFrame(step)
    }

    write(0)
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) play()
        else {
          cancelAnimationFrame(raf)
          write(0)
        }
      },
      IN_VIEW_OPTIONS,
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [parsed, format])

  return (
    <span aria-hidden className="tabular-nums">
      {parsed.prefix && <span className="whitespace-pre">{parsed.prefix}</span>}
      <span ref={numberRef}>{format.format(parsed.target)}</span>
      {parsed.suffix && <span className="whitespace-pre">{parsed.suffix}</span>}
    </span>
  )
}

export interface StatValueProps extends React.ComponentProps<"div"> {
  countUp?: boolean
}

export function StatValue({ className, countUp = false, children, ...props }: StatValueProps) {
  const slots = useStatSlots()
  const parsed = React.useMemo(
    () => (countUp ? parseMetric(children) : null),
    [countUp, children],
  )
  return (
    <div data-slot="stat-value" className={slots.value({ className })} {...props}>
      {parsed ? (
        <>
          <span className="sr-only">{children}</span>
          <RollingNumber key={String(children)} parsed={parsed} />
        </>
      ) : (
        children
      )}
    </div>
  )
}

export function StatCaption({ className, ...props }: React.ComponentProps<"div">) {
  const slots = useStatSlots()
  return <div data-slot="stat-caption" className={slots.caption({ className })} {...props} />
}

export function StatFooter({ className, ...props }: React.ComponentProps<"div">) {
  const slots = useStatSlots()
  return <div data-slot="stat-footer" className={slots.footer({ className })} {...props} />
}

export function StatIcon({ className, ...props }: React.ComponentProps<"div">) {
  const slots = useStatSlots()
  return <div data-slot="stat-icon" aria-hidden className={slots.icon({ className })} {...props} />
}

const TREND_ARROW = { up: TrendUp, down: TrendDown, neutral: Minus } as const
const TREND_TONE = {
  positive: "border-transparent bg-success/10 text-success-strong",
  negative: "border-transparent bg-destructive/10 text-destructive-strong",
  neutral: "border-transparent bg-muted text-muted-foreground",
} as const

export interface StatTrendProps extends React.ComponentProps<"span"> {
  direction?: "up" | "down" | "neutral"
  inverted?: boolean
}

export function StatTrend({
  className,
  direction = "up",
  inverted = false,
  children,
  ...props
}: StatTrendProps) {
  const slots = useStatSlots()
  const Arrow = TREND_ARROW[direction]
  const tone =
    direction === "neutral"
      ? "neutral"
      : (direction === "up") !== inverted
        ? "positive"
        : "negative"

  return (
    <span
      data-slot="stat-trend"
      data-direction={direction}
      className={slots.trend({ className: cn(TREND_TONE[tone], className) })}
      {...props}
    >
      <Arrow weight="bold" aria-hidden />
      {children}
    </span>
  )
}

export interface StatSparklineProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  data: number[]
  strokeWidth?: number
  tooltip?: boolean
  valueFormatter?: (value: number) => string
}

export function StatSparkline({
  data,
  strokeWidth = 2,
  tooltip = false,
  valueFormatter,
  className,
  ...props
}: StatSparklineProps) {
  const { slots } = useStatContext("StatSparkline")
  return (
    <Chart
      data={data}
      sparkline
      data-slot="stat-sparkline"
      aria-hidden
      className={slots.sparkline({
        className: cn("h-14 w-auto overflow-hidden", className),
      })}
      {...props}
    >
      <ChartArea />
      <ChartLine strokeWidth={strokeWidth} hideActiveDot={!tooltip} />
      {tooltip && (
        <ChartTooltip valueFormatter={valueFormatter} labelFormatter={(i) => `Point ${i}`} />
      )}
    </Chart>
  )
}

export const statGroupVariants = tv({
  base: "grid gap-px overflow-hidden rounded-xl bg-border",
  variants: {
    variant: {
      default: ["shadow-xs ring-1 ring-edge", inFlowSurface],
      outline: ["shadow-none ring-1 ring-edge", inFlowSurface],
      elevated: "shadow-lg ring-1 ring-edge [--surface:var(--card)]",
      plain: "rounded-none shadow-none ring-0",
      // pt-0: each tile's 40px header band is the top padding, as on a lone inset tile.
      inset: "gap-2 bg-well p-2 pt-0 shadow-none ring-1 ring-edge",
    },
    columns: {
      2: "grid-cols-1 sm:grid-cols-2",
      3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
      4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
      5: "grid-cols-1 sm:grid-cols-3 lg:grid-cols-5",
      6: "grid-cols-1 sm:grid-cols-3 lg:grid-cols-6",
    },
  },
  defaultVariants: {
    variant: "default",
    columns: 4,
  },
})

export interface StatGroupProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof statGroupVariants> {
  asChild?: boolean
}

export function StatGroup({
  className,
  variant,
  columns,
  asChild = false,
  ...props
}: StatGroupProps) {
  const Comp = asChild ? Slot.Root : "div"
  return (
    <StatGroupContext.Provider value={variant ?? "default"}>
      <Comp
        data-slot="stat-group"
        className={statGroupVariants({ variant, columns, className })}
        {...props}
      />
    </StatGroupContext.Provider>
  )
}
