// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { createContext } from "@/lib/create-context"
import { tv, type VariantProps } from "@/lib/tv"
import { SidebarItem, useSidebarContext, type SidebarItemProps } from "./sidebar"

export const sidebarRichVariants = tv({
  slots: {
    item: "text-start",
    media: [
      "relative isolate grid shrink-0 place-items-center",
      "[&>[data-slot=avatar]]:size-full [&>[data-slot=avatar]]:rounded-[inherit]",
      "[&>img]:size-full [&>img]:rounded-[inherit] [&>img]:object-cover",
      "has-[>img]:after:pointer-events-none has-[>img]:after:absolute has-[>img]:after:inset-0",
      "has-[>img]:after:rounded-[inherit] has-[>img]:after:border has-[>img]:after:border-foreground/10 has-[>img]:after:content-['']",
      "has-[>svg]:bg-muted has-[>svg]:text-foreground [&>svg]:size-5",
      "[&_[data-slot=avatar-status]]:ring-[var(--surface,var(--background))]",
      "[&_[data-slot=avatar-status]]:transition-shadow [&_[data-slot=avatar-status]]:duration-fast [&_[data-slot=avatar-status]]:ease-out",
      "group-hover/item:[&_[data-slot=avatar-status]]:ring-accent group-data-[active=true]/item:[&_[data-slot=avatar-status]]:ring-accent",
    ],
    mediaDot: [
      "absolute -right-0.5 -top-0.5 z-10 size-2.5 rounded-full bg-foreground",
      "ring-2 ring-[var(--surface,var(--background))] transition-shadow duration-fast ease-out",
      "group-hover/item:ring-accent group-data-[active=true]/item:ring-accent",
    ],
    text: [
      "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5",
      "[&>[data-slot=sidebar-item-count]]:col-start-2 [&>[data-slot=sidebar-item-count]]:row-start-2",
      "[&>[data-slot=sidebar-item-count]]:self-center [&>[data-slot=sidebar-item-count]]:justify-self-end",
    ],
    title: [
      "col-start-1 row-start-1 flex min-w-0 items-center gap-1 text-sm font-medium text-foreground",
      "group-data-[unread=true]/item:font-semibold",
      "[&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
    ],
    description: [
      "col-start-1 row-start-2 min-w-0 truncate text-sm font-normal text-muted-foreground",
      "[&>svg]:me-1 [&>svg]:inline [&>svg]:size-3.5 [&>svg]:-translate-y-px",
    ],
    meta: "col-start-2 flex items-center justify-end gap-1 text-xs font-normal tabular-nums text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0",
    headerRow: "flex min-w-0 items-center gap-1",
    heading: "min-w-0 flex-1 truncate text-base font-semibold tracking-tight text-foreground",
    filters: "flex min-w-0 overflow-x-auto overflow-y-hidden py-1 scroll-fade-x [--scroll-fade-size:1.5rem]",
  },
  variants: {
    size: {
      md: { media: "size-10" },
      lg: { media: "size-12" },
    },
    shape: {
      circle: { media: "rounded-full" },
      square: { media: "rounded-sm" },
    },
    placement: {
      top: { meta: "row-start-1" },
      bottom: { meta: "row-start-2 self-center" },
      center: { meta: "row-span-2 row-start-1 self-center" },
    },
    density: {
      comfortable: { filters: "-mx-3 px-3" },
      compact: { filters: "-mx-2 px-2" },
    },
    collapsed: {
      true: { media: "size-8", item: "after:size-10" },
      false: {},
    },
  },
  compoundVariants: [
    { collapsed: false, size: "md", density: "compact", class: { item: "py-3" } },
    { collapsed: false, size: "md", density: "comfortable", class: { item: "py-3.5" } },
    { collapsed: false, size: "lg", density: "compact", class: { item: "py-1.5" } },
    { collapsed: false, size: "lg", density: "comfortable", class: { item: "py-2" } },
  ],
  defaultVariants: {
    size: "md",
    shape: "square",
    placement: "top",
    density: "compact",
    collapsed: false,
  },
})

type RichSize = NonNullable<VariantProps<typeof sidebarRichVariants>["size"]>

const [RichItemProvider, useRichItemContext] = createContext<{
  size: RichSize
  unread: boolean
}>("SidebarRichItem")

export interface SidebarRichItemProps extends SidebarItemProps {
  size?: RichSize
  unread?: boolean
}

export function SidebarRichItem({
  className,
  size = "md",
  unread = false,
  label,
  ...props
}: SidebarRichItemProps) {
  const { density, collapsed, stacked } = useSidebarContext("SidebarRichItem")
  const iconOnly = collapsed && !stacked
  const slots = sidebarRichVariants({ size, density, collapsed: iconOnly })
  return (
    <RichItemProvider size={size} unread={unread}>
      <SidebarItem
        data-unread={unread || undefined}
        data-size={size}
        label={label}
        aria-label={iconOnly && label ? (unread ? `${label}, unread` : label) : undefined}
        className={slots.item({ className })}
        {...props}
      />
    </RichItemProvider>
  )
}

export interface SidebarItemMediaProps extends React.ComponentProps<"span"> {
  shape?: VariantProps<typeof sidebarRichVariants>["shape"]
}

export function SidebarItemMedia({ className, shape, children, ...props }: SidebarItemMediaProps) {
  const { density, collapsed, stacked } = useSidebarContext("SidebarItemMedia")
  const { size, unread } = useRichItemContext("SidebarItemMedia")
  const iconOnly = collapsed && !stacked
  const slots = sidebarRichVariants({ size, shape, density, collapsed: iconOnly })
  return (
    <span data-slot="sidebar-item-media" className={slots.media({ className })} {...props}>
      {children}
      {iconOnly && unread ? <span aria-hidden data-slot="sidebar-item-dot" className={slots.mediaDot()} /> : null}
    </span>
  )
}

const staticSlots = sidebarRichVariants()

export function SidebarItemText({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="sidebar-item-text" className={staticSlots.text({ className })} {...props} />
}

export function SidebarItemTitle({ className, children, ...props }: React.ComponentProps<"span">) {
  return (
    <span data-slot="sidebar-item-title" className={staticSlots.title({ className })} {...props}>
      {React.Children.map(children, (child) =>
        typeof child === "string" || typeof child === "number" ? <span className="truncate">{child}</span> : child,
      )}
    </span>
  )
}

export function SidebarItemDescription({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span data-slot="sidebar-item-description" className={staticSlots.description({ className })} {...props} />
  )
}

export interface SidebarItemMetaProps extends React.ComponentProps<"span"> {
  placement?: VariantProps<typeof sidebarRichVariants>["placement"]
}

export function SidebarItemMeta({ className, placement, ...props }: SidebarItemMetaProps) {
  const slots = sidebarRichVariants({ placement })
  return <span data-slot="sidebar-item-meta" className={slots.meta({ className })} {...props} />
}

export interface SidebarHeaderRowProps extends React.ComponentProps<"div"> {
  hideWhenCollapsed?: boolean
}

export function SidebarHeaderRow({ className, hideWhenCollapsed = false, ...props }: SidebarHeaderRowProps) {
  const { collapsed, stacked } = useSidebarContext("SidebarHeaderRow")
  const iconOnly = collapsed && !stacked
  if (iconOnly && hideWhenCollapsed) return null
  return (
    <div
      data-slot="sidebar-header-row"
      className={staticSlots.headerRow({ className: [iconOnly && "flex-col justify-center", className] })}
      {...props}
    />
  )
}

export function SidebarTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const { collapsed, stacked } = useSidebarContext("SidebarTitle")
  const iconOnly = collapsed && !stacked
  return (
    <h2
      data-slot="sidebar-title"
      className={staticSlots.heading({ className: [iconOnly && "sr-only", className] })}
      {...props}
    />
  )
}

export function SidebarFilters({ className, ...props }: React.ComponentProps<"div">) {
  const { density, collapsed, stacked } = useSidebarContext("SidebarFilters")
  if (collapsed && !stacked) return null
  const slots = sidebarRichVariants({ density })
  return <div data-slot="sidebar-filters" className={slots.filters({ className })} {...props} />
}
