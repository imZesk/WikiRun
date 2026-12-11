// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Info, List } from "koala-icons"

import { createContext } from "@/lib/create-context"
import { ControlSizeProvider, DomainProvider, useDensity, type ButtonSize, type Density } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerTrigger, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer"
import { NavbarShellContext } from "@/components/ui/navbar"
import { SidebarShellContext, SidebarToggleIcon } from "@/components/ui/sidebar"
import { Toggletip } from "@/components/ui/toggletip"

export const layoutVariants = tv({
  slots: {
    root: "@container/layout-body flex min-h-svh w-full has-[>[data-slot=layout-topbar]]:flex-col",
    skipLink: [
      "sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50",
      "focus:rounded-lg focus:border focus:border-focus focus:bg-card focus:px-4 focus:py-2.5",
      "focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg focus:outline-none focus:focus-ring",
    ],
    topbar: [
      "sticky top-0 z-30 flex w-full shrink-0 flex-col",
      "[&_[data-slot=navbar-inner]:has([data-slot=layout-sidebar-trigger])]:pl-2",
    ],
    body: "flex min-h-0 min-w-0 flex-1",
    rail: [
      "sticky top-0 hidden max-h-svh w-12 shrink-0 flex-col lg:flex",
      "[[data-slot=layout-body]>&]:top-[var(--layout-topbar-height,0px)] [[data-slot=layout-body]>&]:max-h-[calc(100svh-var(--layout-topbar-height,0px))]",
    ],
    sidebar: [
      "sticky top-0 hidden max-h-svh shrink-0 flex-col gap-1 lg:flex",
      "[[data-slot=layout-body]>&]:top-[var(--layout-topbar-height,0px)] [[data-slot=layout-body]>&]:max-h-[calc(100svh-var(--layout-topbar-height,0px))]",
      "transition-[width] duration-base ease-out",
      "[[data-slot=resizable-panel]>&]:flex [[data-slot=resizable-panel]>&]:h-full [[data-slot=resizable-panel]>&]:w-full",
      "[[data-slot=resizable-panel]>&]:has-[>[data-slot=sidebar][data-floating]]:p-2 [[data-slot=resizable-panel]>&]:has-[>[data-slot=sidebar][data-floating]]:pr-0",
    ],
    content: [
      "flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto outline-none data-fits:overflow-visible",
      "has-[>[data-slot=layout-pane]]:flex-row @2xl/layout-body:has-[>[data-slot=layout-pane]]:overflow-x-auto",
      "@max-2xl/layout-body:has-[>[data-slot=layout-pane]]:snap-x @max-2xl/layout-body:has-[>[data-slot=layout-pane]]:snap-mandatory has-[>[data-slot=layout-pane]]:overflow-x-auto has-[>[data-slot=layout-pane]]:overflow-y-hidden",
      "@max-2xl/layout-body:has-[>[data-slot=layout-pane]]:[scrollbar-width:none]",
      "has-[>[data-slot=resizable-panel-group]]:overflow-hidden",
    ],
    pane: [
      "relative flex min-h-0 min-w-0 flex-col overflow-y-auto first:rounded-tl-[inherit] last:rounded-tr-[inherit]",
      "not-first:border-l not-first:border-border",
      "@max-2xl/layout-body:w-full @max-2xl/layout-body:flex-none @max-2xl/layout-body:snap-start",
      "@max-2xl/layout-body:[&:has(~[data-slot=layout-pane]:not([data-show-from]):not([data-mobile=hide]))]:w-11/12",
      "[[data-slot=resizable-panel]>&]:h-full [[data-slot=resizable-panel]>&]:w-full [[data-slot=resizable-panel]>&]:min-w-0",
      "[&>[data-slot=list]]:p-2",
    ],
    paneHeader: [
      "sticky top-0 z-20 flex shrink-0 items-center gap-2 rounded-t-[inherit] border-b border-border",
      "bg-card/85 backdrop-blur-sm supports-[backdrop-filter]:bg-card/75",
    ],
    paneTitle: "min-w-0 truncate text-sm font-semibold text-foreground",
    paneBody: "flex-1",
    aside: "sticky top-0 hidden h-svh w-64 shrink-0 overflow-y-auto xl:block",
    container: "mx-auto w-full",
    header: "flex items-center justify-between gap-4",
    bar: [
      "sticky top-0 z-20 flex shrink-0 items-center gap-1 rounded-t-[inherit] border-b border-border",
      "bg-card/85 backdrop-blur-sm supports-[backdrop-filter]:bg-card/75",
      "[&>[data-slot=layout-sidebar-trigger]:first-child]:-ml-2",
      "max-lg:[[data-slot=layout-mobile-bar]~&]:static",
    ],
    // The open-documents strip: first in the content, edge to edge, on the content's own ground.
    // Its rule is an inset shadow (not a border) so the active tab paints over nothing.
    tabBar: [
      "sticky top-0 z-20 flex shrink-0 items-center gap-1 rounded-t-[inherit] px-2",
      "shadow-[inset_0_-1px_0_var(--border)] bg-card/85 backdrop-blur-sm supports-[backdrop-filter]:bg-card/75",
      "max-lg:[[data-slot=layout-mobile-bar]~&]:static",
    ],
    mobileBar:
      "sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-card/85 backdrop-blur-sm supports-[backdrop-filter]:bg-card/75 lg:hidden",
    sidebarTrigger: "lg:hidden",
    pageHeader: "flex flex-wrap items-start justify-between gap-4 [[data-slot=layout-container][data-gap]>&]:mb-0",
    pageHeaderContent: [
      "flex min-w-0 flex-1 flex-col gap-1 [[data-slot=page-header]>&]:basis-80",
      // A breadcrumb before the heading turns the pair into one title line (the tabbed shell has
      // no bar for the trail): the parents as links, the page as the h1 that ends them, at the
      // trail's size and weight.
      "has-[>[data-slot=breadcrumb]]:flex-row has-[>[data-slot=breadcrumb]]:items-center has-[>[data-slot=breadcrumb]]:gap-1.5",
      "[&>[data-slot=breadcrumb]~[data-slot=page-header-heading]]:text-sm [&>[data-slot=breadcrumb]~[data-slot=page-header-heading]]:font-medium [&>[data-slot=breadcrumb]~[data-slot=page-header-heading]]:tracking-normal",
    ],
    pageHeaderHeading: "font-bold tracking-tight text-balance text-foreground",
    pageHeaderDescription: "max-w-2xl text-sm text-pretty text-muted-foreground tabular-nums",
    pageHeaderActions: "flex shrink-0 flex-wrap items-center gap-2 [&>[data-icon-only]+[data-icon-only]]:-ms-1.5",
    pageSectionTitle: "flex items-center gap-1.5 text-base font-medium text-balance text-foreground",
    pageSectionInfo: [
      "relative inline-flex shrink-0 cursor-help rounded-full text-muted-foreground/70 outline-none",
      "transition-colors duration-fast ease-out hover:text-foreground focus-visible:text-foreground",
      "data-[state=open]:text-foreground focus-visible:ring-2 focus-visible:ring-focus after:absolute after:-inset-3 after:content-[''] [&_svg]:size-4",
    ],
  },
  variants: {
    variant: {
      plain: {
        root: "bg-(--frame) [--frame:var(--canvas)] dark:[--frame:var(--background)]",
        content: "bg-card text-card-foreground [--surface:var(--card)]",
        sidebar: [
          "dark text-foreground [color-scheme:dark] [--surface:var(--frame)]",
          "[&>[data-slot=sidebar]]:bg-transparent [&>[data-slot=sidebar]]:text-foreground",
          "[&_[data-slot=sidebar-header]]:border-b-0 [&_[data-slot=sidebar-header]]:pb-0",
        ],
        topbar: "dark bg-(--frame) text-foreground [color-scheme:dark] [--surface:var(--frame)]",
        rail: [
          "dark text-foreground [color-scheme:dark] [--surface:var(--frame)]",
          "[&>[data-slot=sidebar]]:bg-transparent [&>[data-slot=sidebar]]:text-foreground",
        ],
      },
      docked: {
        // The frame is always the darker tone and the sheet the lighter one, in every theme:
        // black frame + white sheet in light; in dark the frame is the ground and the sheet one
        // step up (--card). `--frame` is resolved here and inherited as a colour, so the chrome
        // that pins itself `.dark` still paints the page theme's frame, not its own.
        root: "bg-(--frame) [--frame:var(--canvas)] dark:[--frame:var(--background)]",
        content: [
          "bg-card text-card-foreground [--surface:var(--card)]",
          "lg:m-2 lg:rounded-lg lg:ring-1 lg:ring-border",
          "lg:[clip-path:inset(-1px_round_calc(var(--radius-lg)+1px))]",
          "lg:[[data-slot=layout-sidebar]~&]:ml-0 lg:[[data-slot=layout-rail]~&]:ml-0",
          "lg:[[data-slot=layout-topbar]~&]:mt-px lg:[[data-slot=layout-body]_&]:mt-px",
          "lg:[[data-slot=resizable-handle]+*>&]:ml-px",
        ],
        sidebar: [
          "dark text-foreground [color-scheme:dark] [--surface:var(--frame)]",
          "[&_[data-slot=sidebar-header]]:border-b-0 [&_[data-slot=sidebar-footer]]:border-t-0",
          "[[data-slot=layout-rail]+&]:border-l [[data-slot=layout-rail]+&]:border-border",
        ],
        topbar: "dark bg-(--frame) text-foreground [color-scheme:dark] [--surface:var(--frame)]",
        rail: [
          "dark text-foreground [color-scheme:dark] [--surface:var(--frame)]",
          "[&_[data-slot=sidebar-header]]:border-b-0 [&_[data-slot=sidebar-footer]]:border-t-0",
        ],
      },
      flat: {
        root: "bg-background",
        content: "overflow-visible [--surface:var(--background)]",
        sidebar: "border-r border-border [--surface:var(--background)]",
        aside: "border-l border-border",
        topbar:
          "border-b border-border bg-background/85 backdrop-blur-sm supports-[backdrop-filter]:bg-background/75 [--surface:var(--background)]",
        rail: "border-r border-border [--surface:var(--background)]",
        bar: "bg-background/85 supports-[backdrop-filter]:bg-background/75",
        tabBar: "bg-background/85 supports-[backdrop-filter]:bg-background/75",
        mobileBar: "bg-background/85 supports-[backdrop-filter]:bg-background/75",
        paneHeader: "bg-background/85 supports-[backdrop-filter]:bg-background/75",
      },
    },
    density: {
      compact: {
        container: [
          "px-4 py-6 sm:px-6 lg:px-8",
          "[--page-inset:calc(var(--spacing)*4)] sm:[--page-inset:calc(var(--spacing)*6)] lg:[--page-inset:calc(var(--spacing)*8)]",
        ],
        aside: "px-6 py-6",
        header: "mb-6",
        bar: "h-11 px-4",
        tabBar: "h-11",
        mobileBar: "h-11 px-3",
        paneHeader: "h-11 px-4",
        paneBody: "p-4",
        pageHeader: "mb-6",
        pageHeaderHeading: "text-3xl",
      },
      comfortable: {
        container: [
          "px-6 py-10 sm:px-8 lg:px-10",
          "[--page-inset:calc(var(--spacing)*6)] sm:[--page-inset:calc(var(--spacing)*8)] lg:[--page-inset:calc(var(--spacing)*10)]",
        ],
        aside: "px-8 py-10",
        header: "mb-8",
        bar: "h-14 px-6",
        tabBar: "h-12",
        mobileBar: "h-14 px-4",
        paneHeader: "h-14 px-6",
        paneBody: "p-6",
        pageHeader: "mb-8",
        pageHeaderHeading: "text-4xl",
      },
    },
    collapsed: {
      true: { sidebar: "w-12" },
      false: { sidebar: "w-64" },
    },
    sidebarWidth: { default: {}, wide: {} },
    overflow: {
      auto: {},
      hidden: { content: "overflow-hidden", pane: "overflow-hidden" },
    },
    inset: {
      default: {},
      tight: {
        container: "lg:px-6",
        bar: "px-3 [&>[data-slot=layout-sidebar-trigger]:first-child]:ml-0",
      },
    },
    collapsible: {
      icon: {},
      offcanvas: { sidebar: "overflow-hidden transition-[width,visibility] *:min-w-64" },
    },
    sticky: { true: {}, false: {} },
    fit: {
      content: {},
      viewport: { root: "h-svh min-h-0 overflow-hidden" },
    },
  },
  compoundVariants: [
    {
      density: "compact",
      sticky: true,
      class: {
        header:
          "sticky top-0 z-20 -mx-4 -mt-6 border-b border-border bg-card/85 px-4 py-4 backdrop-blur-sm supports-[backdrop-filter]:bg-card/75 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8",
      },
    },
    {
      density: "comfortable",
      sticky: true,
      class: {
        header:
          "sticky top-0 z-20 -mx-6 -mt-10 border-b border-border bg-card/85 px-6 py-5 backdrop-blur-sm supports-[backdrop-filter]:bg-card/75 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10",
      },
    },
    {
      variant: "flat",
      sticky: true,
      class: {
        header: "bg-background/85 supports-[backdrop-filter]:bg-background/75",
      },
    },
    {
      variant: "docked",
      class: {
        sidebar: "lg:[&_[data-slot=sidebar-header]]:justify-center lg:[&_[data-slot=sidebar-header]]:pt-2 lg:[&_[data-slot=sidebar-header]]:pb-0",
        rail: "lg:[&_[data-slot=sidebar-header]]:justify-center lg:[&_[data-slot=sidebar-header]]:pt-2 lg:[&_[data-slot=sidebar-header]]:pb-0",
      },
    },
    {
      variant: "docked",
      density: "compact",
      class: { sidebar: "lg:[&_[data-slot=sidebar-header]]:min-h-13", rail: "lg:[&_[data-slot=sidebar-header]]:min-h-13" },
    },
    {
      variant: "docked",
      density: "comfortable",
      class: { sidebar: "lg:[&_[data-slot=sidebar-header]]:min-h-16", rail: "lg:[&_[data-slot=sidebar-header]]:min-h-16" },
    },
    { collapsed: false, sidebarWidth: "wide", class: { sidebar: "w-72" } },
    { collapsible: "offcanvas", sidebarWidth: "wide", class: { sidebar: "*:min-w-72" } },
    { collapsed: true, collapsible: "offcanvas", class: { sidebar: "invisible w-0" } },
  ],
  defaultVariants: {
    variant: "docked",
    density: "compact",
    collapsed: false,
    collapsible: "icon",
    sticky: false,
    fit: "content",
    sidebarWidth: "default",
    overflow: "auto",
    inset: "default",
  },
})

type LayoutSlots = ReturnType<typeof layoutVariants>
const [LayoutProvider, useLayoutContext] = createContext<{
  slots: LayoutSlots
  density: Density
  variant: VariantProps<typeof layoutVariants>["variant"]
  collapsed: boolean
  setCollapsed: (collapsed: boolean) => void
  contentId: string
  registerContent: (id: string | null) => void
}>("Layout")

type RecipeVariant = NonNullable<VariantProps<typeof layoutVariants>["variant"]>

/**
 * The public names. `normal` (the inset tones, flush, a hairline) and `inset` (the content as a sheet set
 * into a darker frame) are what the docs teach; `plain` and `docked` are the same two shells under
 * their original names and stay valid. `flat` is the reading shell.
 */
export type LayoutVariant = "normal" | "inset" | RecipeVariant

const variantAlias: Record<LayoutVariant, RecipeVariant> = {
  normal: "plain",
  inset: "docked",
  plain: "plain",
  docked: "docked",
  flat: "flat",
}

export interface LayoutProps
  extends React.ComponentProps<"div">,
    Omit<VariantProps<typeof layoutVariants>, "collapsed" | "sticky" | "collapsible" | "variant" | "fit"> {
  fit?: "content" | "viewport"
  variant?: LayoutVariant
  collapsed?: boolean
  defaultCollapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
  collapseShortcut?: boolean
  skipLinkLabel?: string
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
}

const LayoutColumnContext = React.createContext(false)

export function Layout({
  className,
  density,
  variant: variantProp,
  fit = "content",
  collapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  collapseShortcut = true,
  skipLinkLabel = "Skip to content",
  children,
  ...props
}: LayoutProps) {
  const resolved = useDensity(density)
  const variant = variantProp ? variantAlias[variantProp] : undefined
  const contentId = React.useId()
  const [skipTarget, registerContent] = React.useState<string | null>(null)

  const [uncontrolled, setUncontrolled] = React.useState(defaultCollapsed)
  const isControlled = collapsed !== undefined
  const isCollapsed = isControlled ? collapsed : uncontrolled

  const setCollapsed = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolled(next)
      onCollapsedChange?.(next)
    },
    [isControlled, onCollapsedChange],
  )

  React.useEffect(() => {
    if (!collapseShortcut) return
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "b") return
      if (isTypingTarget(e.target)) return
      e.preventDefault()
      setCollapsed(!isCollapsed)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [collapseShortcut, isCollapsed, setCollapsed])

  const slots = layoutVariants({ density: resolved, variant, collapsed: isCollapsed, fit })
  return (
    <LayoutProvider
      slots={slots}
      density={resolved}
      variant={variant}
      collapsed={isCollapsed}
      setCollapsed={setCollapsed}
      contentId={contentId}
      registerContent={registerContent}
    >
      <div
        data-slot="layout"
        data-fit={fit}
        data-collapsed={isCollapsed || undefined}
        className={slots.root({ className })}
        {...props}
      >
        {skipTarget && (
          <a data-slot="layout-skip-link" href={`#${skipTarget}`} className={slots.skipLink()}>
            {skipLinkLabel}
          </a>
        )}
        <DomainProvider domain="application">
          <LayoutColumnContext.Provider value={false}>{children}</LayoutColumnContext.Provider>
        </DomainProvider>
      </div>
    </LayoutProvider>
  )
}

export function useLayoutSidebar() {
  const { collapsed, setCollapsed } = useLayoutContext("useLayoutSidebar")
  const toggle = React.useCallback(() => setCollapsed(!collapsed), [collapsed, setCollapsed])
  return { collapsed, setCollapsed, toggle }
}

export interface LayoutSidebarProps extends React.ComponentProps<"div"> {
  collapsible?: "icon" | "offcanvas"
  width?: "default" | "wide"
}

export function LayoutSidebar({
  className,
  collapsible = "icon",
  width = "default",
  children,
  ...props
}: LayoutSidebarProps) {
  const { density, variant, collapsed } = useLayoutContext("LayoutSidebar")
  const slots = layoutVariants({ density, variant, collapsed, collapsible, sidebarWidth: width })
  const docked = variant !== "plain"
  const iconRail = collapsible === "icon" && collapsed
  const shell = React.useMemo(() => ({ docked, collapsed: iconRail }), [docked, iconRail])
  return (
    <div
      data-slot="layout-sidebar"
      data-collapsed={collapsed || undefined}
      data-collapsible={collapsible}
      className={slots.sidebar({ className })}
      {...props}
    >
      <SidebarShellContext.Provider value={shell}>{children}</SidebarShellContext.Provider>
    </div>
  )
}

const dockedStrip = { docked: true, collapsed: true }
const plainStrip = { docked: false, collapsed: true }

export function LayoutRail({ className, children, ...props }: React.ComponentProps<"div">) {
  const { slots, variant } = useLayoutContext("LayoutRail")
  return (
    <div data-slot="layout-rail" className={slots.rail({ className })} {...props}>
      <SidebarShellContext.Provider value={variant === "plain" ? plainStrip : dockedStrip}>
        {children}
      </SidebarShellContext.Provider>
    </div>
  )
}

const dockedBar = { docked: true }
const plainBar = { docked: false }

function useTopbarHeight(ref: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    const el = ref.current
    const root = el?.parentElement
    if (!el || !root || typeof ResizeObserver === "undefined") return
    const update = () => root.style.setProperty("--layout-topbar-height", `${el.offsetHeight}px`)
    const resize = new ResizeObserver(update)
    resize.observe(el)
    update()
    return () => {
      resize.disconnect()
      root.style.removeProperty("--layout-topbar-height")
    }
  }, [ref])
}

export function LayoutTopbar({ className, children, ref, ...props }: React.ComponentProps<"div">) {
  const { slots, variant } = useLayoutContext("LayoutTopbar")
  const barRef = React.useRef<HTMLDivElement>(null)
  useTopbarHeight(barRef)
  return (
    <div
      ref={(node) => {
        barRef.current = node
        if (typeof ref === "function") return ref(node)
        if (ref) ref.current = node
      }}
      data-slot="layout-topbar"
      className={slots.topbar({ className })}
      {...props}
    >
      <NavbarShellContext.Provider value={variant === "plain" ? plainBar : dockedBar}>
        {children}
      </NavbarShellContext.Provider>
    </div>
  )
}

export function LayoutBody({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useLayoutContext("LayoutBody")
  return <div data-slot="layout-body" className={slots.body({ className })} {...props} />
}

export interface LayoutSidebarTriggerProps extends React.ComponentProps<"button"> {
  label?: string
}

export function LayoutSidebarTrigger({
  className,
  label = "Toggle sidebar",
  onClick,
  ...props
}: LayoutSidebarTriggerProps) {
  const { slots } = useLayoutContext("LayoutSidebarTrigger")
  const { collapsed, toggle } = useLayoutSidebar()
  return (
    <Button
      variant="ghost"
      size="sm"
      iconOnly
      static
      tooltipPlacement="bottom"
      type="button"
      data-slot="layout-sidebar-trigger"
      aria-label={label}
      aria-expanded={!collapsed}
      className={slots.sidebarTrigger({
        className: cn("group/sidebar-toggle hidden lg:inline-flex", className),
      })}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) toggle()
      }}
      {...props}
    >
      <SidebarToggleIcon open={!collapsed} />
    </Button>
  )
}

export function LayoutAside({ className, ...props }: React.ComponentProps<"aside">) {
  const { slots } = useLayoutContext("LayoutAside")
  return <aside data-slot="layout-aside" className={slots.aside({ className })} {...props} />
}

// The sheet is a scroller only while its content overflows it. A shell that grows with its
// content (no height on the root: the page scrolls) never overflows the sheet, and an
// overflow-y-auto box that never scrolls still captures `position: sticky`, so the sheet
// bar would never stick. `data-fits` drops the overflow in that case; panes keep their own.
function useSheetFit(ref: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === "undefined") return
    const update = () => {
      const fits =
        el.scrollHeight <= el.clientHeight + 1 &&
        el.scrollWidth <= el.clientWidth + 1 &&
        !el.querySelector(":scope > [data-slot=layout-pane], :scope > [data-slot=resizable-panel-group]")
      if (fits) el.setAttribute("data-fits", "")
      else el.removeAttribute("data-fits")
    }
    const resize = new ResizeObserver(update)
    const observeChildren = () => {
      resize.disconnect()
      resize.observe(el)
      for (const child of el.children) resize.observe(child)
      update()
    }
    const mutation = new MutationObserver(observeChildren)
    mutation.observe(el, { childList: true })
    observeChildren()
    return () => {
      resize.disconnect()
      mutation.disconnect()
      el.removeAttribute("data-fits")
    }
  }, [ref])
}

export interface LayoutContentProps extends React.ComponentProps<"main"> {
  overflow?: "auto" | "hidden"
}

export function LayoutContent({ className, id, ref, overflow = "auto", ...props }: LayoutContentProps) {
  const { density, variant, contentId, registerContent } = useLayoutContext("LayoutContent")
  const slots = layoutVariants({ density, variant, overflow })
  const targetId = id ?? contentId
  const sheetRef = React.useRef<HTMLElement>(null)
  useSheetFit(sheetRef)
  React.useEffect(() => {
    registerContent(targetId)
    return () => registerContent(null)
  }, [targetId, registerContent])
  return (
    <main
      ref={(node) => {
        sheetRef.current = node
        if (typeof ref === "function") return ref(node)
        if (ref) ref.current = node
      }}
      data-slot="layout-content"
      id={targetId}
      tabIndex={-1}
      className={slots.content({ className })}
      {...props}
    />
  )
}

const layoutContainerWidths = {
  narrow: "max-w-3xl",
  medium: "max-w-5xl",
  default: "max-w-6xl",
  wide: "max-w-7xl",
  full: "max-w-none",
} as const

const layoutGaps = {
  4: "gap-4",
  6: "gap-6",
  8: "gap-8",
  10: "gap-10",
} as const

export type LayoutGap = keyof typeof layoutGaps

export interface LayoutContainerProps extends React.ComponentProps<"div"> {
  width?: keyof typeof layoutContainerWidths
  gap?: LayoutGap
  fill?: boolean
  center?: boolean
  flush?: "top"
  inset?: "default" | "tight"
}

export function LayoutContainer({
  className,
  width = "default",
  gap,
  fill = false,
  center = false,
  flush,
  inset = "default",
  ...props
}: LayoutContainerProps) {
  const { density, variant } = useLayoutContext("LayoutContainer")
  const slots = layoutVariants({ density, variant, inset })
  return (
    <LayoutColumnContext.Provider value>
      <div
        data-slot="layout-container"
        data-gap={gap}
        className={slots.container({
          className: cn(
            layoutContainerWidths[width],
            gap !== undefined && ["flex flex-col", layoutGaps[gap]],
            (fill || center) && "flex flex-1 flex-col",
            center && "justify-center",
            flush === "top" && "pt-0",
            className,
          ),
        })}
        {...props}
      />
    </LayoutColumnContext.Provider>
  )
}

const layoutPaneWidths = {
  // Fixed panes give up width down to a floor before the row has to scroll.
  sm: "w-64 min-w-44",
  aside: "w-72 min-w-44",
  md: "w-80 min-w-60",
  lg: "w-96 min-w-72",
  fill: "flex-1 @2xl/layout-body:min-w-72",
} as const

const layoutPaneXlWidths = {
  sm: "xl:w-64",
  aside: "xl:w-72",
  md: "xl:w-80",
  lg: "xl:w-96",
} as const

type LayoutPaneWidth = keyof typeof layoutPaneWidths

const layoutPaneShowFrom = {
  lg: "hidden lg:flex",
  xl: "hidden xl:flex",
} as const

const layoutPaneMobile = {
  show: "max-lg:w-full max-lg:not-first:border-l-0",
  hide: "max-lg:hidden",
} as const

export interface LayoutPaneProps extends React.ComponentProps<"section"> {
  width?: LayoutPaneWidth | { base: LayoutPaneWidth; xl: keyof typeof layoutPaneXlWidths }
  showFrom?: keyof typeof layoutPaneShowFrom
  mobile?: keyof typeof layoutPaneMobile
  overflow?: "auto" | "hidden"
}

export function LayoutPane({ className, width = "fill", showFrom, mobile, overflow = "auto", ...props }: LayoutPaneProps) {
  const { density, variant } = useLayoutContext("LayoutPane")
  const slots = layoutVariants({ density, variant, overflow })
  const base = typeof width === "string" ? width : width.base
  return (
    <section
      data-slot="layout-pane"
      data-show-from={showFrom}
      data-mobile={mobile}
      className={slots.pane({
        className: cn(
          layoutPaneWidths[base],
          typeof width === "object" && layoutPaneXlWidths[width.xl],
          showFrom && layoutPaneShowFrom[showFrom],
          mobile && layoutPaneMobile[mobile],
          className,
        ),
      })}
      {...props}
    />
  )
}

export function LayoutPaneHeader({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useLayoutContext("LayoutPaneHeader")
  return (
    <div data-slot="layout-pane-header" className={slots.paneHeader({ className })} {...props} />
  )
}

export function LayoutPaneTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const { slots } = useLayoutContext("LayoutPaneTitle")
  return <h2 data-slot="layout-pane-title" className={slots.paneTitle({ className })} {...props} />
}

export function LayoutPaneBody({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useLayoutContext("LayoutPaneBody")
  return <div data-slot="layout-pane-body" className={slots.paneBody({ className })} {...props} />
}

const layoutHeaderGaps = {
  1: "gap-1",
  2: "gap-2",
  4: "gap-4",
} as const

export interface LayoutHeaderProps extends React.ComponentProps<"div"> {
  sticky?: boolean
  gap?: keyof typeof layoutHeaderGaps
  inset?: "default" | "tight"
}

export function LayoutHeader({ className, sticky = false, gap, inset = "default", ...props }: LayoutHeaderProps) {
  const { density, variant } = useLayoutContext("LayoutHeader")
  const inColumn = React.useContext(LayoutColumnContext)
  const slots = layoutVariants({ density, variant, sticky: inColumn && sticky, inset })
  const classes = cn(gap !== undefined && layoutHeaderGaps[gap], className)
  return (
    <div
      data-slot="layout-header"
      className={inColumn ? slots.header({ className: classes }) : slots.bar({ className: classes })}
      {...props}
    />
  )
}

/**
 * The open-documents strip of a tabbed app: drop a `TabStrip` (and its `TabStripAdd`) in it as the
 * first child of `LayoutContent`. It sits on the content's own ground with a hairline under it and
 * takes the header bar's place: the breadcrumbs move into the page as its title line.
 */
export function LayoutTabBar({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useLayoutContext("LayoutTabBar")
  return <div data-slot="layout-tab-bar" className={slots.tabBar({ className })} {...props} />
}

export function LayoutMobileBar({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useLayoutContext("LayoutMobileBar")
  return <div data-slot="layout-mobile-bar" className={slots.mobileBar({ className })} {...props} />
}

export interface LayoutMobileSidebarProps {
  children: React.ReactNode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  triggerLabel?: string
  title?: string
  description?: string
  triggerClassName?: string
  contentClassName?: string
}

const mobileShell = { docked: true, collapsed: false }

export function LayoutMobileSidebar({
  children,
  open,
  defaultOpen,
  onOpenChange,
  triggerLabel = "Open navigation",
  title = "Navigation",
  description = "Pages and sections of this site.",
  triggerClassName,
  contentClassName,
}: LayoutMobileSidebarProps) {
  const { slots } = useLayoutContext("LayoutMobileSidebar")
  return (
    <Drawer open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <DrawerTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          static
          tooltipPlacement="bottom"
          type="button"
          aria-label={triggerLabel}
          className={slots.sidebarTrigger({ className: triggerClassName })}
        >
          <List weight="bold" className="size-4" />
        </Button>
      </DrawerTrigger>
      <DrawerContent
        side="left"
        showHandle={false}
        showClose={false}
        className={cn(
          "inset-y-2 left-2 h-auto w-72 max-w-[calc(100vw-1rem)] rounded-xl border p-0",
          "data-[state=open]:slide-in-from-left-[calc(100%+0.5rem)] data-[state=closed]:slide-out-to-left-[calc(100%+0.5rem)]",
          contentClassName,
        )}
      >
        <DrawerTitle className="sr-only">{title}</DrawerTitle>
        <DrawerDescription className="sr-only">{description}</DrawerDescription>
        <SidebarShellContext.Provider value={mobileShell}>{children}</SidebarShellContext.Provider>
      </DrawerContent>
    </Drawer>
  )
}

export interface PageHeaderProps extends React.ComponentProps<"div"> {
  align?: "start" | "center"
}

export function PageHeader({ className, align = "start", ...props }: PageHeaderProps) {
  const { slots } = useLayoutContext("PageHeader")
  return (
    <div
      data-slot="page-header"
      className={slots.pageHeader({ className: cn(align === "center" && "items-center", className) })}
      {...props}
    />
  )
}

export function PageHeaderContent({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useLayoutContext("PageHeaderContent")
  return (
    <div data-slot="page-header-content" className={slots.pageHeaderContent({ className })} {...props} />
  )
}

export function PageHeaderHeading({ className, ...props }: React.ComponentProps<"h1">) {
  const { slots } = useLayoutContext("PageHeaderHeading")
  return <h1 data-slot="page-header-heading" className={slots.pageHeaderHeading({ className })} {...props} />
}

export function PageHeaderDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { slots } = useLayoutContext("PageHeaderDescription")
  return (
    <p
      data-slot="page-header-description"
      className={slots.pageHeaderDescription({ className })}
      {...props}
    />
  )
}

export interface PageSectionTitleProps extends React.ComponentProps<"h2"> {
  info?: React.ReactNode
  infoLabel?: string
  size?: "sm" | "md"
}

export function PageSectionTitle({ className, info, infoLabel = "About this section", size = "md", children, ...props }: PageSectionTitleProps) {
  const slots = layoutVariants()
  return (
    <h2
      data-slot="page-section-title"
      className={slots.pageSectionTitle({ className: cn(size === "sm" && "text-sm", className) })}
      {...props}
    >
      {children}
      {info ? (
        <Toggletip content={info}>
          <button
            type="button"
            data-slot="page-section-info"
            aria-label={infoLabel}
            className={slots.pageSectionInfo()}
          >
            <Info weight="bold" aria-hidden />
          </button>
        </Toggletip>
      ) : null}
    </h2>
  )
}

export interface PageHeaderActionsProps extends React.ComponentProps<"div"> {
  size?: ButtonSize
  stretch?: boolean
}

export function PageHeaderActions({ size = "sm", stretch = false, className, children, ...props }: PageHeaderActionsProps) {
  const { slots } = useLayoutContext("PageHeaderActions")
  return (
    <div
      data-slot="page-header-actions"
      data-control-size={size}
      className={slots.pageHeaderActions({ className: cn(stretch && "max-sm:w-full max-sm:[&>*]:flex-1", className) })}
      {...props}
    >
      <ControlSizeProvider size={size}>{children}</ControlSizeProvider>
    </div>
  )
}

export const splitLayoutVariants = tv({
  slots: {
    root: "grid min-h-svh w-full grid-cols-1 bg-background",
    pane: "relative flex flex-col",
    paneBody: "m-auto flex w-full flex-col",
    media: "relative isolate hidden overflow-hidden bg-muted lg:block",
    mediaOverlay:
      "absolute inset-0 flex flex-col justify-end gap-2 bg-black/40 p-8 text-white",
  },
  variants: {
    ratio: {
      even: { root: "lg:grid-cols-2" },
      start: { root: "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" },
      end: { root: "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" },
    },
    density: {
      compact: { pane: "px-6 py-10 sm:px-8" },
      comfortable: { pane: "px-8 py-12 sm:px-12 lg:px-16" },
    },
  },
  defaultVariants: {
    ratio: "even",
    density: "compact",
  },
})

type SplitLayoutSlots = ReturnType<typeof splitLayoutVariants>
const [SplitLayoutProvider, useSplitLayoutContext] = createContext<{
  slots: SplitLayoutSlots
}>("SplitLayout")

export interface SplitLayoutProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof splitLayoutVariants> {}

export function SplitLayout({ className, ratio, density, ...props }: SplitLayoutProps) {
  const resolved = useDensity(density)
  const slots = splitLayoutVariants({ ratio, density: resolved })
  return (
    <SplitLayoutProvider slots={slots}>
      <div data-slot="split-layout" className={slots.root({ className })} {...props} />
    </SplitLayoutProvider>
  )
}

const splitPaneTones = {
  default: "",
  muted:
    "border-t border-border bg-muted/30 [--surface:color-mix(in_oklab,var(--muted)_30%,var(--background))] lg:border-t-0 lg:border-l",
} as const

export interface SplitPaneProps extends React.ComponentProps<"div"> {
  tone?: keyof typeof splitPaneTones
}

export function SplitPane({ className, tone = "default", ...props }: SplitPaneProps) {
  const { slots } = useSplitLayoutContext("SplitPane")
  return (
    <div
      data-slot="split-pane"
      data-tone={tone === "default" ? undefined : tone}
      className={slots.pane({ className: cn(splitPaneTones[tone], className) })}
      {...props}
    />
  )
}

const splitPaneBodyWidths = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
} as const

export interface SplitPaneBodyProps extends React.ComponentProps<"div"> {
  width?: keyof typeof splitPaneBodyWidths
  gap?: LayoutGap
  align?: "center" | "start"
}

export function SplitPaneBody({ className, width = "sm", gap, align = "center", ...props }: SplitPaneBodyProps) {
  const { slots } = useSplitLayoutContext("SplitPaneBody")
  return (
    <div
      data-slot="split-pane-body"
      className={slots.paneBody({
        className: cn(
          splitPaneBodyWidths[width],
          gap !== undefined && layoutGaps[gap],
          align === "start" && "my-0",
          className,
        ),
      })}
      {...props}
    />
  )
}

export function SplitMedia({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useSplitLayoutContext("SplitMedia")
  return <div data-slot="split-media" className={slots.media({ className })} {...props} />
}

export interface SplitMediaOverlayProps extends React.ComponentProps<"div"> {
  align?: "end" | "between"
}

export function SplitMediaOverlay({ className, align = "end", ...props }: SplitMediaOverlayProps) {
  const { slots } = useSplitLayoutContext("SplitMediaOverlay")
  return (
    <div
      data-slot="split-media-overlay"
      data-align={align}
      className={slots.mediaOverlay({ className: cn(align === "between" && "justify-between", className) })}
      {...props}
    />
  )
}
