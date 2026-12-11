// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Star } from "koala-icons"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { tv, type VariantProps } from "@/lib/tv"
import { hitY } from "@/lib/hit-area"

type IconLike = React.ComponentType<{ className?: string; weight?: "regular" | "bold"; "aria-hidden"?: boolean }>

export const ratingVariants = tv({
  slots: {
    root: "inline-flex items-center gap-0.5",
    item: [
      "relative inline-flex shrink-0 items-center justify-center rounded-sm p-0.5",
      "transition-transform duration-fast ease-out",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "disabled:pointer-events-none disabled:opacity-50",
      hitY,
    ],
    star: "relative inline-flex shrink-0",
    starEmpty: "text-muted-foreground/35",
    fillClip: "absolute inset-y-0 left-0 overflow-hidden",
    starFull: "",
  },
  variants: {
    size: {
      sm: { star: "size-4", starEmpty: "size-4", starFull: "size-4" },
      md: { star: "size-5", starEmpty: "size-5", starFull: "size-5" },
      lg: { star: "size-7", starEmpty: "size-7", starFull: "size-7" },
    },
    variant: {
      outline: {},
      filled: { starEmpty: "text-muted-foreground/25", starFull: "fill-current" },
    },
    tone: {
      amber: { starFull: "text-rating" },
      red: { starFull: "text-rating-red" },
    },
    interactive: {
      true: { item: "cursor-pointer" },
      false: { item: "p-0" },
    },
  },
  defaultVariants: {
    size: "md",
    variant: "filled",
    tone: "amber",
    interactive: true,
  },
})

type RatingSlots = ReturnType<typeof ratingVariants>

function RatingStar({
  pct,
  slots,
  icon: IconComp,
}: {
  pct: number
  slots: RatingSlots
  icon: IconLike
}) {
  return (
    <span className={slots.star()} aria-hidden>
      <IconComp weight="bold" className={slots.starEmpty()} />
      <span className={slots.fillClip()} style={{ width: `${pct}%` }}>
        <IconComp className={slots.starFull()} />
      </span>
    </span>
  )
}

export interface RatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue" | "dir">,
    Omit<VariantProps<typeof ratingVariants>, "interactive"> {
  max?: number
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  readOnly?: boolean
  disabled?: boolean
  name?: string
  icon?: IconLike
  "aria-label"?: string
}

export function Rating({
  className,
  size,
  variant,
  tone,
  max = 5,
  value,
  defaultValue,
  onValueChange,
  readOnly = false,
  disabled = false,
  name,
  icon = Star,
  "aria-label": ariaLabel = "Rating",
  ...props
}: RatingProps) {
  const isControlled = value !== undefined
  const [internal, setInternal] = React.useState(defaultValue ?? 0)
  const selected = isControlled ? value : internal
  const [hover, setHover] = React.useState<number | null>(null)

  const stars = Array.from({ length: Math.max(0, max) }, (_, i) => i + 1)
  const fillFor = (i: number, active: number) =>
    Math.max(0, Math.min(100, (active - (i - 1)) * 100))

  if (readOnly) {
    const slots = ratingVariants({ size, variant, tone, interactive: false })
    return (
      <div
        data-slot="rating"
        role="img"
        aria-label={`${ariaLabel}: ${selected} of ${max}`}
        className={slots.root({ className })}
        {...props}
      >
        {stars.map((i) => (
          <span key={i} className={slots.item()}>
            <RatingStar pct={fillFor(i, selected)} slots={slots} icon={icon} />
          </span>
        ))}
      </div>
    )
  }

  const slots = ratingVariants({ size, variant, tone, interactive: true })
  const active = hover ?? selected
  const select = (next: number) => {
    if (!isControlled) setInternal(next)
    onValueChange?.(next)
  }
  const clearHover = () => setHover(null)

  return (
    <RadioGroupPrimitive.Root
      data-slot="rating"
      aria-label={ariaLabel}
      className={slots.root({ className })}
      value={String(selected)}
      onValueChange={(v) => select(Number(v))}
      disabled={disabled}
      name={name}
      onPointerLeave={clearHover}
      {...props}
    >
      {stars.map((i) => (
        <RadioGroupPrimitive.Item
          key={i}
          value={String(i)}
          aria-label={`${ariaLabel.replace(/:.*/, "")} ${i} of ${max}`}
          className={slots.item()}
          onMouseEnter={() => !disabled && setHover(i)}
        >
          <RatingStar pct={fillFor(i, active)} slots={slots} icon={icon} />
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}
