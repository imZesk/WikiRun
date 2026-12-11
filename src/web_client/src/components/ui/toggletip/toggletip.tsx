"use client"

import * as React from "react"
import { Info } from "koala-icons"

import { tv, type VariantProps } from "@/lib/tv"
import { hitBox } from "@/lib/hit-area"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export const toggletipVariants = tv({
  slots: {
    trigger: [
      "relative inline-flex shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground/70 outline-none",
      "transition-colors duration-fast ease-out hover:text-foreground focus-visible:text-foreground data-[state=open]:text-foreground",
      "focus-visible:ring-2 focus-visible:ring-focus",
      hitBox,
    ],
    content: [
      "w-auto max-w-[min(--spacing(80),var(--radix-popover-content-available-width))] text-xs text-pretty",
      "shadow-md ring-0",
    ],
  },
  variants: {
    size: {
      // Inline with a label: the target grows sideways, not down into the control under it.
      sm: { trigger: "[&_svg]:size-3.5 before:h-6 before:w-10 pointer-coarse:before:h-7 pointer-coarse:before:w-11" },
      md: { trigger: "[&_svg]:size-4" },
    },
    variant: {
      text: {
        content: "rounded-md bg-foreground px-2 py-1 font-medium text-background [--surface:var(--foreground)]",
      },
      graph: {
        content:
          "flex flex-col items-start gap-2 rounded-lg bg-popover px-3 py-2 text-left text-popover-foreground shadow-lg ring-1 ring-border-soft [--surface:var(--popover)]",
      },
    },
  },
  defaultVariants: { size: "md", variant: "text" },
})

export interface ToggletipProps extends VariantProps<typeof toggletipVariants> {
  /** What the bubble says. One or two sentences, at most one link: anything more is a Popover. */
  content: React.ReactNode
  /** A custom trigger. Defaults to an info button. */
  children?: React.ReactElement
  /** Accessible name of the default info button. */
  label?: string
  side?: "top" | "right" | "bottom" | "left"
  align?: "start" | "center" | "end"
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /** Classes for the bubble, merged last. */
  className?: string
  triggerClassName?: string
}

/**
 * Extra information behind a trigger that works on every input. A pointer that can hover gets a
 * tooltip; a click or a tap pins it open; Escape or a tap outside closes it. Use it where a tooltip
 * would hide something a touch user also needs, like the info icon beside a title or a label.
 */
export function Toggletip({
  content,
  children,
  label = "More information",
  side = "top",
  align = "center",
  size,
  variant,
  open,
  defaultOpen,
  onOpenChange,
  className,
  triggerClassName,
}: ToggletipProps) {
  const slots = toggletipVariants({ size, variant })
  return (
    <Popover
      openOnHover
      delay={150}
      closeDelay={100}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}
    >
      {children ? (
        <PopoverTrigger asChild data-slot="toggletip-trigger">
          {children}
        </PopoverTrigger>
      ) : (
        <PopoverTrigger data-slot="toggletip-trigger" aria-label={label} className={slots.trigger({ className: triggerClassName })}>
          <Info weight="bold" aria-hidden />
        </PopoverTrigger>
      )}
      <PopoverContent
        data-slot="toggletip"
        data-variant={variant ?? "text"}
        side={side}
        align={align}
        sideOffset={6}
        className={slots.content({ className })}
      >
        {content}
      </PopoverContent>
    </Popover>
  )
}
