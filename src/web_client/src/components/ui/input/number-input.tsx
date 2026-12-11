"use client"

import * as React from "react"
import { CaretUp, CaretDown, Minus, Plus } from "koala-icons"

import { tv } from "@/lib/tv"
import { useControlSize } from "@/lib/density"
import { useLabels } from "@/lib/labels"
import { useFieldContext } from "@/lib/field-context"
import {
  InputRoot,
  InputField,
  type InputFieldProps,
  type InputRootProps,
} from "./input"

const numberStepperVariants = tv({
  slots: {
    rail: "flex shrink-0 self-stretch border-input",
    button: [
      "flex flex-1 cursor-pointer items-center justify-center",
      "text-muted-foreground hover:text-foreground hover:bg-accent",
      "transition-[color,background-color,scale] duration-fast ease-out",
      "disabled:pointer-events-none disabled:opacity-40",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset",
      "[&_svg]:pointer-events-none [&_svg]:shrink-0",
    ],
  },
  variants: {
    size: {
      sm: { rail: "w-6", button: "[&_svg:not([class*='size-'])]:size-3" },
      md: { rail: "w-7", button: "[&_svg:not([class*='size-'])]:size-3.5" },
      lg: { rail: "w-8", button: "[&_svg:not([class*='size-'])]:size-4" },
    },
    edge: {
      right: { rail: "border-l" },
      left: { rail: "border-r" },
    },
    layout: {
      stacked: { rail: "flex-col pointer-coarse:w-20 pointer-coarse:flex-row-reverse" },
      inline: { rail: "pointer-coarse:w-10" },
    },
    static: { true: { button: "active:scale-100" }, false: { button: "" } },
  },
  compoundVariants: [
    { size: "sm", edge: "right", class: { rail: "-mr-2.5" } },
    { size: "sm", edge: "left", class: { rail: "-ml-2.5" } },
    { size: "md", edge: "right", class: { rail: "-mr-3" } },
    { size: "md", edge: "left", class: { rail: "-ml-3" } },
    { size: "lg", edge: "right", class: { rail: "-mr-3.5" } },
    { size: "lg", edge: "left", class: { rail: "-ml-3.5" } },
  ],
  defaultVariants: { size: "md", edge: "right", layout: "stacked", static: false },
})

function decimalsOf(step: number): number {
  const s = String(step)
  const dot = s.indexOf(".")
  return dot === -1 ? 0 : s.length - dot - 1
}

function clamp(value: number, min: number | undefined, max: number | undefined): number {
  if (min != null && value < min) return min
  if (max != null && value > max) return max
  return value
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

export interface NumberInputProps
  extends Omit<InputFieldProps, "value" | "defaultValue" | "onChange" | "type"> {
  value?: number | null
  defaultValue?: number | null
  onValueChange?: (value: number | null) => void
  min?: number
  max?: number
  step?: number
  precision?: number
  layout?: "stacked" | "inline"
  size?: InputRootProps["size"]
  hasError?: boolean
  static?: boolean
  rootClassName?: string
}

export function NumberInput({
  value,
  defaultValue,
  onValueChange,
  min,
  max,
  step = 1,
  precision,
  layout = "stacked",
  size,
  hasError,
  disabled,
  static: isStatic,
  rootClassName,
  className,
  id,
  "aria-describedby": ariaDescribedBy,
  ...fieldProps
}: NumberInputProps) {
  const labels = useLabels()
  const decimals = React.useMemo(() => precision ?? decimalsOf(step), [precision, step])
  const isControlled = value !== undefined

  const [internal, setInternal] = React.useState(() =>
    defaultValue == null ? "" : String(defaultValue),
  )
  const displayed = isControlled ? (value == null ? "" : String(value)) : internal

  const numeric =
    displayed === "" || displayed === "-" || displayed === "." ? null : Number(displayed)

  const numericRef = React.useRef<number>(numeric ?? min ?? 0)
  React.useEffect(() => {
    numericRef.current = numeric ?? min ?? 0
  }, [numeric, min])

  const field = useFieldContext()
  const resolvedDisabled = disabled ?? field?.disabled ?? false

  const commit = React.useCallback(
    (next: string, numeric: number | null) => {
      if (!isControlled) setInternal(next)
      onValueChange?.(numeric)
    },
    [isControlled, onValueChange],
  )

  const stepBy = React.useCallback(
    (direction: 1 | -1) => {
      const base = Number.isFinite(numericRef.current) ? numericRef.current : (min ?? 0)
      const next = round(clamp(base + direction * step, min, max), decimals)
      numericRef.current = next
      commit(String(next), next)
    },
    [commit, decimals, max, min, step],
  )

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value
    if (raw !== "" && !/^-?\d*\.?\d*$/.test(raw)) return
    const numeric = raw === "" || raw === "-" || raw === "." ? null : Number(raw)
    commit(raw, numeric)
  }

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (displayed === "" || displayed === "-" || displayed === ".") {
      commit("", null)
    } else {
      const clamped = round(clamp(Number(displayed), min, max), decimals)
      numericRef.current = clamped
      commit(String(clamped), clamped)
    }
    fieldProps.onBlur?.(e)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault()
      stepBy(1)
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      stepBy(-1)
    }
    fieldProps.onKeyDown?.(e)
  }

  const atMax = max != null && numeric != null && numeric >= max
  const atMin = min != null && numeric != null && numeric <= min

  const resolvedSize = useControlSize(size)
  const slots = numberStepperVariants({ size: resolvedSize, layout, static: isStatic })
  const railClass = (edge: "left" | "right") =>
    numberStepperVariants({ size: resolvedSize, layout, edge, static: isStatic }).rail()

  const holdTimers = React.useRef<{ timeout?: number; interval?: number }>({})
  const stopHold = React.useCallback(() => {
    window.clearTimeout(holdTimers.current.timeout)
    window.clearInterval(holdTimers.current.interval)
    holdTimers.current = {}
  }, [])
  React.useEffect(() => stopHold, [stopHold])

  const startHold = (direction: 1 | -1) => {
    stepBy(direction)
    holdTimers.current.timeout = window.setTimeout(() => {
      holdTimers.current.interval = window.setInterval(() => stepBy(direction), 60)
    }, 400)
  }

  const stepper = (direction: 1 | -1, atBound: boolean) => {
    const isUp = direction === 1
    const Icon = layout === "inline" ? (isUp ? Plus : Minus) : isUp ? CaretUp : CaretDown
    return (
      <button
        type="button"
        tabIndex={-1}
        data-slot={isUp ? "number-input-increment" : "number-input-decrement"}
        aria-label={isUp ? labels.increase : labels.decrease}
        disabled={resolvedDisabled || atBound}
        className={slots.button()}
        onPointerDown={(e) => {
          e.preventDefault()
          if (e.button === 0) startHold(direction)
        }}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
      >
        <Icon weight="bold" aria-hidden="true" />
      </button>
    )
  }

  const inputField = (
    <InputField
      id={id ?? field?.id}
      type="text"
      inputMode={decimals > 0 ? "decimal" : "numeric"}
      role="spinbutton"
      aria-valuenow={numeric ?? undefined}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-describedby={ariaDescribedBy ?? field?.describedBy}
      className={`tabular-nums ${layout === "inline" ? "text-center" : ""} ${className ?? ""}`}
      value={displayed}
      disabled={resolvedDisabled}
      {...fieldProps}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  )

  return (
    <InputRoot size={resolvedSize} hasError={hasError} disabled={disabled} className={rootClassName}>
      {layout === "inline" ? (
        <>
          <span className={railClass("left")}>{stepper(-1, atMin)}</span>
          {inputField}
          <span className={railClass("right")}>{stepper(1, atMax)}</span>
        </>
      ) : (
        <>
          {inputField}
          <span className={railClass("right")}>
            {stepper(1, atMax)}
            <span className="h-px w-full bg-input" aria-hidden="true" />
            {stepper(-1, atMin)}
          </span>
        </>
      )}
    </InputRoot>
  )
}
