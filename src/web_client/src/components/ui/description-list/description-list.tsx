// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"

import { createContext } from "@/lib/create-context"
import { useDensity } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"

export const descriptionListVariants = tv({
  slots: {
    root: "text-sm",
    // The density padding sits between rows, not outside them: the first row drops its top and
    // the last its bottom, so a list inside a Card or a panel starts on the container's own
    // padding instead of adding a row's worth on top (16px card + 8px row read as a deeper inset
    // above and below than at the sides).
    item: "grid gap-1 first:pt-0 last:pb-0",
    term: "flex items-baseline gap-1.5 font-medium text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:self-center [&>svg]:text-muted-foreground/70",
    details: [
      "min-w-0 text-pretty tabular-nums text-foreground",
      "[&:not(.flex,.inline-flex,.grid)>:is([data-slot=avatar],[data-slot=flag],[data-slot=badge],[data-slot=select-trigger],img,svg)]:align-middle",
      "[&:not(.flex,.inline-flex,.grid)>:is([data-slot=avatar],[data-slot=flag],[data-slot=select-trigger],img,svg)]:relative [&:not(.flex,.inline-flex,.grid)>:is([data-slot=avatar],[data-slot=flag],[data-slot=select-trigger],img,svg)]:-top-[0.125em]",
      "[&:not(.flex,.inline-flex,.grid)>:is(img,svg)]:inline-block [&:not(.flex,.inline-flex,.grid)>[data-slot=select-trigger]]:inline-flex",
      "[&:not(.flex,.inline-flex,.grid)>:is([data-slot=avatar],[data-slot=flag],img,svg):first-child]:mr-2",
    ],
  },
  variants: {
    layout: {
      row: {
        item: "sm:grid-cols-[min(var(--dl-term,12rem),50%)_minmax(0,1fr)] sm:items-baseline sm:gap-4",
      },
      stack: {},
      split: {
        item: "grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4",
        details: "text-right",
      },
      auto: {
        item: "flex flex-wrap items-baseline gap-x-4 gap-y-1",
        term: "grow basis-[var(--dl-term,12rem)]",
        details: "grow-[999] basis-[var(--dl-value,10rem)]",
      },
      inline: {
        root: "flex flex-wrap items-baseline gap-x-5 gap-y-2",
        item: "flex items-baseline gap-1.5",
      },
    },
    divided: {
      true: { item: "border-b border-border last:border-b-0" },
      // Rules on the outer edges too, for a list that stands on the page under a label: the
      // first and last rows keep their padding so no row sits tight against a rule.
      edges: { root: "border-t border-border", item: "border-b border-border" },
    },
    density: {
      compact: { item: "py-2" },
      comfortable: { item: "py-3" },
    },
  },
  compoundVariants: [
    { divided: "edges", density: "compact", class: { item: "first:pt-2 last:pb-2" } },
    { divided: "edges", density: "comfortable", class: { item: "first:pt-3 last:pb-3" } },
    { layout: "inline", class: { item: "border-b-0 py-0" } },
  ],
  defaultVariants: {
    layout: "row",
    divided: false,
    density: "compact",
  },
})

type DescriptionListSlots = ReturnType<typeof descriptionListVariants>
const [DescriptionListProvider, useDescriptionListContext] = createContext<{
  slots: DescriptionListSlots
}>("DescriptionList")

export interface DescriptionListProps
  extends React.ComponentProps<"dl">,
    VariantProps<typeof descriptionListVariants> {
  asChild?: boolean
}

export function DescriptionList({
  className,
  layout,
  divided,
  density,
  asChild = false,
  ...props
}: DescriptionListProps) {
  const slots = descriptionListVariants({
    layout,
    divided,
    density: useDensity(density),
  })
  const Comp = asChild ? Slot.Root : "dl"
  return (
    <DescriptionListProvider slots={slots}>
      <Comp data-slot="description-list" className={slots.root({ className })} {...props} />
    </DescriptionListProvider>
  )
}

export interface DescriptionListItemProps extends React.ComponentProps<"div"> {
  asChild?: boolean
}

export function DescriptionListItem({
  className,
  asChild = false,
  ...props
}: DescriptionListItemProps) {
  const { slots } = useDescriptionListContext("DescriptionListItem")
  const Comp = asChild ? Slot.Root : "div"
  return (
    <Comp data-slot="description-list-item" className={slots.item({ className })} {...props} />
  )
}

export function DescriptionTerm({ className, ...props }: React.ComponentProps<"dt">) {
  const { slots } = useDescriptionListContext("DescriptionTerm")
  return <dt data-slot="description-term" className={slots.term({ className })} {...props} />
}

export function DescriptionDetails({ className, ...props }: React.ComponentProps<"dd">) {
  const { slots } = useDescriptionListContext("DescriptionDetails")
  return (
    <dd data-slot="description-details" className={slots.details({ className })} {...props} />
  )
}
