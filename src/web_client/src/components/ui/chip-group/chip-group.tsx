// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"
import { CheckCircle } from "koala-icons"

import { createContext } from "@/lib/create-context"
import { useControllableState } from "@/lib/controllable"
import { cn } from "@/lib/utils"
import { Chip, ChipIcon, type ChipProps } from "@/components/ui/chip"

interface ChipGroupContextValue {
  selected: (value: string) => boolean
  variant: ChipProps["variant"]
  tone: ChipProps["tone"]
  indicator: ChipGroupIndicator
}

export type ChipGroupIndicator = "none" | "check"

const [ChipGroupProvider, useChipGroup] = createContext<ChipGroupContextValue>("ChipGroup")

interface ChipGroupBaseProps
  extends Omit<React.ComponentProps<"div">, "defaultValue" | "dir">,
    Pick<ChipProps, "variant" | "tone"> {
  disabled?: boolean
  loop?: boolean
  orientation?: "horizontal" | "vertical"
  wrap?: boolean
  indicator?: ChipGroupIndicator
}

export interface ChipGroupSingleProps extends ChipGroupBaseProps {
  type?: "single"
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  allowEmpty?: boolean
}

export interface ChipGroupMultipleProps extends ChipGroupBaseProps {
  type: "multiple"
  value?: string[]
  defaultValue?: string[]
  onValueChange?: (value: string[]) => void
}

export type ChipGroupProps = ChipGroupSingleProps | ChipGroupMultipleProps

export function ChipGroup(props: ChipGroupProps) {
  const { variant, tone, indicator = "none", wrap = true, className, children, ...rest } = props
  if (rest.type === "multiple") {
    const { value, defaultValue, onValueChange, ...root } = rest
    return (
      <ChipGroupMultiple
        root={root}
        value={value}
        defaultValue={defaultValue ?? []}
        onValueChange={onValueChange}
        style={{ variant, tone, indicator }}
        className={cn("flex items-center gap-1.5", wrap ? "flex-wrap" : "flex-nowrap", className)}
      >
        {children}
      </ChipGroupMultiple>
    )
  }
  const { value, defaultValue, onValueChange, allowEmpty = false, ...root } = rest as ChipGroupSingleProps
  return (
    <ChipGroupSingle
      root={root}
      value={value}
      defaultValue={defaultValue ?? ""}
      onValueChange={onValueChange}
      allowEmpty={allowEmpty}
      style={{ variant, tone, indicator }}
      className={cn("flex items-center gap-1.5", wrap ? "flex-wrap" : "flex-nowrap", className)}
    >
      {children}
    </ChipGroupSingle>
  )
}

type RootRest = Omit<ChipGroupBaseProps, "variant" | "tone" | "indicator" | "wrap" | "className" | "children">
type Look = Pick<ChipGroupContextValue, "variant" | "tone" | "indicator">

function ChipGroupSingle({
  root,
  value,
  defaultValue,
  onValueChange,
  allowEmpty,
  style,
  className,
  children,
}: {
  root: RootRest
  value?: string
  defaultValue: string
  onValueChange?: (value: string) => void
  allowEmpty: boolean
  style: Look
  className: string
  children: React.ReactNode
}) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange })
  const selected = React.useCallback((v: string) => v === current, [current])
  return (
    <ChipGroupProvider selected={selected} variant={style.variant} tone={style.tone} indicator={style.indicator}>
      <ToggleGroupPrimitive.Root
        data-slot="chip-group"
        {...root}
        type="single"
        value={current}
        onValueChange={(next) => {
          if (next || allowEmpty) setCurrent(next)
        }}
        className={className}
      >
        {children}
      </ToggleGroupPrimitive.Root>
    </ChipGroupProvider>
  )
}

function ChipGroupMultiple({
  root,
  value,
  defaultValue,
  onValueChange,
  style,
  className,
  children,
}: {
  root: RootRest
  value?: string[]
  defaultValue: string[]
  onValueChange?: (value: string[]) => void
  style: Look
  className: string
  children: React.ReactNode
}) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange })
  const selected = React.useCallback((v: string) => current.includes(v), [current])
  return (
    <ChipGroupProvider selected={selected} variant={style.variant} tone={style.tone} indicator={style.indicator}>
      <ToggleGroupPrimitive.Root
        data-slot="chip-group"
        {...root}
        type="multiple"
        value={current}
        onValueChange={setCurrent}
        className={className}
      >
        {children}
      </ToggleGroupPrimitive.Root>
    </ChipGroupProvider>
  )
}

const check = {
  slot: [
    "last:-me-1 first:ms-0 duration-fast",
    "group-data-selected/chip:last:me-0 group-data-selected/chip:first:-ms-0.5 group-data-selected/chip:duration-base",
  ].join(" "),
  glyph: [
    "flex [transform:scale(0.25)] opacity-0 blur-xs",
    "transition-[opacity,transform,filter] duration-fast ease-out",
    "group-data-selected/chip:[transform:none] group-data-selected/chip:opacity-100 group-data-selected/chip:blur-none group-data-selected/chip:duration-base",
    "motion-reduce:[transform:none] motion-reduce:blur-none motion-reduce:transition-opacity",
  ].join(" "),
}

const swapGlyph =
  "col-start-1 row-start-1 flex transition-[opacity,transform,filter] duration-base ease-out motion-reduce:[transform:none] motion-reduce:blur-none motion-reduce:transition-opacity"

const swap = {
  slot: "inline-grid shrink-0 place-items-center first:-ms-0.5",
  idle: cn(swapGlyph, "text-muted-foreground group-data-selected/chip:text-current"),
  out: "group-data-selected/chip:[transform:scale(0.25)] group-data-selected/chip:opacity-0 group-data-selected/chip:blur-xs",
  active: cn(
    swapGlyph,
    "[transform:scale(0.25)] opacity-0 blur-xs group-data-selected/chip:[transform:none] group-data-selected/chip:opacity-100 group-data-selected/chip:blur-none",
  ),
}

export interface ChipGroupItemProps extends Omit<ChipProps, "selected" | "asChild" | "value" | "size"> {
  value: string
  indicator?: ChipGroupIndicator
  icon?: React.ReactNode
}

export function ChipGroupItem({
  value,
  disabled,
  variant,
  tone,
  indicator,
  icon,
  className,
  children,
  ...props
}: ChipGroupItemProps) {
  const group = useChipGroup("ChipGroupItem")
  const checks = (indicator ?? group.indicator) === "check"
  return (
    <ToggleGroupPrimitive.Item value={value} disabled={disabled} asChild>
      <Chip
        data-slot="chip-group-item"
        selected={group.selected(value)}
        disabled={disabled}
        variant={variant ?? group.variant}
        tone={tone ?? group.tone}
        size="sm"
        className={cn("h-7 px-2.5 text-sm [&_svg:not([class*='size-'])]:size-4", className)}
        {...props}
      >
        {icon != null && (
          <span aria-hidden data-slot="chip-group-icon" className={swap.slot}>
            <span className={cn(swap.idle, checks && swap.out)}>{icon}</span>
            {checks && (
              <span className={swap.active}>
                <CheckCircle />
              </span>
            )}
          </span>
        )}
        {icon == null && checks && (
          <ChipIcon
            reveal="selected"
            data-slot="chip-group-check"
            className={check.slot}
          >
            <span className={check.glyph}>
              <CheckCircle />
            </span>
          </ChipIcon>
        )}
        {children}
      </Chip>
    </ToggleGroupPrimitive.Item>
  )
}
