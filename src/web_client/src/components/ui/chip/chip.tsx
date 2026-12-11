// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
import * as React from "react"
import { Slot } from "radix-ui"
import { X } from "koala-icons"

import { tv, type VariantProps } from "@/lib/tv"
import { hitX, hitY } from "@/lib/hit-area"
import { PressPulse } from "@/lib/pulse"

const wash = [
  "isolate",
  "after:pointer-events-none after:absolute after:inset-0 after:-z-10 after:rounded-[inherit] after:bg-(--chip-tone)",
  "after:opacity-(--chip-wash) after:transition-opacity after:duration-fast after:ease-out",
  "[--chip-wash:0] [--chip-wash-hover:0.06]",
]

const glyph =
  "col-start-1 row-start-1 flex items-center justify-center transition-[opacity,transform,filter] duration-base ease-out motion-reduce:transition-none"

export const chipVariants = tv({
  slots: {
    root: [
      "group/chip relative inline-flex max-w-full shrink-0 items-center justify-center whitespace-nowrap",
      "rounded-[var(--button-radius,var(--chip-corner))] border font-medium leading-none tabular-nums",
      hitX,
      "[--chip-tone:var(--foreground)]",
      ...wash,
      "[&:is(button,a[href],[role=button])]:cursor-pointer",
      "hover:[&:is(button,a[href],[role=button])]:after:opacity-(--chip-wash-hover)",
      "transition-[color,background-color,border-color,box-shadow,transform] duration-fast ease-out motion-reduce:transition-none",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface,var(--background))]",
      "data-selected:border-(--chip-tone) data-selected:shadow-xs",
      "data-selected:[--chip-wash:0.16] data-selected:[--chip-wash-hover:0.22]",
      "data-disabled:pointer-events-none data-disabled:opacity-50",
      "[&_svg]:pointer-events-none [&_svg]:shrink-0",
    ],
    mark: "shrink-0 rounded-full bg-(--chip-color) ring-1 ring-inset ring-border",
    icon: "inline-grid shrink-0 place-items-center first:-ms-0.5 [&:not(:has(~:not([data-pulse])))]:-me-0.5 [&>*]:min-w-0",
    iconIdle: [
      glyph,
      "group-hover/chip:[transform:scale(0.25)] group-hover/chip:opacity-0 group-hover/chip:blur-xs",
      "group-focus-visible/chip:[transform:scale(0.25)] group-focus-visible/chip:opacity-0 group-focus-visible/chip:blur-xs",
    ],
    iconHover: [
      glyph,
      "[transform:scale(0.25)] opacity-0 blur-xs",
      "group-hover/chip:[transform:none] group-hover/chip:opacity-100 group-hover/chip:blur-none",
      "group-focus-visible/chip:[transform:none] group-focus-visible/chip:opacity-100 group-focus-visible/chip:blur-none",
    ],
    remove: [
      "grid shrink-0 cursor-pointer place-items-center rounded-full",
      hitY,
      "isolate after:pointer-events-none after:absolute after:inset-0 after:-z-10 after:rounded-[inherit] after:bg-current",
      "after:opacity-0 after:transition-opacity after:duration-fast after:ease-out hover:after:opacity-15",
      "[&>svg]:opacity-60 [&>svg]:transition-opacity [&>svg]:duration-fast hover:[&>svg]:opacity-100",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:[&>svg]:opacity-100",
      "disabled:pointer-events-none disabled:opacity-50",
    ],
  },
  variants: {
    reveal: {
      selected: {
        icon: [
          "grid-cols-[0fr] overflow-hidden -ms-1 [&:not(:has(~:not([data-pulse])))]:me-0 opacity-0",
          "group-data-selected/chip:grid-cols-[1fr] group-data-selected/chip:ms-0 group-data-selected/chip:[&:not(:has(~:not([data-pulse])))]:-me-0.5 group-data-selected/chip:opacity-100",
          "transition-[grid-template-columns,margin,opacity] duration-base ease-out motion-reduce:transition-opacity",
        ],
      },
    },
    variant: {
      soft: { root: "border-transparent" },
      outline: { root: "border-input bg-transparent" },
    },
    tone: {
      neutral: { root: "text-foreground" },
      brand: { root: "text-brand-strong dark:text-brand [--chip-tone:var(--brand)]" },
      info: { root: "text-info-strong [--chip-tone:var(--info)]" },
      success: { root: "text-success-strong [--chip-tone:var(--success)]" },
      warning: { root: "text-warning-strong [--chip-tone:var(--warning)]" },
      destructive: { root: "text-destructive-strong [--chip-tone:var(--destructive)]" },
    },
    colored: {
      true: { root: "text-foreground [--chip-tone:var(--chip-color)]" },
      false: {},
    },
    size: {
      xs: {
        root: [
          "h-5 [--chip-corner:calc(var(--radius)*0.375)] gap-1 px-1.5 text-xs [&_svg:not([class*='size-'])]:size-3",
          "[&>[data-slot=chip-remove]]:-me-1 [&>[data-slot=chip-remove]]:size-4",
        ],
        mark: "size-1.5",
      },
      sm: {
        root: [
          "h-6 [--chip-corner:var(--radius-sm)] gap-1 px-2 text-xs [&_svg:not([class*='size-'])]:size-3.5",
          "[&>[data-slot=chip-remove]]:-me-1.5 [&>[data-slot=chip-remove]]:size-5 [&>[data-slot=chip-remove]>svg:not([class*='size-'])]:size-3",
        ],
        mark: "size-2",
      },
      md: {
        root: [
          "h-control-sm [--chip-corner:var(--radius-md)] gap-1.5 px-3 text-sm [&_svg:not([class*='size-'])]:size-4",
          "[&>[data-slot=chip-remove]]:-me-2 [&>[data-slot=chip-remove]]:size-6 [&>[data-slot=chip-remove]>svg:not([class*='size-'])]:size-3.5",
        ],
        mark: "size-2",
      },
      lg: {
        root: [
          "h-control-lg [--chip-corner:var(--radius-lg)] gap-2 px-4 text-sm [&_svg:not([class*='size-'])]:size-4",
          "[&>[data-slot=chip-remove]]:-me-2.5 [&>[data-slot=chip-remove]]:size-7 [&>[data-slot=chip-remove]>svg:not([class*='size-'])]:size-4",
        ],
        mark: "size-2.5",
      },
    },
    static: {
      true: { root: "active:[&:is(button,a[href],[role=button])]:[transform:none]" },
      false: {},
    },
  },
  compoundVariants: [
    { variant: "soft", tone: "neutral", colored: false, className: { root: "bg-muted" } },
    {
      tone: "neutral",
      colored: false,
      className: {
        root: "data-selected:border-foreground data-selected:bg-foreground data-selected:text-background data-selected:[--chip-tone:var(--background)] data-selected:[--chip-wash:0] data-selected:[--chip-wash-hover:0.14]",
      },
    },
    {
      variant: "soft",
      tone: ["brand", "info", "success", "warning", "destructive"],
      className: { root: "[--chip-wash:0.1] [--chip-wash-hover:0.16]" },
    },
    { variant: "soft", colored: true, className: { root: "[--chip-wash:0.1] [--chip-wash-hover:0.16]" } },
    {
      variant: "outline",
      tone: ["brand", "info", "success", "warning", "destructive"],
      className: { root: "border-(--chip-tone)/40 [--chip-wash-hover:0.08]" },
    },
    { variant: "outline", colored: true, className: { root: "border-(--chip-color)/35 [--chip-wash-hover:0.08]" } },
  ],
  defaultVariants: { variant: "soft", tone: "neutral", colored: false, size: "sm", static: false },
})

type ChipVariantProps = VariantProps<typeof chipVariants>

export interface ChipProps
  extends Omit<React.ComponentProps<"button">, "color">,
    Omit<ChipVariantProps, "colored" | "static"> {
  asChild?: boolean
  selected?: boolean
  color?: string
  disabled?: boolean
  static?: boolean
}

export function Chip({
  className,
  variant,
  tone,
  size,
  color,
  selected,
  disabled,
  static: isStatic = false,
  asChild = false,
  style,
  children,
  ...props
}: ChipProps) {
  const slots = chipVariants({ variant, tone, size, colored: color !== undefined, static: isStatic })
  const Comp = asChild ? Slot.Root : "button"
  const mark = color !== undefined && <span aria-hidden data-slot="chip-mark" className={slots.mark()} />

  return (
    <Comp
      data-slot="chip"
      data-size={size ?? "sm"}
      data-selected={selected ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      {...(asChild
        ? { "aria-disabled": disabled || undefined }
        : { type: "button" as const, disabled, "aria-pressed": selected })}
      className={slots.root({ className })}
      style={color !== undefined ? ({ "--chip-color": color, ...style } as React.CSSProperties) : style}
      {...props}
    >
      {mark}
      {asChild ? <Slot.Slottable>{children}</Slot.Slottable> : children}
      {!asChild && selected !== undefined ? <PressPulse slot="chip-pulse" edge={variant === "outline" ? "border" : "flush"} /> : null}
    </Comp>
  )
}

export interface ChipIconProps extends React.ComponentProps<"span"> {
  idle?: React.ReactNode
  hover?: React.ReactNode
  reveal?: "selected"
}

export function ChipIcon({ idle, hover, reveal, className, children, ...props }: ChipIconProps) {
  const slots = chipVariants({ reveal })
  const swaps = idle !== undefined || hover !== undefined
  return (
    <span data-slot="chip-icon" aria-hidden className={slots.icon({ className })} {...props}>
      {swaps ? (
        <>
          <span data-slot="chip-icon-idle" className={slots.iconIdle()}>
            {idle}
          </span>
          <span data-slot="chip-icon-hover" className={slots.iconHover()}>
            {hover}
          </span>
        </>
      ) : (
        children
      )}
    </span>
  )
}

export interface ChipRemoveProps extends Omit<React.ComponentProps<"button">, "aria-label"> {
  label?: string
}

export function ChipRemove({ label = "Remove", className, children, ...props }: ChipRemoveProps) {
  const slots = chipVariants()
  return (
    <button type="button" data-slot="chip-remove" aria-label={label} className={slots.remove({ className })} {...props}>
      {children ?? <X weight="bold" />}
    </button>
  )
}
