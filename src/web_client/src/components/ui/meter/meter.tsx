// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { tv, type VariantProps } from "@/lib/tv"
import { createContext } from "@/lib/create-context"
import { progressVariants } from "@/components/ui/progress"

export const meterVariants = tv({
  slots: {
    root: "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2",
    label: "col-start-1 min-w-0 truncate",
    value: "col-start-2 text-right",
    track: "col-span-full",
  },
})

export type MeterTone = NonNullable<VariantProps<typeof progressVariants>["tone"]>
export type MeterSize = NonNullable<VariantProps<typeof progressVariants>["size"]>
export type MeterLevel = "optimal" | "suboptimal" | "critical"

const LEVEL_TONE: Record<MeterLevel, MeterTone> = {
  optimal: "success",
  suboptimal: "warning",
  critical: "destructive",
}

export function getMeterLevel({
  value,
  min = 0,
  max = 100,
  low,
  high,
  optimum,
}: {
  value: number
  min?: number
  max?: number
  low?: number
  high?: number
  optimum?: number
}): MeterLevel {
  const lo = clamp(low ?? min, min, max)
  const hi = clamp(high ?? max, lo, max)
  const opt = clamp(optimum ?? (min + max) / 2, min, max)
  if (opt < lo) return value <= lo ? "optimal" : value <= hi ? "suboptimal" : "critical"
  if (opt > hi) return value >= hi ? "optimal" : value >= lo ? "suboptimal" : "critical"
  return value >= lo && value <= hi ? "optimal" : "suboptimal"
}

function clamp(n: number, min: number, max: number) {
  return Math.min(Math.max(n, min), max)
}

const subscribeNever = () => () => {}
const SERVER_LOCALE = "en-US"
const runtimeLocale = () => new Intl.NumberFormat().resolvedOptions().locale

function useLocale(locale?: Intl.LocalesArgument): Intl.LocalesArgument {
  const runtime = React.useSyncExternalStore(subscribeNever, runtimeLocale, () => SERVER_LOCALE)
  return locale ?? runtime
}

function formatMeterValue(
  value: number,
  min: number,
  max: number,
  locale: Intl.LocalesArgument,
  format?: Intl.NumberFormatOptions,
) {
  const fraction = max === min ? 0 : (value - min) / (max - min)
  if (!format) {
    return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(fraction)
  }
  return new Intl.NumberFormat(locale, format).format(format.style === "percent" ? fraction : value)
}

type Slots = ReturnType<typeof meterVariants>
type ProgressSlots = ReturnType<typeof progressVariants>

const [MeterProvider, useMeterContext] = createContext<{
  value: number
  min: number
  max: number
  percent: number
  formattedValue: string
  level: MeterLevel | undefined
  slots: Slots
  bar: ProgressSlots
  labelId: string
}>("Meter")

function containsLabel(children: React.ReactNode): boolean {
  return React.Children.toArray(children).some((child) => {
    if (!React.isValidElement(child)) return false
    if (child.type === MeterLabel) return true
    const nested = (child.props as { children?: React.ReactNode }).children
    return nested ? containsLabel(nested) : false
  })
}

export interface MeterProps extends Omit<React.ComponentProps<"div">, "children"> {
  value: number
  min?: number
  max?: number
  low?: number
  high?: number
  optimum?: number
  format?: Intl.NumberFormatOptions
  locale?: Intl.LocalesArgument
  getAriaValueText?: (formattedValue: string, value: number) => string
  size?: MeterSize
  tone?: MeterTone
  children?: React.ReactNode
}

function Meter({
  value,
  min = 0,
  max = 100,
  low,
  high,
  optimum,
  format,
  locale,
  getAriaValueText,
  size,
  tone,
  className,
  children,
  "aria-valuetext": ariaValueText,
  ...props
}: MeterProps) {
  const labelId = React.useId()
  const resolvedLocale = useLocale(locale)
  const reading = Number.isFinite(value) ? clamp(value, min, max) : min
  const percent = max === min ? 0 : ((reading - min) / (max - min)) * 100
  const formattedValue = formatMeterValue(reading, min, max, resolvedLocale, format)

  const thresholds = low !== undefined || high !== undefined || optimum !== undefined
  const level = thresholds ? getMeterLevel({ value: reading, min, max, low, high, optimum }) : undefined
  const slots = meterVariants()
  const bar = progressVariants({ size, tone: tone ?? (level ? LEVEL_TONE[level] : "foreground") })

  const labelled = containsLabel(children) && !props["aria-label"] && !props["aria-labelledby"]

  return (
    <MeterProvider
      value={reading}
      min={min}
      max={max}
      percent={percent}
      formattedValue={formattedValue}
      level={level}
      slots={slots}
      bar={bar}
      labelId={labelId}
    >
      <div
        role="meter"
        data-slot="meter"
        data-level={level}
        aria-valuenow={reading}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={ariaValueText ?? (getAriaValueText ? getAriaValueText(formattedValue, reading) : formattedValue)}
        aria-labelledby={labelled ? labelId : undefined}
        className={slots.root({ className })}
        {...props}
      >
        {children ?? (
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        )}
      </div>
    </MeterProvider>
  )
}

export type MeterLabelProps = React.ComponentProps<"span">

function MeterLabel({ className, id, ...props }: MeterLabelProps) {
  const { slots, bar, labelId } = useMeterContext("MeterLabel")
  return (
    <span
      data-slot="meter-label"
      id={id ?? labelId}
      className={slots.label({ className: bar.label({ className }) })}
      {...props}
    />
  )
}

export interface MeterValueProps extends Omit<React.ComponentProps<"span">, "children"> {
  children?: (formattedValue: string, value: number) => React.ReactNode
}

function MeterValue({ className, children, ...props }: MeterValueProps) {
  const { slots, bar, formattedValue, value } = useMeterContext("MeterValue")
  return (
    <span
      data-slot="meter-value"
      aria-hidden="true"
      className={slots.value({ className: bar.value({ className }) })}
      {...props}
    >
      {children ? children(formattedValue, value) : formattedValue}
    </span>
  )
}

export type MeterTrackProps = React.ComponentProps<"div">

function MeterTrack({ className, ...props }: MeterTrackProps) {
  const { slots, bar } = useMeterContext("MeterTrack")
  return <div data-slot="meter-track" className={slots.track({ className: bar.track({ className }) })} {...props} />
}

export type MeterIndicatorProps = Omit<React.ComponentProps<"div">, "children">

function MeterIndicator({ className, style, ...props }: MeterIndicatorProps) {
  const { bar, percent, level } = useMeterContext("MeterIndicator")
  return (
    <div
      data-slot="meter-indicator"
      data-level={level}
      className={bar.indicator({ className })}
      style={{ width: `${percent}%`, ...style }}
      {...props}
    />
  )
}

export { Meter, MeterLabel, MeterValue, MeterTrack, MeterIndicator }
