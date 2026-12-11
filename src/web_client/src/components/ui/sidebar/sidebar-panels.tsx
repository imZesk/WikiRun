// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { createContext } from "@/lib/create-context"
import { useDensity, type Density } from "@/lib/density"
import { tv } from "@/lib/tv"
import {
  Sidebar,
  SidebarHeader,
  SidebarItem,
  type SidebarItemProps,
  type SidebarProps,
} from "./sidebar"
import { useControllableState } from "@/lib/controllable"

export const sidebarPanelsVariants = tv({
  slots: {
    root: "flex h-full max-w-full shrink-0 max-sm:min-w-0 max-sm:shrink",
    list: [
      "flex flex-col gap-0.5 self-stretch in-data-[layout=stacked]:gap-1",
      // An icon-only rail glyph takes the control step (16px), not the labelled row's 20px.
      "in-data-[collapsed=true]:[&_[data-slot=sidebar-item]>svg]:size-4",
    ],
    column: "flex h-full shrink-0 justify-end overflow-hidden max-sm:min-w-0 max-sm:shrink",
    panel: "h-full w-60 shrink-0 max-sm:w-full",
    header: "flex-row items-center gap-1 p-1",
    title: "min-w-0 flex-1 truncate text-base/10 font-semibold text-foreground",
  },
  variants: {
    density: {
      comfortable: { title: "px-5" },
      compact: { title: "px-3.5" },
    },
    shown: {
      true: { column: "visible w-60" },
      false: { column: "invisible w-0" },
    },
    animate: {
      true: {
        column: "transition-[width,visibility] duration-base ease-drawer motion-reduce:transition-none",
      },
      false: {},
    },
  },
  defaultVariants: {
    density: "compact",
    shown: false,
    animate: true,
  },
})

const [SidebarPanelsProvider, useSidebarPanelsContext] = createContext<{
  baseId: string
  value: string | undefined
  open: boolean
  animate: boolean
  collapseOnReselect: boolean
  select: (value: string) => void
  setOpen: (open: boolean) => void
}>("SidebarPanels")

const [SidebarPanelProvider, useSidebarPanelContext] = createContext<{ density: Density }>(
  "SidebarPanel",
)

const slug = (value: string) => value.replace(/[^\w-]/g, "-")
const triggerId = (baseId: string, value: string) => `${baseId}-tab-${slug(value)}`
const panelId = (baseId: string, value: string) => `${baseId}-panel-${slug(value)}`

export interface SidebarPanelsProps extends Omit<React.ComponentProps<"div">, "defaultValue"> {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  collapseOnReselect?: boolean
}

export function SidebarPanels({
  value: valueProp,
  defaultValue,
  onValueChange,
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  collapseOnReselect = true,
  className,
  ...props
}: SidebarPanelsProps) {
  const baseId = React.useId()
  const [value, setValue] = useControllableState<string | undefined>({
    value: valueProp,
    defaultValue,
    onChange: onValueChange as ((next: string | undefined) => void) | undefined,
  })
  const [open, setOpen] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange })

  const [prev, setPrev] = React.useState({ value, open })
  const [animate, setAnimate] = React.useState(true)
  if (prev.value !== value || prev.open !== open) {
    setAnimate(!(prev.value !== value && prev.open && open))
    setPrev({ value, open })
  }

  const select = React.useCallback(
    (next: string) => {
      if (next === value) {
        if (!open) setOpen(true)
        else if (collapseOnReselect) setOpen(false)
        return
      }
      setValue(next)
      if (!open) setOpen(true)
    },
    [value, open, collapseOnReselect, setValue, setOpen],
  )

  return (
    <SidebarPanelsProvider
      baseId={baseId}
      value={value}
      open={open}
      animate={animate}
      collapseOnReselect={collapseOnReselect}
      select={select}
      setOpen={setOpen}
    >
      <div
        data-slot="sidebar-panels"
        data-state={open ? "open" : "closed"}
        className={sidebarPanelsVariants().root({ className })}
        {...props}
      />
    </SidebarPanelsProvider>
  )
}

export function useSidebarPanels() {
  const { value, open, select, setOpen } = useSidebarPanelsContext("useSidebarPanels")
  return { value, open, select, setOpen, toggle: () => setOpen(!open) }
}

const TAB = '[role="tab"]:not(:disabled):not([aria-disabled="true"])'

export function SidebarPanelsList({ className, onKeyDown, ...props }: React.ComponentProps<"div">) {
  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(TAB))
    const current = tabs.indexOf(document.activeElement as HTMLElement)
    if (current === -1) return
    const last = tabs.length - 1
    const next =
      event.key === "ArrowDown" ? (current === last ? 0 : current + 1)
      : event.key === "ArrowUp" ? (current === 0 ? last : current - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : -1
    if (next === -1) return
    event.preventDefault()
    tabs[next].focus()
  }

  return (
    <div
      role="tablist"
      aria-orientation="vertical"
      data-slot="sidebar-panels-list"
      className={sidebarPanelsVariants().list({ className })}
      onKeyDown={handleKeyDown}
      {...props}
    />
  )
}

export interface SidebarPanelsTriggerProps extends Omit<SidebarItemProps, "active" | "value"> {
  value: string
}

export function SidebarPanelsTrigger({ value, onClick, ...props }: SidebarPanelsTriggerProps) {
  const ctx = useSidebarPanelsContext("SidebarPanelsTrigger")
  const selected = ctx.value === value
  const lit = selected && ctx.open
  return (
    <SidebarItem
      role="tab"
      id={triggerId(ctx.baseId, value)}
      aria-controls={panelId(ctx.baseId, value)}
      aria-selected={selected}
      aria-expanded={lit}
      data-active={lit || undefined}
      data-state={lit ? "open" : "closed"}
      tabIndex={selected || ctx.value === undefined ? 0 : -1}
      {...props}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event)
        if (!event.defaultPrevented) ctx.select(value)
      }}
    />
  )
}

export interface SidebarPanelProps extends Omit<SidebarProps, "collapsed" | "layout"> {
  value: string
}

export function SidebarPanel({ value, className, density, ...props }: SidebarPanelProps) {
  const ctx = useSidebarPanelsContext("SidebarPanel")
  const resolved = useDensity(density)
  const shown = ctx.open && ctx.value === value
  const slots = sidebarPanelsVariants({ shown, animate: ctx.animate })
  return (
    <SidebarPanelProvider density={resolved}>
      <div
        role="tabpanel"
        id={panelId(ctx.baseId, value)}
        aria-labelledby={triggerId(ctx.baseId, value)}
        data-slot="sidebar-panel"
        data-state={shown ? "open" : "closed"}
        inert={!shown}
        className={slots.column()}
      >
        <Sidebar density={resolved} className={slots.panel({ className })} {...props} />
      </div>
    </SidebarPanelProvider>
  )
}

export function SidebarPanelHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <SidebarHeader
      className={sidebarPanelsVariants().header({ className })}
      {...props}
    />
  )
}

export function SidebarPanelTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const { density } = useSidebarPanelContext("SidebarPanelTitle")
  return (
    <h2
      data-slot="sidebar-panel-title"
      className={sidebarPanelsVariants({ density }).title({ className })}
      {...props}
    />
  )
}
