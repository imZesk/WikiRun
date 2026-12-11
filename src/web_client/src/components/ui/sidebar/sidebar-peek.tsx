// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { PushPin, PushPinSlash } from "koala-icons"

import { createContext } from "@/lib/create-context"
import { duration, prefersReducedMotion } from "@/lib/motion"
import { tv } from "@/lib/tv"
import { Button, type ButtonProps } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { SidebarShellContext } from "./sidebar"
import { SidebarToggleIcon } from "./sidebar-toggle-icon"
import { useControllableState } from "@/lib/controllable"

export const sidebarPeekVariants = tv({
  slots: {
    root: [
      "relative shrink-0 self-stretch",
      "transition-[width] duration-base ease-out motion-reduce:transition-none",
    ],
    zone: "absolute inset-y-0 left-0 z-20 w-2",
    panel: "absolute left-0 z-30 flex overflow-hidden motion-reduce:transition-none",
  },
  variants: {
    mode: {
      expand: {
        root: "w-12",
        panel: "inset-y-0 w-12 transition-[width,box-shadow] duration-base ease-out",
      },
      offcanvas: {
        root: "w-0",
        panel: [
          "w-64 bg-card [--surface:var(--card)] [&>[data-slot=sidebar]]:w-full",
          "transition-[translate,opacity,visibility,top,bottom,left,border-radius,box-shadow] duration-base ease-drawer",
        ],
      },
    },
    state: {
      rest: {},
      peek: {},
      // Expand only: the peek on its way back to the rail, still laid out wide while the width closes.
      closing: {},
      pinned: { root: "w-64" },
    },
  },
  compoundVariants: [
    {
      mode: "expand",
      state: ["rest", "peek", "closing"],
      class: {
        panel: [
          "[&_[data-slot=sidebar-group]]:self-stretch [&_[data-slot=sidebar-item]]:mx-0 [&_[data-slot=sidebar-item]]:justify-start",
          "[&>[data-slot=sidebar]]:[--sidebar-item-gap:--spacing(4)] [&>[data-slot=sidebar]]:[--sidebar-item-px:--spacing(2.5)]",
          "[&_[data-slot=sidebar-item]]:gap-(--sidebar-item-gap) [&_[data-slot=sidebar-item]]:px-(--sidebar-item-px) [&_[data-slot=sidebar-item]]:whitespace-nowrap",
          "[&_[data-slot=sidebar-switcher]]:mx-0 [&_[data-slot=sidebar-switcher]]:self-start",
          "[&_[data-slot=sidebar-switcher]]:justify-start [&_[data-slot=sidebar-switcher]]:gap-2 [&_[data-slot=sidebar-switcher]]:px-2",
          // The header's actions sit on the icon column, as a row, so the peek only adds to their right.
          "[&_[data-slot=sidebar-actions]]:ms-1 [&_[data-slot=sidebar-actions]]:flex-row [&_[data-slot=sidebar-actions]]:gap-0.5",
        ],
      },
    },
    {
      mode: "expand",
      state: "rest",
      class: { panel: "[&>[data-slot=sidebar]]:w-12 [&_[data-slot=sidebar-peek-toggle]]:hidden" },
    },
    {
      mode: "expand",
      state: ["peek", "closing"],
      class: {
        panel: [
          // Laid out at its open width from the first frame: the panel's width reveals it, nothing reflows.
          "bg-card [--surface:var(--card)] [&>[data-slot=sidebar]]:w-64 [&>[data-slot=sidebar]]:max-w-none [&>[data-slot=sidebar]]:shrink-0",
          "after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border after:content-['']",
          "[&_[data-slot=sidebar-item]]:w-full",
          "[&_[data-slot=sidebar-item]]:after:left-0 [&_[data-slot=sidebar-item]]:after:w-full [&_[data-slot=sidebar-item]]:after:translate-x-0",
          "[&_[data-slot=sidebar-switcher]]:w-full!",
          "[&_[data-slot=sidebar-switcher-text]]:flex [&_[data-slot=sidebar-switcher-caret]]:block",
        ],
      },
    },
    { mode: "expand", state: "peek", class: { panel: "w-64 shadow-lg" } },
    { mode: "expand", state: "pinned", class: { panel: "w-64 [&>[data-slot=sidebar]]:w-64" } },
    {
      mode: "offcanvas",
      state: ["rest", "peek"],
      class: {
        panel:
          "inset-y-2 left-2 rounded-xl border border-border shadow-lg [&>[data-slot=sidebar]]:border-r-0",
      },
    },
    {
      mode: "offcanvas",
      state: "rest",
      class: {
        panel: "invisible translate-x-[calc(-100%_-_1rem)] opacity-0 motion-reduce:translate-x-0",
      },
    },
    { mode: "offcanvas", state: "pinned", class: { panel: "inset-y-0" } },
  ],
  defaultVariants: {
    mode: "expand",
    state: "rest",
  },
})

const OPEN_POPUP = '[aria-haspopup][aria-expanded="true"]'

type PeekSlots = ReturnType<typeof sidebarPeekVariants>
type PeekMode = "expand" | "offcanvas"
type HoverHandlers = {
  onPointerEnter: React.PointerEventHandler<HTMLElement>
  onPointerLeave: React.PointerEventHandler<HTMLElement>
}

const [SidebarPeekProvider, useSidebarPeekContext] = createContext<{
  mode: PeekMode
  open: boolean
  pinned: boolean
  panelId: string
  panelRef: React.RefObject<HTMLDivElement | null>
  hover: HoverHandlers
  setOpen: (open: boolean) => void
  togglePinned: (source: "panel" | "trigger") => void
  focusOpen: (event: React.FocusEvent) => void
  focusClose: (event: React.FocusEvent) => void
}>("SidebarPeek")

export interface SidebarPeekProps {
  mode?: PeekMode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  pinned?: boolean
  defaultPinned?: boolean
  onPinnedChange?: (pinned: boolean) => void
  openDelay?: number
  closeDelay?: number
  children?: React.ReactNode
}

export function SidebarPeek({
  mode = "expand",
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  pinned: pinnedProp,
  defaultPinned = false,
  onPinnedChange,
  openDelay = duration.fast,
  closeDelay,
  children,
}: SidebarPeekProps) {
  const [open, setOpenState] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange })
  const [pinned, setPinnedState] = useControllableState({
    value: pinnedProp,
    defaultValue: defaultPinned,
    onChange: onPinnedChange,
  })
  const graceDelay = closeDelay ?? (mode === "offcanvas" ? duration.base : duration.fast)
  const panelId = React.useId()
  const panelRef = React.useRef<HTMLDivElement>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hovering = React.useRef(false)
  const suppressFocus = React.useRef(false)
  const peeking = open && !pinned

  const clear = React.useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
  }, [])

  const held = React.useCallback(() => {
    if (hovering.current) return true
    const panel = panelRef.current
    if (!panel) return false
    const active = document.activeElement
    if (active && panel.contains(active) && active.matches(":focus-visible")) return true
    return panel.querySelector(OPEN_POPUP) !== null
  }, [])

  const requestOpen = React.useCallback(
    (delay: number) => {
      clear()
      if (pinned || open) return
      if (delay <= 0) setOpenState(true)
      else timer.current = setTimeout(() => setOpenState(true), delay)
    },
    [clear, pinned, open, setOpenState],
  )

  const requestClose = React.useCallback(
    (delay: number) => {
      clear()
      if (pinned || !open) return
      timer.current = setTimeout(() => {
        timer.current = undefined
        if (!held()) setOpenState(false)
      }, delay)
    },
    [clear, pinned, open, held, setOpenState],
  )

  const hover = React.useMemo<HoverHandlers>(
    () => ({
      onPointerEnter(event) {
        if (event.pointerType === "touch") return
        hovering.current = true
        if (open) clear()
        else if (event.buttons === 0) requestOpen(openDelay)
      },
      onPointerLeave(event) {
        if (event.pointerType === "touch") return
        hovering.current = false
        if (open) requestClose(graceDelay)
        else clear()
      },
    }),
    [open, clear, requestOpen, requestClose, openDelay, graceDelay],
  )

  const focusOpen = React.useCallback(
    (event: React.FocusEvent) => {
      if (suppressFocus.current || pinned || open) return
      if ((event.target as HTMLElement).matches(":focus-visible")) requestOpen(0)
    },
    [pinned, open, requestOpen],
  )

  const focusClose = React.useCallback(
    (event: React.FocusEvent) => {
      const next = event.relatedTarget as Node | null
      const panel = panelRef.current
      if (next && panel?.contains(next)) return
      suppressFocus.current = false
      requestClose(0)
    },
    [requestClose],
  )

  const togglePinned = React.useCallback(
    (source: "panel" | "trigger") => {
      clear()
      if (!pinned) {
        setPinnedState(true)
        setOpenState(false)
        return
      }
      setPinnedState(false)
      setOpenState(source === "panel" && hovering.current)
    },
    [clear, pinned, setPinnedState, setOpenState],
  )

  React.useEffect(() => {
    if (!peeking) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return
      clear()
      const panel = panelRef.current
      const hadFocus = !!panel && panel.contains(document.activeElement)
      setOpenState(false)
      if (!hadFocus) return
      if (mode === "expand") {
        suppressFocus.current = true
      } else {
        const trigger = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(panelId)}"]`)
        if (trigger) trigger.focus()
        else (document.activeElement as HTMLElement | null)?.blur()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [peeking, clear, setOpenState, mode, panelId])

  React.useEffect(() => {
    const panel = panelRef.current
    if (!peeking || !panel) return
    const observer = new MutationObserver((records) => {
      const popupClosed = records.some(
        (record) => record.target instanceof Element && record.target.matches("[aria-haspopup]"),
      )
      if (!popupClosed || panel.querySelector(OPEN_POPUP)) return
      if (!panel.matches(":hover")) hovering.current = false
      requestClose(graceDelay)
    })
    observer.observe(panel, { subtree: true, attributes: true, attributeFilter: ["aria-expanded"] })
    return () => observer.disconnect()
  }, [peeking, requestClose, graceDelay])

  React.useEffect(() => clear, [clear])

  return (
    <SidebarPeekProvider
      mode={mode}
      open={open}
      pinned={pinned}
      panelId={panelId}
      panelRef={panelRef}
      hover={hover}
      setOpen={setOpenState}
      togglePinned={togglePinned}
      focusOpen={focusOpen}
      focusClose={focusClose}
    >
      {children}
    </SidebarPeekProvider>
  )
}

export function useSidebarPeek() {
  const { mode, open, setOpen, pinned, togglePinned } = useSidebarPeekContext("useSidebarPeek")
  const toggle = React.useCallback(() => togglePinned("trigger"), [togglePinned])
  return { mode, open, setOpen, pinned, togglePinned: toggle }
}

export function SidebarPeekPanel({ className, children, ...props }: React.ComponentProps<"div">) {
  const ctx = useSidebarPeekContext("SidebarPeekPanel")
  const { mode, open, pinned, panelId, panelRef, hover, focusOpen, focusClose } = ctx
  const state = pinned ? "pinned" : open ? "peek" : "rest"
  const peeking = mode === "expand" && state === "peek"
  // An expand peek closes the way it opened: wide layout held while the width runs back to the rail.
  const [closing, setClosing] = React.useState(false)
  const [wasPeeking, setWasPeeking] = React.useState(peeking)
  if (peeking !== wasPeeking) {
    setWasPeeking(peeking)
    setClosing(state === "rest" && !prefersReducedMotion())
  }
  React.useEffect(() => {
    if (!closing) return
    const fallback = setTimeout(() => setClosing(false), duration.base + duration.fast)
    return () => clearTimeout(fallback)
  }, [closing])
  const slots: PeekSlots = sidebarPeekVariants({ mode, state: closing ? "closing" : state })
  const parent = React.useContext(SidebarShellContext)
  const iconRail = mode === "expand" && !pinned
  const shell = React.useMemo(
    () => ({ ...parent, collapsed: iconRail, labels: iconRail }),
    [parent, iconRail],
  )
  return (
    <div
      data-slot="sidebar-peek"
      data-mode={mode}
      data-state={state}
      className={slots.root({ className })}
      {...props}
    >
      {mode === "offcanvas" && !pinned ? (
        <div data-slot="sidebar-peek-zone" aria-hidden className={slots.zone()} {...hover} />
      ) : null}
      <div
        ref={panelRef}
        id={panelId}
        data-slot="sidebar-peek-panel"
        data-state={state}
        className={slots.panel()}
        onTransitionEnd={(event) => {
          if (closing && event.target === event.currentTarget && event.propertyName === "width") setClosing(false)
        }}
        {...(pinned ? null : hover)}
        onFocus={focusOpen}
        onBlur={focusClose}
      >
        <SidebarShellContext.Provider value={shell}>{children}</SidebarShellContext.Provider>
      </div>
    </div>
  )
}

export type SidebarPeekPinProps = Omit<ButtonProps, "children" | "iconOnly">

export function SidebarPeekPin({ onClick, ...props }: SidebarPeekPinProps) {
  const { pinned, togglePinned } = useSidebarPeekContext("SidebarPeekPin")
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      iconOnly
      static
      aria-label={pinned ? "Unpin sidebar" : "Pin sidebar"}
      aria-pressed={pinned}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) togglePinned("panel")
      }}
      {...props}
    >
      {pinned ? <PushPinSlash weight="bold" /> : <PushPin weight="bold" />}
    </Button>
  )
}

export type SidebarPeekToggleProps = Omit<ButtonProps, "iconOnly">

// The sidebar toggle for inside the rail, beside the pin: expands a peek into the docked sidebar, and
// collapses it again once docked. No aria-controls, so Escape still returns focus to the page's trigger.
export function SidebarPeekToggle({ onClick, children, className, ...props }: SidebarPeekToggleProps) {
  const { mode, pinned, togglePinned } = useSidebarPeekContext("SidebarPeekToggle")
  const label = pinned
    ? mode === "offcanvas" ? "Hide sidebar" : "Collapse sidebar"
    : mode === "offcanvas" ? "Dock sidebar" : "Expand sidebar"
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      iconOnly
      static
      data-slot="sidebar-peek-toggle"
      aria-label={label}
      className={cn("group/sidebar-toggle", className)}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) togglePinned("panel")
      }}
      {...props}
    >
      {children ?? <SidebarToggleIcon open={pinned} />}
    </Button>
  )
}

export type SidebarPeekTriggerProps = Omit<ButtonProps, "iconOnly">

export function SidebarPeekTrigger({
  onClick,
  onFocus,
  onBlur,
  children,
  className,
  ...props
}: SidebarPeekTriggerProps) {
  const ctx = useSidebarPeekContext("SidebarPeekTrigger")
  const { open, pinned, panelId, hover, togglePinned, focusOpen, focusClose } = ctx
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      iconOnly
      static
      aria-label={pinned ? "Hide sidebar" : "Show sidebar"}
      tooltip={false}
      aria-expanded={open || pinned}
      aria-controls={panelId}
      className={cn("group/sidebar-toggle", className)}
      {...(pinned ? null : hover)}
      onFocus={(event) => {
        onFocus?.(event)
        focusOpen(event)
      }}
      onBlur={(event) => {
        onBlur?.(event)
        focusClose(event)
      }}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) togglePinned("trigger")
      }}
      {...props}
    >
      {children ?? <SidebarToggleIcon open={pinned} />}
    </Button>
  )
}
