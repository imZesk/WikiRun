// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"
import { createContext } from "@/lib/create-context"
import { inFlowFill, tv, type VariantProps } from "@/lib/tv"

export const rankingVariants = tv({
  slots: {
    root: "flex flex-col gap-4 rounded-xl p-5 text-card-foreground",
    header: "flex items-center justify-between gap-3",
    title: "text-base font-semibold leading-none",
    description: "text-sm text-pretty text-muted-foreground",
    action: "shrink-0",
    list: "",
    item: "group/item",
    rank: "grid size-6 shrink-0 place-items-center rounded-md bg-muted text-xs font-medium tabular-nums text-muted-foreground transition-colors duration-fast ease-out group-hover/item:bg-card",
    media: "grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground transition-colors duration-fast ease-out group-hover/item:bg-card [&>svg]:size-4",
    content: "min-w-0 flex-1",
    label: "truncate text-sm font-medium text-foreground",
    meta: "truncate text-xs text-muted-foreground",
    value: "shrink-0 text-sm font-semibold tabular-nums text-foreground",
    barTrack: "",
    barFill: "",
  },
  variants: {
    variant: {
      default: { root: ["shadow-xs ring-1 ring-edge", inFlowFill] },
      outline: { root: ["shadow-none ring-1 ring-border", inFlowFill] },
      elevated: { root: "bg-card shadow-lg ring-1 ring-edge [--surface:var(--card)]" },
    },
    layout: {
      list: {
        list: "flex flex-col gap-3",
        item: "flex items-center gap-3",
        value: "group-has-[[data-slot=ranking-bar]]/item:self-start",
        barTrack:
          "mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted transition-colors duration-fast ease-out group-hover/item:bg-card",
        barFill: "h-full w-(--ranking-bar) rounded-full bg-blue-500 transition-[width] duration-slow ease-out",
      },
      bars: {
        list: "flex h-44 flex-row items-end justify-between gap-2 sm:gap-3",
        item: "flex h-full flex-1 flex-col items-center justify-end gap-2 text-center",
        barTrack: "flex w-8 flex-1 flex-col justify-end overflow-hidden rounded-t-sm bg-muted/60 sm:w-10",
        barFill: "w-full rounded-t-sm bg-blue-500 h-(--ranking-bar) transition-[height] duration-slow ease-out",
      },
      inline: {
        list: "flex flex-col gap-4",
        item: "flex items-center gap-3",
        content: "w-16 flex-none",
        barTrack: "group/bar h-8 min-w-0 flex-1 outline-none",
        barFill:
          "h-full w-(--ranking-bar) rounded-sm bg-foreground/10 [transition:width_var(--duration-slow)_var(--ease-out),background-color_var(--duration-fast)_var(--ease-out)] group-hover/bar:bg-primary group-focus-visible/bar:bg-primary group-focus-visible/bar:ring-2 group-focus-visible/bar:ring-focus group-focus-visible/bar:ring-offset-2 group-focus-visible/bar:ring-offset-background motion-reduce:transition-none",
      },
    },
    tone: {
      blue: { barFill: "bg-blue-500" },
      brand: { barFill: "bg-brand" },
      neutral: { barFill: "bg-foreground/10" },
      success: { barFill: "bg-success" },
      warning: { barFill: "bg-warning" },
      destructive: { barFill: "bg-destructive" },
      info: { barFill: "bg-info" },
    },
  },
  defaultVariants: {
    variant: "default",
    layout: "list",
  },
})

type RankingSlots = ReturnType<typeof rankingVariants>
const [RankingProvider, useRankingContext] = createContext<{ slots: RankingSlots }>("Ranking")

export type RankingTone = NonNullable<VariantProps<typeof rankingVariants>["tone"]>

export interface RankingProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof rankingVariants> {
  asChild?: boolean
  tone?: RankingTone
}

export function Ranking({
  className,
  variant,
  layout,
  tone,
  asChild = false,
  ...props
}: RankingProps) {
  const slots = rankingVariants({ variant, layout, tone })
  const Comp = asChild ? Slot.Root : "div"
  return (
    <RankingProvider slots={slots}>
      <Comp data-slot="ranking" className={slots.root({ className })} {...props} />
    </RankingProvider>
  )
}

export function RankingHeader({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingHeader")
  return <div data-slot="ranking-header" className={slots.header({ className })} {...props} />
}

export function RankingTitle({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingTitle")
  return <div data-slot="ranking-title" className={slots.title({ className })} {...props} />
}

export function RankingDescription({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingDescription")
  return (
    <div data-slot="ranking-description" className={slots.description({ className })} {...props} />
  )
}

export function RankingAction({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingAction")
  return <div data-slot="ranking-action" className={slots.action({ className })} {...props} />
}

export function RankingList({ className, ...props }: React.ComponentProps<"ol">) {
  const { slots } = useRankingContext("RankingList")
  return <ol data-slot="ranking-list" className={slots.list({ className })} {...props} />
}

export interface RankingItemProps extends React.ComponentProps<"li"> {
  interactive?: boolean
}

export function RankingItem({ className, interactive = false, ...props }: RankingItemProps) {
  const { slots } = useRankingContext("RankingItem")
  return (
    <li
      data-slot="ranking-item"
      className={slots.item({
        className: cn(
          interactive &&
            "-mx-2 cursor-pointer rounded-sm px-2 py-1.5 transition-colors duration-fast ease-out hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          className,
        ),
      })}
      {...props}
    />
  )
}

export interface RankingRankProps extends React.ComponentProps<"span"> {
  highlight?: boolean
}

export function RankingRank({ className, highlight = false, ...props }: RankingRankProps) {
  const { slots } = useRankingContext("RankingRank")
  return (
    <span
      data-slot="ranking-rank"
      className={slots.rank({
        className: cn(
          highlight && "bg-primary text-primary-foreground group-hover/item:bg-primary",
          className,
        ),
      })}
      {...props}
    />
  )
}

export function RankingMedia({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingMedia")
  return <div data-slot="ranking-media" aria-hidden className={slots.media({ className })} {...props} />
}

export function RankingContent({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingContent")
  return <div data-slot="ranking-content" className={slots.content({ className })} {...props} />
}

export function RankingLabel({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingLabel")
  return <div data-slot="ranking-label" className={slots.label({ className })} {...props} />
}

export function RankingMeta({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingMeta")
  return <div data-slot="ranking-meta" className={slots.meta({ className })} {...props} />
}

export function RankingValue({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useRankingContext("RankingValue")
  return <div data-slot="ranking-value" className={slots.value({ className })} {...props} />
}

export interface RankingBarProps extends Omit<React.ComponentProps<"div">, "children"> {
  value: number
  highlight?: boolean
  tone?: RankingTone
}

export function RankingBar({ className, value, highlight = false, tone, ...props }: RankingBarProps) {
  const { slots } = useRankingContext("RankingBar")
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div
      data-slot="ranking-bar"
      role={props["aria-label"] ? "img" : undefined}
      aria-hidden={props["aria-label"] ? undefined : true}
      className={slots.barTrack({ className })}
      {...props}
    >
      <div
        data-slot="ranking-bar-fill"
        className={slots.barFill({ ...(tone ? { tone } : null), className: highlight && "bg-primary" })}
        style={{ "--ranking-bar": `${pct}%` } as React.CSSProperties}
      />
    </div>
  )
}
