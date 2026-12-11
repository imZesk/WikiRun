// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Check, Circle } from "koala-icons"

import { tv } from "@/lib/tv"
import { createContext } from "@/lib/create-context"
import { AnimatedLabel } from "@/components/ui/animated-label"

const passwordStrengthVariants = tv({
  slots: {
    root: "flex w-full flex-col gap-2",
    meter: "flex w-full items-center gap-1.5",
    segment:
      "h-1.5 flex-1 rounded-full bg-muted transition-colors duration-base ease-out",
    label:
      "text-sm font-medium tabular-nums transition-colors duration-fast ease-out",
    list: "flex flex-col gap-1.5",
    item: "flex items-center gap-2 text-sm text-pretty transition-colors duration-fast ease-out",
    itemIcon: "relative flex size-4 shrink-0 items-center justify-center",
  },
})

export interface PasswordRule {
  id: string
  label: string
  test: (value: string) => boolean
}

interface ResolvedRule extends PasswordRule {
  met: boolean
}

export const defaultPasswordRules: PasswordRule[] = [
  { id: "length", label: "At least 8 characters", test: (v) => v.length >= 8 },
  {
    id: "case",
    label: "Upper & lowercase letters",
    test: (v) => /[a-z]/.test(v) && /[A-Z]/.test(v),
  },
  { id: "number", label: "At least one number", test: (v) => /\d/.test(v) },
  {
    id: "symbol",
    label: "At least one symbol",
    test: (v) => /[^A-Za-z0-9]/.test(v),
  },
]

type Tone = "empty" | "destructive" | "orange" | "warning" | "success"

const LEVELS: { label: string; tone: Tone }[] = [
  { label: "", tone: "empty" },
  { label: "Weak", tone: "destructive" },
  { label: "Fair", tone: "orange" },
  { label: "Good", tone: "warning" },
  { label: "Strong", tone: "success" },
]

const TONE_FILL: Record<Tone, string> = {
  empty: "",
  destructive: "bg-destructive",
  orange: "bg-orange",
  warning: "bg-warning",
  success: "bg-success",
}

const TONE_TEXT: Record<Tone, string> = {
  empty: "text-muted-foreground",
  destructive: "text-destructive",
  orange: "text-orange",
  warning: "text-warning",
  success: "text-success",
}

const SEGMENT_COUNT = 4

export function getPasswordStrength(
  value: string,
  rules: PasswordRule[] = defaultPasswordRules,
) {
  const resolved: ResolvedRule[] = rules.map((rule) => ({
    ...rule,
    met: rule.test(value),
  }))
  const score = resolved.filter((r) => r.met).length
  const max = resolved.length
  let level = max === 0 ? 0 : Math.round((score / max) * SEGMENT_COUNT)
  if (value.length > 0 && level === 0) level = 1
  const { label, tone } = LEVELS[level]
  return { score, max, level, label, tone, rules: resolved }
}

type Strength = ReturnType<typeof getPasswordStrength>
type Slots = ReturnType<typeof passwordStrengthVariants>

const [PasswordStrengthProvider, usePasswordStrengthContext] =
  createContext<{ strength: Strength; slots: Slots }>("PasswordStrength")

export interface PasswordStrengthProps
  extends React.ComponentPropsWithoutRef<"div"> {
  value: string
  rules?: PasswordRule[]
}

function PasswordStrength({
  value,
  rules = defaultPasswordRules,
  className,
  children,
  ...props
}: PasswordStrengthProps) {
  const strength = React.useMemo(
    () => getPasswordStrength(value, rules),
    [value, rules],
  )
  const slots = passwordStrengthVariants()

  return (
    <PasswordStrengthProvider strength={strength} slots={slots}>
      <div
        data-slot="password-strength"
        data-level={strength.level}
        className={slots.root({ className })}
        {...props}
      >
        {children}
      </div>
    </PasswordStrengthProvider>
  )
}

export type PasswordStrengthMeterProps = React.ComponentPropsWithoutRef<"div">

function PasswordStrengthMeter({
  className,
  ...props
}: PasswordStrengthMeterProps) {
  const { strength, slots } = usePasswordStrengthContext("PasswordStrengthMeter")
  const { level, tone, score, max, label } = strength

  return (
    <div
      data-slot="password-strength-meter"
      role="meter"
      aria-label="Password strength"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={score}
      aria-valuetext={label || "Empty"}
      className={slots.meter({ className })}
      {...props}
    >
      {Array.from({ length: SEGMENT_COUNT }, (_, i) => (
        <span
          key={i}
          data-slot="password-strength-segment"
          data-filled={i < level || undefined}
          className={slots.segment({
            className: i < level ? TONE_FILL[tone] : "",
          })}
        />
      ))}
    </div>
  )
}

export interface PasswordStrengthLabelProps
  extends React.ComponentPropsWithoutRef<"p"> {
  placeholder?: string
}

function PasswordStrengthLabel({
  className,
  placeholder,
  ...props
}: PasswordStrengthLabelProps) {
  const { strength, slots } = usePasswordStrengthContext("PasswordStrengthLabel")
  const { tone, label } = strength

  return (
    <p
      data-slot="password-strength-label"
      aria-live="polite"
      className={slots.label({ className: [TONE_TEXT[tone], "text-pretty", className] })}
      {...props}
    >
      {label ? (
        <AnimatedLabel swapKey={label} align="start">
          <span className={TONE_TEXT[tone]}>{label}</span>
        </AnimatedLabel>
      ) : (
        placeholder
      )}
    </p>
  )
}

const ICON_ROLL =
  "absolute [transition:opacity_var(--duration-base)_var(--ease-out),translate_var(--duration-base)_var(--ease-drawer),filter_var(--duration-base)_var(--ease-out)]"

export type PasswordStrengthListProps = React.ComponentPropsWithoutRef<"ul">

function PasswordStrengthList({
  className,
  ...props
}: PasswordStrengthListProps) {
  const { strength, slots } = usePasswordStrengthContext("PasswordStrengthList")

  return (
    <ul
      data-slot="password-strength-list"
      className={slots.list({ className })}
      {...props}
    >
      {strength.rules.map((rule) => (
        <li
          key={rule.id}
          data-slot="password-strength-item"
          data-met={rule.met || undefined}
          className={slots.item({
            className: rule.met ? "text-foreground" : "text-muted-foreground",
          })}
        >
          <span className={slots.itemIcon()} aria-hidden="true">
            <Circle
              weight="bold"
              className={`${ICON_ROLL} size-3 text-muted-foreground ${
                rule.met ? "-translate-y-2 opacity-0 blur-[4px]" : "translate-y-0 opacity-100 blur-[0px]"
              }`}
            />
            <Check
              weight="bold"
              className={`${ICON_ROLL} size-4 text-success ${
                rule.met ? "translate-y-0 opacity-100 blur-[0px]" : "translate-y-2 opacity-0 blur-[4px]"
              }`}
            />
          </span>
          {rule.label}
          <span className="sr-only">{rule.met ? " (met)" : " (not met)"}</span>
        </li>
      ))}
    </ul>
  )
}

export {
  PasswordStrength,
  PasswordStrengthMeter,
  PasswordStrengthLabel,
  PasswordStrengthList,
  passwordStrengthVariants,
}
