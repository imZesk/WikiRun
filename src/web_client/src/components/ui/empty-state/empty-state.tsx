// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"

import { createContext } from "@/lib/create-context"
import { ControlSizeProvider, type ControlSize } from "@/lib/density"
import { useDensity } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"

export const emptyStateVariants = tv({
  slots: {
    root: "flex flex-col items-center justify-center text-center",
    media:
      "flex shrink-0 items-center justify-center bg-transparent shadow-xs ring-1 ring-edge [&_svg]:shrink-0",
    title: "text-balance font-semibold text-foreground",
    description: "text-sm text-pretty text-muted-foreground",
    actions: "flex flex-wrap items-center justify-center",
  },
  variants: {
    variant: {
      default: { media: "text-muted-foreground" },
      primary: { media: "text-primary" },
      success: { media: "text-success" },
      warning: { media: "text-warning" },
      info: { media: "text-info" },
      destructive: { media: "text-destructive" },
    },
    density: {
      comfortable: {
        root: "gap-2 px-6 py-12",
        media: "mb-5 size-14 rounded-md [&_svg]:size-7",
        title: "text-lg",
        description: "max-w-sm",
        actions: "mt-6 gap-3",
      },
      compact: {
        root: "gap-1.5 px-4 py-8",
        media: "mb-4 size-12 rounded-md [&_svg]:size-6",
        title: "text-base",
        description: "max-w-xs",
        actions: "mt-5 gap-2",
      },
    },
    // `inline` is the one-line empty for a list inside a sheet or a panel ("No evidence yet"), where
    // the stacked block would outweigh the sections around it. Same parts: a small tile, the title
    // as the message, and actions pushed to the end.
    layout: {
      stacked: {},
      inline: {},
    },
  },
  compoundVariants: [
    {
      layout: "inline",
      density: ["comfortable", "compact"],
      class: {
        root: "flex-row items-center justify-start gap-2.5 px-0 py-1 text-left",
        media: "mb-0 size-8 rounded-md [&_svg]:size-4",
        title: "text-sm font-normal text-muted-foreground",
        description: "max-w-none",
        actions: "mt-0 ml-auto justify-end gap-2",
      },
    },
  ],
  defaultVariants: {
    variant: "default",
    density: "comfortable",
    layout: "stacked",
  },
})

type EmptyStateSlots = ReturnType<typeof emptyStateVariants>
const [EmptyStateProvider, useEmptyStateContext] =
  createContext<{ slots: EmptyStateSlots }>("EmptyState")

export interface EmptyStateProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof emptyStateVariants> {
  asChild?: boolean
}

export function EmptyState({
  className,
  variant,
  density,
  layout,
  asChild = false,
  ...props
}: EmptyStateProps) {
  const slots = emptyStateVariants({ variant, density: useDensity(density), layout })
  const Comp = asChild ? Slot.Root : "div"
  return (
    <EmptyStateProvider slots={slots}>
      <Comp data-slot="empty-state" data-layout={layout ?? "stacked"} className={slots.root({ className })} {...props} />
    </EmptyStateProvider>
  )
}

export function EmptyStateMedia({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<"div"> & { asChild?: boolean }) {
  const { slots } = useEmptyStateContext("EmptyStateMedia")
  const Comp = asChild ? Slot.Root : "div"
  return (
    <Comp aria-hidden data-slot="empty-state-media" className={slots.media({ className })} {...props} />
  )
}

export function EmptyStateTitle({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useEmptyStateContext("EmptyStateTitle")
  return <div data-slot="empty-state-title" className={slots.title({ className })} {...props} />
}

export function EmptyStateDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { slots } = useEmptyStateContext("EmptyStateDescription")
  return (
    <p data-slot="empty-state-description" className={slots.description({ className })} {...props} />
  )
}

export interface EmptyStateActionsProps extends React.ComponentProps<"div"> {
  size?: ControlSize
}

export function EmptyStateActions({ className, size = "sm", children, ...props }: EmptyStateActionsProps) {
  const { slots } = useEmptyStateContext("EmptyStateActions")
  return (
    <div
      data-slot="empty-state-actions"
      data-control-size={size}
      className={slots.actions({ className })}
      {...props}
    >
      <ControlSizeProvider size={size}>{children}</ControlSizeProvider>
    </div>
  )
}
