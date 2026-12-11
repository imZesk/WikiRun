// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot, Collapsible as CollapsiblePrimitive } from "radix-ui"
import { CaretUpDown, CaretRight } from "koala-icons"

import "@/lib/disclosure"
import { createContext } from "@/lib/create-context"
import { ControlSizeProvider, useDensity, type ButtonSize, type Density } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"
import { Tooltip, TooltipGroup } from "@/components/ui/tooltip"

export const sidebarVariants = tv({
  slots: {
    root: [
      "flex h-full w-64 max-w-full shrink-0 flex-col overflow-hidden max-sm:min-w-0 max-sm:shrink",
      "bg-card text-card-foreground [--surface:var(--card)]",
      "[--sidebar-item-gap:--spacing(3)] [&_[data-slot=sidebar-collapsible]]:[--sidebar-sub-icon:--spacing(5)]",
    ],
    header: [
      "flex shrink-0 flex-col gap-1 border-b border-border",
      "has-[>[data-slot=sidebar-actions]]:flex-row has-[>[data-slot=sidebar-actions]]:items-center",
      "[&:has(>[data-slot=sidebar-actions])>[data-slot=sidebar-switcher]]:w-auto",
    ],
    content: "relative flex min-h-0 flex-1 flex-col overflow-y-auto scroll-py-2",
    footer: [
      "flex shrink-0 flex-col gap-1 border-t border-border",
      // Straight after the header (no content between) the header's rule already divides them.
      "[[data-slot=sidebar-header]+&]:border-t-0",
      "has-[>[data-slot=sidebar-actions]]:flex-row has-[>[data-slot=sidebar-actions]]:items-center",
      "[&:has(>[data-slot=sidebar-actions])>[data-slot=sidebar-switcher]]:w-auto",
    ],
    actions: "ml-auto flex shrink-0 items-center gap-0.5 text-muted-foreground",
    group: "group/section relative flex flex-col gap-0.5",
    groupLabel: "flex items-center eyebrow",
    item: [
      "group/item relative flex w-full cursor-pointer select-none items-center gap-(--sidebar-item-gap)",
      "rounded-md text-sm font-medium tabular-nums text-muted-foreground",
      "outline-none transition duration-fast ease-out",
      "hover:bg-accent hover:text-accent-foreground",
      "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 focus-visible:ring-offset-card",
      "data-[active=true]:bg-accent data-[active=true]:font-semibold data-[active=true]:text-foreground",
      "data-[unread=true]:font-semibold data-[unread=true]:text-foreground",
      "data-[muted=true]:text-muted-foreground/60",
      "data-[muted=true]:hover:text-accent-foreground data-[muted=true]:group-hover/row:text-accent-foreground",
      "data-[muted=true]:data-[active=true]:text-foreground",
      "group-hover/row:bg-accent group-hover/row:text-accent-foreground",
      // A secondary Badge is painted in the accent the row lights up with; step it up so it holds.
      "[&:hover_[data-slot=badge][data-variant=secondary]]:bg-foreground/8",
      "data-[active=true]:[&_[data-slot=badge][data-variant=secondary]]:bg-foreground/8",
      "group-hover/row:[&_[data-slot=badge][data-variant=secondary]]:bg-foreground/8",
      "disabled:pointer-events-none disabled:opacity-50",
      "before:absolute before:left-[calc(var(--sidebar-edge,--spacing(2))*-1)] before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2",
      "before:rounded-r-full before:bg-primary before:opacity-0 before:transition-opacity before:duration-fast before:ease-out before:content-['']",
      "data-[active=true]:before:opacity-100",
      "[&>svg]:size-5 [&>svg]:shrink-0",
    ],
    itemIcon: "grid shrink-0 place-items-center rounded-sm [&>svg]:size-[0.9375rem]",
    itemSwatch: "grid size-5 shrink-0 place-items-center before:size-2 before:rounded-full before:content-['']",
    itemDot:
      "pointer-events-none absolute size-2 rounded-full bg-foreground ring-2 ring-card",
    itemCount: [
      "ml-auto shrink-0 text-xs font-medium tabular-nums",
      "transition-opacity duration-fast ease-out motion-reduce:transition-none",
      "group-hover/row:opacity-0 group-has-focus-visible/row:opacity-0 group-has-[[data-state=open]]/row:opacity-0",
      "pointer-coarse:group-has-[[data-slot=sidebar-item-actions]]/row:opacity-0",
    ],
    itemRow: "group/row relative",
    itemActions: [
      "absolute end-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1",
      "pointer-events-none opacity-0 transition-opacity duration-fast ease-out motion-reduce:transition-none",
      "group-hover/row:pointer-events-auto group-hover/row:opacity-100",
      "group-has-focus-visible/row:pointer-events-auto group-has-focus-visible/row:opacity-100",
      "has-[[data-state=open]]:pointer-events-auto has-[[data-state=open]]:opacity-100",
      "pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
    ],
    itemAction: [
      "relative grid shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none",
      "transition-colors duration-fast ease-out motion-reduce:transition-none",
      "hover:bg-foreground/8 hover:text-foreground data-[state=open]:bg-foreground/8 data-[state=open]:text-foreground",
      "focus-visible:ring-2 focus-visible:ring-focus",
      "after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-['']",
      "[&>svg]:size-4 [&>svg]:shrink-0",
    ],
    groupAction: [
      "absolute z-10 grid size-5 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none",
      "pointer-events-none opacity-0 transition-[opacity,color,background-color] duration-fast ease-out motion-reduce:transition-none",
      "group-hover/section:pointer-events-auto group-hover/section:opacity-100",
      "group-has-focus-visible/section:pointer-events-auto group-has-focus-visible/section:opacity-100",
      "pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
      "data-[state=open]:pointer-events-auto data-[state=open]:opacity-100 data-[state=open]:bg-foreground/8 data-[state=open]:text-foreground",
      "hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus",
      "after:absolute after:-inset-2.5 after:content-['']",
      "[&>svg]:size-3.5 [&>svg]:shrink-0",
    ],
    switcher: [
      "group/switcher relative flex w-full min-w-0 cursor-pointer items-center text-left",
      "rounded-md outline-none transition duration-fast ease-out",
      "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 focus-visible:ring-offset-card",
      "data-[state=open]:bg-accent",
    ],
    switcherText: "flex min-w-0 flex-col",
    switcherTitle: "truncate text-sm font-medium text-foreground",
    switcherSubtitle: "truncate text-xs text-muted-foreground",
    switcherCaret: [
      "ms-auto size-4 shrink-0 text-muted-foreground",
      "opacity-0 transition-opacity duration-fast ease-out motion-reduce:transition-none",
      "group-hover/switcher:opacity-100 group-focus-visible/switcher:opacity-100 group-data-[state=open]/switcher:opacity-100",
      "pointer-coarse:opacity-100",
    ],
    groupCaret:
      "ms-auto size-3.5 shrink-0 text-muted-foreground caret-turn group-data-[state=open]/grouplabel:rotate-90",
    sub: [
      "relative mt-0.5 flex flex-col gap-0.5",
      "ms-[calc(var(--sidebar-item-px)+var(--sidebar-sub-icon)/2-0.5px)]",
      "ps-[calc(var(--sidebar-sub-icon)/2+var(--sidebar-item-gap)-var(--sidebar-item-px)+0.5px)]",
      "data-[state=open]:animate-disclosure-open data-[state=closed]:animate-disclosure-close",
      "before:pointer-events-none before:absolute before:inset-y-1 before:start-0 before:w-px before:bg-border before:content-['']",
      "[&_[data-slot=sidebar-item]]:before:hidden",
    ],
    groupContent: [
      "flex flex-col gap-0.5",
      "data-[state=open]:animate-disclosure-open data-[state=closed]:animate-disclosure-close",
    ],
    subCaret:
      "ml-auto flex size-4 shrink-0 items-center justify-center text-muted-foreground caret-turn group-data-[state=open]/collapsible:rotate-90",
    separator: "h-px shrink-0 bg-border",
    indicator: [
      "pointer-events-none absolute left-0 top-0 rounded-md bg-accent will-change-transform transition-[transform,width,height] duration-base ease-out",
      "before:absolute before:left-[calc(var(--sidebar-edge,--spacing(2))*-1)] before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2",
      "before:rounded-r-full before:bg-primary before:content-['']",
    ],
  },
  variants: {
    density: {
      comfortable: {
        root: [
          "[--sidebar-item-px:--spacing(3)]",
          "[&_[data-slot=sidebar-collapsible]:has(>button>[data-slot=sidebar-item-icon])]:[--sidebar-sub-icon:--spacing(7)]",
        ],
        header: "p-3",
        content: "gap-5 p-3 [--sidebar-edge:--spacing(3)]",
        footer: "p-3",
        groupLabel: "px-3 pb-1.5 pt-1",
        item: "px-(--sidebar-item-px) py-2",
        itemIcon: "size-7",
        itemAction: "size-7",
        groupAction: "end-2.25 top-0.5 group-data-[state]/section:end-7.5 group-data-[state]/section:top-1",
        separator: "-mx-3 my-1",
      },
      compact: {
        root: [
          "[--sidebar-item-px:--spacing(2.5)]",
          "[&_[data-slot=sidebar-collapsible]:has(>button>[data-slot=sidebar-item-icon])]:[--sidebar-sub-icon:--spacing(6)]",
        ],
        header: "p-2",
        content: "gap-4 p-2 [--sidebar-edge:--spacing(2)]",
        footer: "p-2",
        groupLabel: "px-2.5 pb-1 pt-0.5",
        item: "px-(--sidebar-item-px) py-1.5",
        itemIcon: "size-6",
        itemAction: "size-6",
        groupAction: "end-1.75 top-0 group-data-[state]/section:end-7 group-data-[state]/section:top-0.5",
        separator: "-mx-2 my-1",
      },
    },
    variant: {
      default: {
        switcher: "gap-2 hover:bg-accent",
        switcherCaret: "size-3.5",
      },
      full: {
        switcher: "gap-3 hover:bg-accent",
        switcherText: "gap-0.5",
        switcherTitle: "font-semibold",
      },
    },
    indicator: {
      true: { item: "data-[active=true]:bg-transparent before:hidden" },
      false: {},
    },
    collapsed: {
      true: {
        root: "w-12 max-sm:shrink-0",
        header: [
          "items-center p-1 has-[>[data-slot=sidebar-actions]]:grid has-[>[data-slot=sidebar-actions]]:place-items-center has-[>[data-slot=sidebar-actions]]:border-b-0",
          "[&:has(>[data-slot=sidebar-actions])>[data-slot=sidebar-switcher]]:w-10 [&:has(>[data-slot=sidebar-actions])>[data-slot=sidebar-switcher]]:flex-none",
          "[&:has(>[data-slot=sidebar-actions])>*]:[grid-area:1/1]",
          "[&:has(>[data-slot=sidebar-actions])>*]:transition-opacity [&:has(>[data-slot=sidebar-actions])>*]:duration-fast [&:has(>[data-slot=sidebar-actions])>*]:ease-out",
          "[&>[data-slot=sidebar-actions]]:m-0 [&>[data-slot=sidebar-actions]]:opacity-0 [&>[data-slot=sidebar-actions]>*]:size-10",
          "hover:[&>[data-slot=sidebar-actions]]:opacity-100 [&>[data-slot=sidebar-actions]:has(:focus-visible)]:opacity-100",
          "hover:[&:has(>[data-slot=sidebar-actions])>[data-slot=sidebar-switcher]]:opacity-0 [&:has(>[data-slot=sidebar-actions]_:focus-visible)>[data-slot=sidebar-switcher]]:opacity-0",
        ],
        content: "items-center gap-2 p-[max(4px,--spacing(1))] [--sidebar-edge:max(4px,--spacing(1))]",
        footer: [
          "items-center p-1 has-[>[data-slot=sidebar-actions]]:flex-col",
          "[&:has(>[data-slot=sidebar-actions])>[data-slot=sidebar-switcher]]:w-10 [&:has(>[data-slot=sidebar-actions])>[data-slot=sidebar-switcher]]:flex-none",
        ],
        actions: "ml-0 flex-col gap-2",
        groupLabel: "sr-only",
        group:
          "[&:not(:first-child)]:border-t [&:not(:first-child)]:border-border [&:not(:first-child)]:pt-2",
        switcherText: "hidden",
        switcherCaret: "hidden",
      },
      false: {},
    },
    layout: {
      list: {},
      stacked: {
        root: "w-16 max-sm:shrink-0",
        content: "gap-2 px-1 py-2 [--sidebar-edge:--spacing(1)]",
        group: "gap-1 self-stretch",
      },
    },
    tile: {
      true: {},
      false: {},
    },
    side: {
      left: {},
      right: {},
    },
    floating: {
      true: { root: "rounded-xl border border-border shadow-lg" },
      false: {},
    },
    docked: {
      true: { root: "w-full bg-transparent text-foreground [--surface:initial]" },
      false: {},
    },
    tone: {
      neutral: { itemIcon: "bg-muted text-foreground", itemSwatch: "before:bg-foreground" },
      brand: { itemIcon: "bg-brand/10 text-brand", itemSwatch: "before:bg-brand" },
      purple: { itemIcon: "bg-purple/10 text-purple", itemSwatch: "before:bg-purple" },
      pink: { itemIcon: "bg-pink/10 text-pink", itemSwatch: "before:bg-pink" },
      teal: { itemIcon: "bg-teal/10 text-teal", itemSwatch: "before:bg-teal" },
      orange: { itemIcon: "bg-orange/10 text-orange", itemSwatch: "before:bg-orange" },
      green: { itemIcon: "bg-success/10 text-success-strong", itemSwatch: "before:bg-success" },
      blue: { itemIcon: "bg-info/10 text-info-strong", itemSwatch: "before:bg-info" },
      red: { itemIcon: "bg-destructive/10 text-destructive-strong", itemSwatch: "before:bg-destructive" },
      amber: { itemIcon: "bg-warning/10 text-warning-strong", itemSwatch: "before:bg-warning" },
    },
    countVariant: {
      plain: {},
      pill: {
        itemCount:
          "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-semibold leading-none",
      },
    },
    countTone: {
      neutral: {},
      brand: {},
      muted: {},
    },
  },
  compoundVariants: [
    { countVariant: "pill", countTone: "neutral", class: { itemCount: "bg-primary text-primary-foreground" } },
    { countVariant: "pill", countTone: "brand", class: { itemCount: "bg-brand text-brand-foreground" } },
    { countVariant: "pill", countTone: "muted", class: { itemCount: "bg-muted text-muted-foreground" } },
    { docked: false, floating: false, side: "left", class: { root: "border-r border-border" } },
    { docked: false, floating: false, side: "right", class: { root: "border-l border-border" } },
    { docked: true, floating: true, class: { root: "bg-card text-card-foreground [--surface:var(--card)]" } },
    { variant: "default", density: "comfortable", class: { switcher: "px-(--sidebar-item-px) py-1.5" } },
    { variant: "default", density: "compact", class: { switcher: "px-(--sidebar-item-px) py-1" } },
    { variant: "full", density: "comfortable", class: { switcher: "px-(--sidebar-item-px) py-2" } },
    { variant: "full", density: "compact", class: { switcher: "px-(--sidebar-item-px) py-1.5" } },
    {
      collapsed: false,
      density: "comfortable",
      class: {
        header: [
          "has-[>[data-slot=sidebar-actions]]:pe-4",
          // Switcher over a full-width control: the switcher pads its own box, so less room on top.
          "has-[>[data-slot=sidebar-switcher]+:not([data-slot=sidebar-actions])]:pt-1.5",
        ],
        footer: "has-[>[data-slot=sidebar-actions]]:pe-4",
      },
    },
    {
      collapsed: false,
      density: "compact",
      class: {
        header: [
          "has-[>[data-slot=sidebar-actions]]:pe-2.5",
          "has-[>[data-slot=sidebar-switcher]+:not([data-slot=sidebar-actions])]:pt-1",
        ],
        footer: "has-[>[data-slot=sidebar-actions]]:pe-2.5",
      },
    },
    {
      // A search under the switcher keeps the rows' edge and drops its border at rest, so it
      // reads as a row fill: one edge for every box, its glyph on the icon column.
      collapsed: false,
      class: {
        header: [
          "[&>[data-slot=sidebar-switcher]~[data-slot=input-root]]:bg-accent",
          "[&>[data-slot=sidebar-switcher]~[data-slot=input-root]:not(:focus-within)]:border-transparent",
        ],
      },
    },
    { collapsed: false, density: "comfortable", class: { item: "before:-left-3" } },
    { indicator: true, density: "comfortable", class: { indicator: "before:-left-3" } },
    {
      collapsed: true,
      layout: "list",
      class: {
        item: [
          "relative isolate mx-auto size-10 justify-center gap-0 px-0 py-0",
          "hover:bg-transparent data-[active=true]:bg-transparent",
          "after:absolute after:left-1/2 after:top-1/2 after:-z-10 after:size-8 after:-translate-x-1/2 after:-translate-y-1/2",
          "after:rounded-md after:transition-colors after:duration-fast after:ease-out after:content-['']",
          "hover:after:bg-accent data-[active=true]:after:bg-accent",
          "before:-left-1",
        ],
      },
    },
    { collapsed: true, class: { switcher: "mx-auto size-10 justify-center gap-0 p-0" } },
    { layout: "stacked", class: { switcher: "size-9 rounded-lg" } },
    {
      layout: "stacked",
      class: {
        item: [
          "flex-col justify-center gap-1 px-0.5 py-1 text-center text-xs leading-tight",
          "hover:bg-transparent data-[active=true]:bg-transparent data-[active=true]:font-medium",
          "data-[unread=true]:font-medium",
          "[&>svg]:box-content [&>svg]:rounded-lg [&>svg]:p-2",
          "[&>[data-slot=sidebar-item-icon]]:size-9 [&>[data-slot=sidebar-item-icon]]:rounded-lg",
          "[&>[data-slot=sidebar-item-icon]>svg]:size-5",
          "[&>[data-slot=badge]]:absolute [&>[data-slot=badge]]:left-1/2 [&>[data-slot=badge]]:top-0.5 [&>[data-slot=badge]]:ml-2.5",
          "[&>[data-slot=badge]]:h-4 [&>[data-slot=badge]]:min-w-4 [&>[data-slot=badge]]:justify-center",
          "[&>[data-slot=badge]]:rounded-full [&>[data-slot=badge]]:px-1 [&>[data-slot=badge]]:py-0",
          "[&>[data-slot=badge]]:text-[0.625rem] [&>[data-slot=badge]]:font-semibold [&>[data-slot=badge]]:leading-none",
          "[&>[data-slot=badge]]:ring-2 [&>[data-slot=badge]]:ring-card",
        ],
        itemDot: "left-1/2 top-1.5 ml-2",
      },
    },
    {
      layout: "stacked",
      tile: true,
      class: {
        item: [
          "before:hidden",
          "[&>svg]:transition-colors [&>svg]:duration-fast [&>svg]:ease-out",
          "hover:[&>svg]:bg-accent data-[active=true]:[&>svg]:bg-accent",
        ],
      },
    },
    {
      layout: "stacked",
      tile: false,
      class: { item: "before:-left-1 before:h-8" },
    },
    { collapsed: true, layout: "list", class: { itemDot: "end-1 top-1" } },
  ],
  defaultVariants: {
    density: "compact",
    variant: "default",
    collapsed: false,
    layout: "list",
    tile: true,
    indicator: false,
    side: "left",
    floating: false,
    docked: false,
    tone: "neutral",
    countVariant: "plain",
    countTone: "neutral",
  },
})

type SidebarSlots = ReturnType<typeof sidebarVariants>
const [SidebarProvider, useSidebarContext] = createContext<{
  slots: SidebarSlots
  density: Density
  collapsed: boolean
  stacked: boolean
  indicator: boolean
}>("Sidebar")
export { useSidebarContext }

export const SidebarShellContext = React.createContext<{
  docked?: boolean
  collapsed?: boolean
  labels?: boolean
} | null>(null)

const NOT_COLLAPSIBLE = { collapsible: false }
const SidebarGroupContext = React.createContext<{ collapsible: boolean }>(NOT_COLLAPSIBLE)

export interface SidebarProps
  extends React.ComponentProps<"aside">,
    Omit<VariantProps<typeof sidebarVariants>, "variant" | "tone" | "countVariant" | "countTone"> {
  collapsed?: boolean
  layout?: VariantProps<typeof sidebarVariants>["layout"]
  tile?: boolean
  indicator?: boolean
  side?: VariantProps<typeof sidebarVariants>["side"]
  floating?: boolean
  docked?: boolean
}

export function Sidebar({
  className,
  density,
  collapsed,
  layout = "list",
  tile = true,
  indicator = false,
  side = "left",
  floating = false,
  docked,
  children,
  ...props
}: SidebarProps) {
  const resolved = useDensity(density)
  const shell = React.useContext(SidebarShellContext)
  const isDocked = docked ?? shell?.docked ?? false
  const isCollapsed = collapsed ?? shell?.collapsed ?? false
  const isStacked = layout === "stacked"
  const iconRail = isCollapsed || isStacked
  const indicatorOn = indicator && !iconRail
  const slots = sidebarVariants({
    density: resolved,
    collapsed: iconRail,
    layout,
    tile,
    indicator: indicatorOn,
    side,
    floating,
    docked: isDocked,
  })
  return (
    <SidebarProvider
      slots={slots}
      density={resolved}
      collapsed={iconRail}
      stacked={isStacked}
      indicator={indicatorOn}
    >
      <aside
        data-slot="sidebar"
        data-collapsed={isCollapsed || undefined}
        data-layout={layout}
        data-docked={isDocked || undefined}
        data-floating={floating || undefined}
        className={slots.root({ className })}
        {...props}
      >
        <TooltipGroup>{children}</TooltipGroup>
      </aside>
    </SidebarProvider>
  )
}

export function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useSidebarContext("SidebarHeader")
  return <div data-slot="sidebar-header" className={slots.header({ className })} {...props} />
}

const FOLDED_PANEL =
  '[data-slot="sidebar-group-content"][data-state="closed"], [data-slot="sidebar-sub"][data-state="closed"]'

export function SidebarContent({ className, children, ...props }: React.ComponentProps<"div">) {
  const { slots, indicator } = useSidebarContext("SidebarContent")
  const ref = React.useRef<HTMLDivElement>(null)
  const [pill, setPill] = React.useState<{
    top: number
    left: number
    width: number
    height: number
  } | null>(null)

  function syncPill() {
    const container = ref.current
    if (!container) return
    const active = Array.from(
      container.querySelectorAll<HTMLElement>('[data-slot="sidebar-item"][data-active="true"]'),
    ).find((row) => !row.closest(FOLDED_PANEL))
    if (!active) {
      setPill(null)
      return
    }
    const c = container.getBoundingClientRect()
    const a = active.getBoundingClientRect()
    setPill({
      top: a.top - c.top + container.scrollTop,
      left: a.left - c.left + container.scrollLeft,
      width: a.width,
      height: a.height,
    })
  }

  React.useLayoutEffect(() => {
    if (!indicator) return
    const container = ref.current
    if (!container) return
    syncPill()
    const mo = new MutationObserver(syncPill)
    mo.observe(container, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-active", "data-state"],
      childList: true,
    })
    const ro = new ResizeObserver(syncPill)
    ro.observe(container)
    return () => {
      mo.disconnect()
      ro.disconnect()
    }
  }, [indicator])

  return (
    <div ref={ref} data-slot="sidebar-content" className={slots.content({ className })} {...props}>
      {indicator && pill ? (
        <div
          aria-hidden
          data-slot="sidebar-indicator"
          className={slots.indicator()}
          style={{
            width: pill.width,
            height: pill.height,
            transform: `translate(${pill.left}px, ${pill.top}px)`,
          }}
        />
      ) : null}
      {children}
    </div>
  )
}

export function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useSidebarContext("SidebarFooter")
  return <div data-slot="sidebar-footer" className={slots.footer({ className })} {...props} />
}

export interface SidebarActionsProps extends React.ComponentProps<"div"> {
  size?: ButtonSize
}

export function SidebarActions({ size = "sm", className, children, ...props }: SidebarActionsProps) {
  const { slots } = useSidebarContext("SidebarActions")
  return (
    <div data-slot="sidebar-actions" data-control-size={size} className={slots.actions({ className })} {...props}>
      <ControlSizeProvider size={size}>{children}</ControlSizeProvider>
    </div>
  )
}

export interface SidebarGroupProps extends React.ComponentProps<"nav"> {
  hideWhenCollapsed?: boolean
  collapsible?: boolean
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function SidebarGroup({
  className,
  hideWhenCollapsed = false,
  collapsible = false,
  defaultOpen = true,
  open,
  onOpenChange,
  children,
  ...props
}: SidebarGroupProps) {
  const { slots, collapsed } = useSidebarContext("SidebarGroup")
  if (collapsed && hideWhenCollapsed) return null
  const isCollapsible = collapsible && !collapsed

  const inner = (
    <SidebarGroupContext.Provider value={{ collapsible: isCollapsible }}>
      {children}
    </SidebarGroupContext.Provider>
  )

  if (!isCollapsible) {
    return (
      <nav data-slot="sidebar-group" className={slots.group({ className })} {...props}>
        {inner}
      </nav>
    )
  }

  return (
    <CollapsiblePrimitive.Root
      asChild
      defaultOpen={defaultOpen}
      open={open}
      onOpenChange={onOpenChange}
    >
      <nav data-slot="sidebar-group" className={slots.group({ className })} {...props}>
        {inner}
      </nav>
    </CollapsiblePrimitive.Root>
  )
}

export function SidebarGroupLabel({ className, children, ...props }: React.ComponentProps<"div">) {
  const { slots, density } = useSidebarContext("SidebarGroupLabel")
  const { collapsible } = React.useContext(SidebarGroupContext)

  if (!collapsible) {
    return (
      <div data-slot="sidebar-group-label" className={slots.groupLabel({ className })} {...props}>
        {children}
      </div>
    )
  }

  return (
    <CollapsiblePrimitive.Trigger asChild>
      <button
        type="button"
        data-slot="sidebar-group-label"
        className={slots.groupLabel({
          className: [
            // A pressable heading gets a row's fill under the pointer, padded evenly so it reads as a target.
            "group/grouplabel w-full cursor-pointer rounded-md outline-none transition-colors duration-fast ease-out",
            density === "compact" ? "py-1" : "py-1.5",
            "hover:bg-accent focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 focus-visible:ring-offset-card",
            className,
          ],
        })}
        {...(props as React.ComponentProps<"button">)}
      >
        {children}
        <CaretRight weight="bold" data-slot="sidebar-group-caret" aria-hidden className={slots.groupCaret()} />
      </button>
    </CollapsiblePrimitive.Trigger>
  )
}

export function SidebarGroupContent({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useSidebarContext("SidebarGroupContent")
  const { collapsible } = React.useContext(SidebarGroupContext)

  if (!collapsible) {
    return (
      <div data-slot="sidebar-group-content" className={slots.groupContent({ className })} {...props} />
    )
  }

  return (
    <CollapsiblePrimitive.Content asChild>
      <div data-slot="sidebar-group-content" className={slots.groupContent({ className })} {...props} />
    </CollapsiblePrimitive.Content>
  )
}

export interface SidebarItemProps extends React.ComponentProps<"button"> {
  asChild?: boolean
  active?: boolean
  label?: string
  unread?: boolean
  muted?: boolean
}

function leadingChild(children: React.ReactNode): React.ReactNode {
  const found = React.Children.toArray(children).find(React.isValidElement)
  return found ?? children
}

export function SidebarItem({
  className,
  asChild = false,
  active = false,
  label,
  unread = false,
  muted = false,
  children,
  ...props
}: SidebarItemProps) {
  const { slots, collapsed, stacked } = useSidebarContext("SidebarItem")
  const keepLabels = React.useContext(SidebarShellContext)?.labels === true
  const Comp = asChild ? Slot.Root : "button"
  const iconOnly = collapsed && !stacked && !keepLabels
  const isUnread = unread && !muted

  const inner = (nodes: React.ReactNode) => (iconOnly ? leadingChild(nodes) : nodes)
  const extras = isUnread ? (
    <>
      {collapsed ? <span data-slot="sidebar-item-dot" aria-hidden className={slots.itemDot()} /> : null}
      {iconOnly ? null : <span className="sr-only">, unread</span>}
    </>
  ) : null
  let content = children
  if (iconOnly || extras) {
    content =
      asChild && React.isValidElement<{ children?: React.ReactNode }>(children) ? (
        React.cloneElement(
          children,
          undefined,
          <>
            {inner(children.props.children)}
            {extras}
          </>,
        )
      ) : (
        <>
          {inner(children)}
          {extras}
        </>
      )
  }

  const row = (
    <Comp
      data-slot="sidebar-item"
      data-active={active || undefined}
      data-unread={isUnread || undefined}
      data-muted={muted || undefined}
      aria-current={active ? "page" : undefined}
      aria-label={iconOnly && label ? (isUnread ? `${label}, unread` : label) : undefined}
      type={asChild ? undefined : "button"}
      className={slots.item({ className })}
      {...props}
    >
      {content}
    </Comp>
  )
  if (iconOnly && label) {
    return (
      <Tooltip auto content={label} placement="right">
        {row}
      </Tooltip>
    )
  }
  return row
}

export interface SidebarItemCountProps extends React.ComponentProps<"span"> {
  variant?: VariantProps<typeof sidebarVariants>["countVariant"]
  tone?: VariantProps<typeof sidebarVariants>["countTone"]
  srLabel?: string
}

export function SidebarItemCount({
  className,
  variant = "plain",
  tone,
  srLabel,
  children,
  ...props
}: SidebarItemCountProps) {
  const { density, collapsed } = useSidebarContext("SidebarItemCount")
  if (collapsed) return null
  const slots = sidebarVariants({ density, countVariant: variant, countTone: tone })
  const spoken = srLabel ?? (variant === "pill" ? "unread" : undefined)
  return (
    <span data-slot="sidebar-item-count" data-variant={variant} className={slots.itemCount({ className })} {...props}>
      {children}
      {spoken ? <span className="sr-only"> {spoken}</span> : null}
    </span>
  )
}

export function SidebarItemRow({ className, children, ...props }: React.ComponentProps<"div">) {
  const { slots, collapsed } = useSidebarContext("SidebarItemRow")
  if (collapsed) return <>{children}</>
  return (
    <div data-slot="sidebar-item-row" className={slots.itemRow({ className })} {...props}>
      {children}
    </div>
  )
}

export function SidebarItemActions({ className, ...props }: React.ComponentProps<"div">) {
  const { slots, collapsed } = useSidebarContext("SidebarItemActions")
  if (collapsed) return null
  return <div data-slot="sidebar-item-actions" className={slots.itemActions({ className })} {...props} />
}

export interface SidebarItemActionProps extends React.ComponentProps<"button"> {
  label: string
}

export function SidebarItemAction({ className, label, ...props }: SidebarItemActionProps) {
  const { slots } = useSidebarContext("SidebarItemAction")
  return (
    <button
      type="button"
      data-slot="sidebar-item-action"
      aria-label={label}
      className={slots.itemAction({ className })}
      {...props}
    />
  )
}

export interface SidebarGroupActionProps extends React.ComponentProps<"button"> {
  label: string
}

export function SidebarGroupAction({ className, label, ...props }: SidebarGroupActionProps) {
  const { slots, collapsed } = useSidebarContext("SidebarGroupAction")
  if (collapsed) return null
  return (
    <button
      type="button"
      data-slot="sidebar-group-action"
      aria-label={label}
      className={slots.groupAction({ className })}
      {...props}
    />
  )
}

export interface SidebarItemIconProps extends React.ComponentProps<"span"> {
  tone?: VariantProps<typeof sidebarVariants>["tone"]
}

export function SidebarItemIcon({ className, tone, ...props }: SidebarItemIconProps) {
  const { density } = useSidebarContext("SidebarItemIcon")
  const slots = sidebarVariants({ density, tone })
  return (
    <span
      data-slot="sidebar-item-icon"
      aria-hidden
      className={slots.itemIcon({ className })}
      {...props}
    />
  )
}

export function SidebarItemDot({ className, tone, ...props }: SidebarItemIconProps) {
  const slots = sidebarVariants({ tone })
  return (
    <span data-slot="sidebar-item-swatch" aria-hidden className={slots.itemSwatch({ className })} {...props} />
  )
}

export interface SidebarCollapsibleProps {
  icon?: React.ReactNode
  label: React.ReactNode
  actions?: React.ReactNode
  active?: boolean
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  disabled?: boolean
  className?: string
  children: React.ReactNode
}

export function SidebarCollapsible({
  icon,
  label,
  actions,
  active = false,
  defaultOpen = false,
  open,
  onOpenChange,
  disabled = false,
  className,
  children,
}: SidebarCollapsibleProps) {
  const { slots, collapsed } = useSidebarContext("SidebarCollapsible")

  if (collapsed) {
    return (
      <SidebarItem
        active={active}
        disabled={disabled}
        label={typeof label === "string" ? label : undefined}
        className={className}
      >
        {icon}
        {label}
      </SidebarItem>
    )
  }

  return (
    <CollapsiblePrimitive.Root
      asChild
      defaultOpen={defaultOpen}
      open={open}
      onOpenChange={onOpenChange}
      disabled={disabled}
    >
      <div data-slot="sidebar-collapsible" className="flex flex-col gap-0.5">
        <CollapsiblePrimitive.Trigger asChild>
          <button
            type="button"
            data-slot="sidebar-item"
            data-active={active || undefined}
            aria-current={active ? "page" : undefined}
            disabled={disabled}
            className={slots.item({ className: ["group/collapsible", className] })}
          >
            {icon}
            <span className="min-w-0 flex-1 truncate text-start">{label}</span>
            {actions}
            <span data-slot="sidebar-collapsible-caret" aria-hidden className={slots.subCaret()}>
              <CaretRight weight="bold" className="size-3.5" />
            </span>
          </button>
        </CollapsiblePrimitive.Trigger>
        <CollapsiblePrimitive.Content asChild>
          <div data-slot="sidebar-sub" className={slots.sub()}>
            <SidebarGroupContext.Provider value={NOT_COLLAPSIBLE}>{children}</SidebarGroupContext.Provider>
          </div>
        </CollapsiblePrimitive.Content>
      </div>
    </CollapsiblePrimitive.Root>
  )
}

export interface SidebarSwitcherProps
  extends Omit<React.ComponentProps<"button">, "title"> {
  leading?: React.ReactNode
  title: React.ReactNode
  subtitle?: React.ReactNode
  caret?: boolean
  variant?: VariantProps<typeof sidebarVariants>["variant"]
}

export function SidebarSwitcher({
  className,
  leading,
  title,
  subtitle,
  caret = true,
  variant,
  ...props
}: SidebarSwitcherProps) {
  const { density, collapsed, stacked } = useSidebarContext("SidebarSwitcher")
  const slots = sidebarVariants({ density, variant, collapsed, layout: stacked ? "stacked" : "list" })
  return (
    <button
      data-slot="sidebar-switcher"
      type="button"
      className={slots.switcher({ className })}
      {...props}
    >
      {leading}
      <span data-slot="sidebar-switcher-text" className={slots.switcherText()}>
        <span className={slots.switcherTitle()}>{title}</span>
        {subtitle ? <span className={slots.switcherSubtitle()}>{subtitle}</span> : null}
      </span>
      {caret ? <CaretUpDown weight="bold" data-slot="sidebar-switcher-caret" className={slots.switcherCaret()} /> : null}
    </button>
  )
}

export function SidebarSeparator({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useSidebarContext("SidebarSeparator")
  return (
    <div
      data-slot="sidebar-separator"
      role="separator"
      className={slots.separator({ className })}
      {...props}
    />
  )
}
