// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"
import { createContext } from "@/lib/create-context"
import { useDensity } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"

export const activityFeedVariants = tv({
  slots: {
    root: [
      "flex flex-col gap-1",
      "transition-[row-gap] duration-base ease-out motion-reduce:transition-none",
    ],
    group: "",
    groupList:
      "flex flex-col gap-1 transition-[row-gap] duration-base ease-out motion-reduce:transition-none",
    groupLabel:
      "flex text-xs font-medium text-muted-foreground transition-[padding,column-gap] duration-base ease-out motion-reduce:transition-none",
    groupMarker:
      "flex w-8 shrink-0 flex-col items-center self-stretch [[data-slot=activity-group]:not(:has([data-slot=activity-marker]))_&]:hidden",
    groupRail: [
      "w-px flex-1 bg-border transition-[margin] duration-base ease-out motion-reduce:transition-none",
      "[[data-slot=activity-group]:first-child>ol>[data-slot=activity-group-label]_&]:hidden",
    ],
    groupLabelText: "min-w-0 flex-1",
    row: "relative",
    item: "flex transition-[padding,column-gap] duration-base ease-out motion-reduce:transition-none",
    marker: "relative flex w-8 shrink-0 flex-col items-center self-stretch",
    markerHead: "flex h-8 items-center justify-center",
    icon: "grid shrink-0 place-items-center rounded-full border [&>svg]:size-3.5",
    dot: "grid shrink-0 place-items-center",
    dotInner: "size-2 rounded-full ring-4 ring-background",
    connector: [
      "mt-1 w-px flex-1 bg-border transition-[margin] duration-base ease-out motion-reduce:transition-none",
      "[[data-slot=activity-feed]>[data-slot=activity-item]:last-child_&]:hidden",
      "[[data-slot=activity-group]:last-child>ol>[data-slot=activity-item]:last-child_&]:hidden",
    ],
    content: "flex min-w-0 flex-1 flex-col",
    header: "flex min-h-8 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm leading-snug text-muted-foreground",
    actor: "font-medium text-foreground",
    time: "text-xs tabular-nums text-muted-foreground",
    body: "mt-1 text-pretty text-sm text-muted-foreground first:mt-0 first:pt-1.5",
    card: "mt-2 rounded-lg bg-muted/40 px-3 py-2.5 text-sm text-foreground ring-1 ring-border first:mt-0",
    attachments: "mt-1.5 flex flex-col gap-2 first:mt-0 first:pt-1.5",
    image:
      "relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted [&>img]:size-full [&>img]:object-cover after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge",
    actions: "flex min-h-8 shrink-0 items-center gap-1 self-start",
    indicator: "flex min-h-8 shrink-0 items-center self-start",
    indicatorDot: "size-2 rounded-full bg-primary",
  },
  variants: {
    density: {
      comfortable: {
        item: "gap-3 py-2",
        connector: "-mb-5",
        icon: "size-7",
        dot: "size-7",
        groupLabel: "gap-3 pt-3",
        groupRail: "-mt-1 -mb-3",
      },
      compact: {
        item: "gap-2.5 py-1.5",
        connector: "-mb-4",
        icon: "size-7",
        dot: "size-7",
        groupLabel: "gap-2.5 pt-2.5",
        groupRail: "-mt-1 -mb-2.5",
      },
    },
    divided: {
      true: {
        root: "gap-0",
        groupList: "gap-0",
        row: "after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border after:content-[''] last:after:hidden",
        groupLabel: "pt-2",
      },
    },
    unread: {
      true: {
        item: "[&_[data-slot=activity-header]]:font-medium [&_[data-slot=activity-header]]:text-foreground",
      },
    },
    interactive: {
      true: {
        item: "-mx-2 w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 text-left transition-colors duration-fast ease-out hover:bg-muted/60 active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      },
    },
  },
  compoundVariants: [
    { divided: true, density: "comfortable", class: { item: "py-4" } },
    { divided: true, density: "compact", class: { item: "py-3.5" } },
  ],
  defaultVariants: {
    density: "comfortable",
  },
})

type ActivityFeedSlots = ReturnType<typeof activityFeedVariants>
type ActivityFeedConfig = {
  density: NonNullable<VariantProps<typeof activityFeedVariants>["density"]>
  divided: boolean
}

const [ActivityFeedProvider, useActivityFeedContext] = createContext<{
  slots: ActivityFeedSlots
  config: ActivityFeedConfig
  connector: boolean
}>("ActivityFeed")

const [ActivityGroupProvider, useActivityGroupContext] = createContext<{
  labelId: string
}>("ActivityGroup")

export type ActivityTone =
  | "default"
  | "brand"
  | "success"
  | "warning"
  | "info"
  | "destructive"
  | "purple"
  | "pink"
  | "teal"
  | "orange"

const ICON_TONES: Record<ActivityTone, string> = {
  default: "border-border bg-transparent text-muted-foreground",
  brand: "border-brand/20 bg-brand/10 text-brand",
  success: "border-success/20 bg-success/10 text-success",
  warning: "border-warning/20 bg-warning/10 text-warning",
  info: "border-info/20 bg-info/10 text-info",
  destructive: "border-destructive/20 bg-destructive/10 text-destructive",
  purple: "border-purple/20 bg-purple/10 text-purple",
  pink: "border-pink/20 bg-pink/10 text-pink",
  teal: "border-teal/20 bg-teal/10 text-teal",
  orange: "border-orange/20 bg-orange/10 text-orange",
}

const DOT_TONES: Record<ActivityTone, string> = {
  default: "bg-border",
  brand: "bg-brand",
  success: "bg-success",
  warning: "bg-warning",
  info: "bg-info",
  destructive: "bg-destructive",
  purple: "bg-purple",
  pink: "bg-pink",
  teal: "bg-teal",
  orange: "bg-orange",
}

export interface ActivityFeedProps
  extends React.ComponentProps<"ol">,
    Omit<VariantProps<typeof activityFeedVariants>, "interactive" | "unread"> {
  connector?: boolean
}

export function ActivityFeed({
  className,
  density,
  divided = false,
  connector,
  ...props
}: ActivityFeedProps) {
  const config: ActivityFeedConfig = { density: useDensity(density), divided }
  const slots = activityFeedVariants(config)
  const showConnector = divided ? false : (connector ?? true)
  return (
    <ActivityFeedProvider slots={slots} config={config} connector={showConnector}>
      <ol data-slot="activity-feed" className={slots.root({ className })} {...props} />
    </ActivityFeedProvider>
  )
}

export type ActivityGroupProps = React.ComponentProps<"li">

export function ActivityGroup({ className, children, ...props }: ActivityGroupProps) {
  const { slots } = useActivityFeedContext("ActivityGroup")
  const labelId = React.useId()
  return (
    <ActivityGroupProvider labelId={labelId}>
      <li data-slot="activity-group" className={slots.group({ className })} {...props}>
        <ol data-slot="activity-group-list" aria-labelledby={labelId} className={slots.groupList()}>
          {children}
        </ol>
      </li>
    </ActivityGroupProvider>
  )
}

export type ActivityGroupLabelProps = React.ComponentProps<"li">

export function ActivityGroupLabel({ className, children, ...props }: ActivityGroupLabelProps) {
  const { slots, connector } = useActivityFeedContext("ActivityGroupLabel")
  const { labelId } = useActivityGroupContext("ActivityGroupLabel")
  return (
    <li
      data-slot="activity-group-label"
      id={labelId}
      aria-hidden
      className={slots.groupLabel({ className })}
      {...props}
    >
      <span data-slot="activity-group-marker" className={slots.groupMarker()}>
        {connector && <span data-slot="activity-group-rail" className={slots.groupRail()} />}
      </span>
      <span className={slots.groupLabelText()}>{children}</span>
    </li>
  )
}

export interface ActivityItemProps extends React.ComponentProps<"li"> {
  asChild?: boolean
  interactive?: boolean
  unread?: boolean
}

export function ActivityItem({
  className,
  asChild = false,
  interactive,
  unread = false,
  children,
  ...props
}: ActivityItemProps) {
  const { config } = useActivityFeedContext("ActivityItem")
  const isInteractive = interactive ?? asChild
  const slots = activityFeedVariants({ ...config, interactive: isInteractive, unread })

  const indicator = unread ? (
    <span data-slot="activity-unread" className={slots.indicator()}>
      <span aria-hidden className={slots.indicatorDot()} />
      <span className="sr-only">Unread</span>
    </span>
  ) : null

  if (asChild) {
    return (
      <li data-slot="activity-item" className={slots.row()}>
        <Slot.Root className={slots.item({ className })} {...props}>
          <Slot.Slottable>{children}</Slot.Slottable>
          {indicator}
        </Slot.Root>
      </li>
    )
  }

  return (
    <li
      data-slot="activity-item"
      className={cn(slots.row(), slots.item({ className }))}
      {...props}
    >
      {children}
      {indicator}
    </li>
  )
}

export function ActivityMarker({ className, children, ...props }: React.ComponentProps<"div">) {
  const { slots, connector } = useActivityFeedContext("ActivityMarker")
  return (
    <div data-slot="activity-marker" className={slots.marker({ className })} {...props}>
      <div data-slot="activity-marker-head" className={slots.markerHead()}>
        {children}
      </div>
      {connector && (
        <span data-slot="activity-connector" aria-hidden className={slots.connector()} />
      )}
    </div>
  )
}

export interface ActivityIconProps extends React.ComponentProps<"div"> {
  tone?: ActivityTone
}

export function ActivityIcon({ tone = "default", className, ...props }: ActivityIconProps) {
  const { slots } = useActivityFeedContext("ActivityIcon")
  return (
    <div
      data-slot="activity-icon"
      aria-hidden
      className={slots.icon({ className: cn(ICON_TONES[tone], className) })}
      {...props}
    />
  )
}

export interface ActivityDotProps extends React.ComponentProps<"div"> {
  tone?: ActivityTone
}

export function ActivityDot({ tone = "default", className, ...props }: ActivityDotProps) {
  const { slots } = useActivityFeedContext("ActivityDot")
  return (
    <div data-slot="activity-dot" aria-hidden className={slots.dot({ className })} {...props}>
      <span className={cn(slots.dotInner(), DOT_TONES[tone])} />
    </div>
  )
}

export function ActivityContent({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useActivityFeedContext("ActivityContent")
  return <div data-slot="activity-content" className={slots.content({ className })} {...props} />
}

export function ActivityHeader({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useActivityFeedContext("ActivityHeader")
  return <div data-slot="activity-header" className={slots.header({ className })} {...props} />
}

export interface ActivityActorProps extends React.ComponentProps<"span"> {
  asChild?: boolean
}

export function ActivityActor({ className, asChild = false, ...props }: ActivityActorProps) {
  const { slots } = useActivityFeedContext("ActivityActor")
  const Comp = asChild ? Slot.Root : "span"
  return <Comp data-slot="activity-actor" className={slots.actor({ className })} {...props} />
}

export type ActivityTimeProps = React.ComponentProps<"time">

export function ActivityTime({ className, ...props }: ActivityTimeProps) {
  const { slots } = useActivityFeedContext("ActivityTime")
  return <time data-slot="activity-time" className={slots.time({ className })} {...props} />
}

export function ActivityBody({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useActivityFeedContext("ActivityBody")
  return <div data-slot="activity-body" className={slots.body({ className })} {...props} />
}

export function ActivityCard({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useActivityFeedContext("ActivityCard")
  return <div data-slot="activity-card" className={slots.card({ className })} {...props} />
}

export function ActivityAttachments({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useActivityFeedContext("ActivityAttachments")
  return (
    <div data-slot="activity-attachments" className={slots.attachments({ className })} {...props} />
  )
}

export interface ActivityImageProps extends React.ComponentProps<"img"> {
  alt: string
}

export function ActivityImage({ className, alt, ...props }: ActivityImageProps) {
  const { slots } = useActivityFeedContext("ActivityImage")
  return (
    <div data-slot="activity-image" className={slots.image({ className })}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt={alt} {...props} />
    </div>
  )
}

export function ActivityActions({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useActivityFeedContext("ActivityActions")
  return <div data-slot="activity-actions" className={slots.actions({ className })} {...props} />
}
