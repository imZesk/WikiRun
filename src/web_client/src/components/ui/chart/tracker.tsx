// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { CheckCircle, CircleDashed, Warning, WarningCircle, Wrench, XCircle, type IconComponent } from "koala-icons"

import { createContext } from "@/lib/create-context"
import { tv, type VariantProps } from "@/lib/tv"
import { Tooltip, TooltipGroup } from "@/components/ui/tooltip"

/* Tracker: an uptime / status bar. One thin block per period (usually a day), coloured by the
 * reserved status scale (good → warning → serious → critical), never by the categorical series
 * palette. Colour is never the only channel: every block carries its status in its accessible
 * name and tooltip (icon + text), the legend pairs each swatch with an icon and a label, and under
 * forced colours the statuses switch to distinct shapes (height, hatch, outline). */

export type TrackerStatus = "operational" | "degraded" | "partial" | "outage" | "maintenance" | "empty"

/** Severity order: the order statuses list in the legend. */
export const TRACKER_STATUSES: readonly TrackerStatus[] = [
  "operational",
  "degraded",
  "partial",
  "outage",
  "maintenance",
  "empty",
]

export const TRACKER_STATUS_LABELS: Record<TrackerStatus, string> = {
  operational: "Operational",
  degraded: "Degraded",
  partial: "Partial outage",
  outage: "Major outage",
  maintenance: "Maintenance",
  empty: "No data",
}

const TRACKER_ICONS: Record<TrackerStatus, IconComponent> = {
  operational: CheckCircle,
  degraded: Warning,
  partial: WarningCircle,
  outage: XCircle,
  maintenance: Wrench,
  empty: CircleDashed,
}

export const trackerVariants = tv({
  slots: {
    root: "flex w-full flex-col gap-3",
    track: "flex w-full items-end outline-none",
    // The block is the hit target: it owns the 2px gap as padding (1px each side) so the pointer
    // never falls between two blocks, and only the fill inside it paints.
    block: [
      "group/block relative flex h-full min-w-0 flex-1 items-end px-px outline-none first:pl-0 last:pr-0",
    ],
    fill: [
      "block h-full w-full rounded-[calc(var(--radius-xs)*0.4)]",
      "group-first/block:rounded-l-sm group-last/block:rounded-r-sm",
      "transition-[translate,filter] duration-fast ease-out motion-reduce:transition-none",
      // Lift: the hovered / focused block rises a touch and brightens. Never scales.
      "group-hover/block:-translate-y-0.5 group-hover/block:brightness-110",
      "group-focus-visible/block:-translate-y-0.5 group-focus-visible/block:brightness-110",
      "group-focus-visible/block:outline-2 group-focus-visible/block:outline-offset-2 group-focus-visible/block:outline-focus",
      "forced-colors:forced-color-adjust-none",
    ],
    legend: "flex flex-wrap items-center gap-x-4 gap-y-2",
    legendItem: "flex items-center gap-1.5 text-xs",
    legendSwatch: "h-3 w-1 shrink-0 rounded-[calc(var(--radius-xs)*0.4)] forced-colors:forced-color-adjust-none",
    legendIcon: "size-3.5 shrink-0",
    legendLabel: "font-medium text-foreground",
    tooltip: "flex min-w-32 flex-col gap-1",
    tooltipStatus: "flex items-center gap-1.5 text-xs font-medium text-popover-foreground",
    tooltipLabel: "text-xs tabular-nums text-muted-foreground",
  },
  variants: {
    size: {
      sm: { track: "h-6" },
      md: { track: "h-8" },
      lg: { track: "h-10" },
    },
    status: {
      // Forced colours: background colours collapse to the system palette, so each status takes a
      // shape of its own: full bar, shorter bars as severity rises, a hatch for an outage, an
      // outline for maintenance and a low stub for no data.
      operational: {
        fill: "bg-chart-good forced-colors:bg-[CanvasText]",
        legendSwatch: "bg-chart-good forced-colors:bg-[CanvasText]",
        legendIcon: "text-chart-good",
      },
      degraded: {
        fill: "bg-chart-warning forced-colors:h-2/3 forced-colors:bg-[CanvasText]",
        legendSwatch: "bg-chart-warning forced-colors:h-2 forced-colors:bg-[CanvasText]",
        legendIcon: "text-chart-warning",
      },
      partial: {
        fill: "bg-chart-serious forced-colors:h-1/3 forced-colors:bg-[CanvasText]",
        legendSwatch: "bg-chart-serious forced-colors:h-1 forced-colors:bg-[CanvasText]",
        legendIcon: "text-chart-serious",
      },
      outage: {
        fill: "bg-chart-critical forced-colors:bg-[repeating-linear-gradient(135deg,CanvasText_0_2px,Canvas_2px_4px)] forced-colors:outline forced-colors:outline-1 forced-colors:outline-[CanvasText]",
        legendSwatch:
          "bg-chart-critical forced-colors:bg-[repeating-linear-gradient(135deg,CanvasText_0_2px,Canvas_2px_4px)] forced-colors:outline forced-colors:outline-1 forced-colors:outline-[CanvasText]",
        legendIcon: "text-chart-critical",
      },
      maintenance: {
        fill: "bg-info forced-colors:border forced-colors:border-[CanvasText] forced-colors:bg-[Canvas]",
        legendSwatch: "bg-info forced-colors:border forced-colors:border-[CanvasText] forced-colors:bg-[Canvas]",
        legendIcon: "text-info",
      },
      empty: {
        fill: "bg-muted-foreground/20 forced-colors:h-1 forced-colors:bg-[GrayText]",
        legendSwatch: "bg-muted-foreground/20 forced-colors:h-0.5 forced-colors:bg-[GrayText]",
        legendIcon: "text-muted-foreground",
      },
    },
  },
  defaultVariants: { size: "md" },
})

export interface TrackerBlock {
  key?: string
  status: TrackerStatus
  /** The period the block covers ("Oct 3"). Leads the block's accessible name and tooltip. */
  label?: string
  /** Extra tooltip content, under the status and label (incident title, minutes down…). */
  tooltip?: React.ReactNode
}

interface TrackerContextValue {
  statuses: TrackerStatus[]
  labels: Record<TrackerStatus, string>
}

const [TrackerProvider, useTrackerContext] = createContext<TrackerContextValue>("Tracker")

function resolveLabels(statusLabels?: Partial<Record<TrackerStatus, string>>): Record<TrackerStatus, string> {
  return statusLabels ? { ...TRACKER_STATUS_LABELS, ...statusLabels } : TRACKER_STATUS_LABELS
}

/** The accessible name of one block: "Oct 3: Degraded". */
export function trackerBlockName(block: TrackerBlock, index: number, labels = TRACKER_STATUS_LABELS): string {
  return `${block.label ?? `Period ${index + 1}`}: ${labels[block.status]}`
}

export interface TrackerProps
  extends React.ComponentProps<"div">,
    Omit<VariantProps<typeof trackerVariants>, "status"> {
  data: TrackerBlock[]
  /** Accessible name of the track ("API uptime, last 90 days"). */
  label?: string
  /** Rename any status ("Down" for "Major outage"); feeds blocks, tooltips and the legend. */
  statusLabels?: Partial<Record<TrackerStatus, string>>
  /** Show a tooltip on hover / focus. Default true. */
  tooltip?: boolean
}

export function Tracker({
  data,
  size,
  label,
  statusLabels,
  tooltip = true,
  className,
  children,
  ...props
}: TrackerProps) {
  const slots = trackerVariants({ size })
  const labels = React.useMemo(() => resolveLabels(statusLabels), [statusLabels])
  const statuses = React.useMemo(() => {
    const present = new Set(data.map((block) => block.status))
    return TRACKER_STATUSES.filter((status) => present.has(status))
  }, [data])

  // Roving focus: the track is a single tab stop; arrows / Home / End move between blocks.
  const [focusIndex, setFocusIndex] = React.useState(0)
  const blocksRef = React.useRef<Array<HTMLLIElement | null>>([])
  const current = Math.min(focusIndex, Math.max(data.length - 1, 0))

  const move = (next: number) => {
    const target = Math.max(0, Math.min(data.length - 1, next))
    setFocusIndex(target)
    blocksRef.current[target]?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const keys: Record<string, number> = {
      ArrowRight: current + 1,
      ArrowDown: current + 1,
      ArrowLeft: current - 1,
      ArrowUp: current - 1,
      Home: 0,
      End: data.length - 1,
    }
    if (!(event.key in keys)) return
    event.preventDefault()
    move(keys[event.key])
  }

  const blocks = data.map((block, i) => {
    const Icon = TRACKER_ICONS[block.status]
    const item = (
      <li
        key={block.key ?? i}
        ref={(node) => {
          blocksRef.current[i] = node
        }}
        data-slot="tracker-block"
        data-status={block.status}
        aria-label={trackerBlockName(block, i, labels)}
        tabIndex={i === current ? 0 : -1}
        className={slots.block()}
        onFocus={() => setFocusIndex(i)}
      >
        <span aria-hidden className={slots.fill({ status: block.status })} />
      </li>
    )
    if (!tooltip) return item
    return (
      <Tooltip
        key={block.key ?? i}
        placement="top"
        content={
          <div data-slot="tracker-tooltip" className={slots.tooltip()}>
            <div className={slots.tooltipStatus()}>
              <Icon className={trackerVariants({ status: block.status }).legendIcon()} />
              {labels[block.status]}
            </div>
            {block.label && <div className={slots.tooltipLabel()}>{block.label}</div>}
            {block.tooltip}
          </div>
        }
      >
        {item}
      </Tooltip>
    )
  })

  return (
    <TrackerProvider statuses={statuses} labels={labels}>
      <div data-slot="tracker" className={slots.root({ className })} {...props}>
        <ul data-slot="tracker-track" aria-label={label} className={slots.track()} onKeyDown={onKeyDown}>
          {tooltip ? (
            <TooltipGroup variant="graph" touch className="px-2.5 py-2" offset={[0, 10]}>
              {blocks}
            </TooltipGroup>
          ) : (
            blocks
          )}
        </ul>
        {children}
      </div>
    </TrackerProvider>
  )
}

export interface TrackerLegendProps extends React.ComponentProps<"ul"> {
  /** Statuses to key. Inside a Tracker it defaults to the statuses its data uses; outside one
   *  (a shared legend under several trackers) pass them here. */
  statuses?: TrackerStatus[]
  statusLabels?: Partial<Record<TrackerStatus, string>>
}

function useOptionalTrackerContext(): TrackerContextValue | null {
  // The legend also stands alone (one key under several stacked trackers). The context hook throws
  // outside a Tracker; it is still called on every render, so the hook order never changes.
  try {
    return useTrackerContext("TrackerLegend")
  } catch {
    return null
  }
}

export function TrackerLegend({ statuses, statusLabels, className, ...props }: TrackerLegendProps) {
  const context = useOptionalTrackerContext()
  const labels = statusLabels ? resolveLabels(statusLabels) : (context?.labels ?? TRACKER_STATUS_LABELS)
  const keyed = statuses
    ? TRACKER_STATUSES.filter((status) => statuses.includes(status))
    : (context?.statuses ?? TRACKER_STATUSES)
  const slots = trackerVariants()
  return (
    <ul data-slot="tracker-legend" className={slots.legend({ className })} {...props}>
      {keyed.map((status) => {
        const Icon = TRACKER_ICONS[status]
        const tone = trackerVariants({ status })
        return (
          <li key={status} data-slot="tracker-legend-item" data-status={status} className={slots.legendItem()}>
            <span aria-hidden className={tone.legendSwatch()} />
            <Icon className={tone.legendIcon()} />
            <span className={slots.legendLabel()}>{labels[status]}</span>
          </li>
        )
      })}
    </ul>
  )
}
