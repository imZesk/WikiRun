// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { DotsSix, DotsSixVertical } from "koala-icons"

import { Tooltip } from "@/components/ui/tooltip"
import { duration, easing, prefersReducedMotion } from "@/lib/motion"
import { cn } from "@/lib/utils"

export function moveItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= items.length) return items
  const next = items.slice()
  const [moved] = next.splice(fromIndex, 1)
  if (moved === undefined) return items
  next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, moved)
  return next
}

const DRAG_THRESHOLD = 4
const AUTOSCROLL_EDGE = 56
const AUTOSCROLL_SPEED = 16

interface Measured {
  id: string
  start: number
  size: number
}

export interface ReorderState {
  id: string
  fromIndex: number
  toIndex: number
  size: number
  settling: boolean
}

export interface UseReorderOptions {
  axis: "x" | "y"
  getRoot: () => HTMLElement | null
  offsetVar: string
  getItems: () => { id: string; element: HTMLElement | null }[]
  getBounds?: () => [number, number]
  getScrollContainer?: () => HTMLElement | null
  onCommit: (fromIndex: number, toIndex: number) => void
}

interface Session {
  items: Measured[]
  index: number
  bounds: [number, number]
  root: HTMLElement
  container: HTMLElement | null
  origin: number
  scrollOrigin: number
  pointer: number
  offset: number
  toIndex: number
  pinned: number
  active: boolean
  closed: boolean
  frame: number | null
  stop: () => void
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

function restOffset(items: Measured[], from: number, to: number) {
  let offset = 0
  if (to > from) for (let i = from + 1; i <= to; i++) offset += items[i]!.size
  if (to < from) for (let i = to; i < from; i++) offset -= items[i]!.size
  return offset
}

export function reorderShift(state: ReorderState | null, index: number): number | null {
  if (!state) return null
  const { fromIndex, toIndex, size } = state
  if (index === fromIndex) return null
  if (fromIndex < toIndex && index > fromIndex && index <= toIndex) return -size
  if (toIndex < fromIndex && index >= toIndex && index < fromIndex) return size
  return 0
}

export const reorderTransition = `transform ${duration.fast}ms ${easing.out}`

export function useReorder(options: UseReorderOptions) {
  const [state, setState] = React.useState<ReorderState | null>(null)
  const session = React.useRef<Session | null>(null)
  const optionsRef = React.useRef(options)
  React.useEffect(() => {
    optionsRef.current = options
  })

  React.useEffect(() => () => session.current?.stop(), [])

  const start = (event: React.PointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0 || session.current) return
    const { axis, getItems, getBounds, getRoot, getScrollContainer, offsetVar } = optionsRef.current
    const root = getRoot()
    if (!root) return

    const scrollOf = (container: HTMLElement | null) => {
      if (container) return axis === "y" ? container.scrollTop : container.scrollLeft
      return axis === "y" ? window.scrollY : window.scrollX
    }

    const items: Measured[] = []
    for (const item of getItems()) {
      if (!item.element) return
      const rect = item.element.getBoundingClientRect()
      items.push({
        id: item.id,
        start: axis === "y" ? rect.top : rect.left,
        size: axis === "y" ? rect.height : rect.width,
      })
    }
    const index = items.findIndex((item) => item.id === id)
    const bounds = getBounds?.() ?? [0, items.length - 1]
    if (index < bounds[0] || index > bounds[1]) return

    const container = getScrollContainer?.() ?? null
    const pointer = axis === "y" ? event.clientY : event.clientX
    const s: Session = {
      items,
      index,
      bounds,
      root,
      container,
      origin: pointer,
      scrollOrigin: scrollOf(container),
      pointer,
      offset: 0,
      toIndex: index,
      pinned: 0,
      active: false,
      closed: false,
      frame: null,
      stop: () => undefined,
    }
    const publish = () => root.style.setProperty(offsetVar, `${s.offset}px`)

    const resolve = () => {
      const me = s.items[s.index]!
      const first = s.items[s.bounds[0]]!
      const last = s.items[s.bounds[1]]!
      const travel = s.pointer - s.origin + (scrollOf(s.container) - s.scrollOrigin)
      const min = first.start - me.start
      const max = last.start + last.size - (me.start + me.size)
      s.offset = clamp(travel, min, max)
      s.pinned = travel <= min ? -1 : travel >= max ? 1 : 0
      publish()

      let to = s.index
      if (s.offset > 0) {
        for (let i = s.index + 1; i <= s.bounds[1]; i++) {
          const other = s.items[i]!
          if (me.start + me.size + s.offset >= other.start + other.size / 2) to = i
        }
      } else if (s.offset < 0) {
        for (let i = s.index - 1; i >= s.bounds[0]; i--) {
          const other = s.items[i]!
          if (me.start + s.offset <= other.start + other.size / 2) to = i
        }
      }
      if (to !== s.toIndex) {
        s.toIndex = to
        setState((prev) => (prev ? { ...prev, toIndex: to } : prev))
      }
    }

    const autoscroll = () => {
      const view = s.container?.getBoundingClientRect()
      const min = view ? (axis === "y" ? view.top : view.left) : 0
      const max = view
        ? axis === "y"
          ? view.bottom
          : view.right
        : axis === "y"
          ? window.innerHeight
          : window.innerWidth
      let speed = 0
      if (s.pointer - min < AUTOSCROLL_EDGE) {
        speed = -(1 - (s.pointer - min) / AUTOSCROLL_EDGE) * AUTOSCROLL_SPEED
      } else if (max - s.pointer < AUTOSCROLL_EDGE) {
        speed = (1 - (max - s.pointer) / AUTOSCROLL_EDGE) * AUTOSCROLL_SPEED
      }
      if (!speed || Math.sign(speed) === s.pinned) return
      if (s.container) {
        if (axis === "y") s.container.scrollTop += speed
        else s.container.scrollLeft += speed
      } else {
        window.scrollBy(axis === "y" ? 0 : speed, axis === "y" ? speed : 0)
      }
    }

    const tick = () => {
      if (s.closed) return
      autoscroll()
      resolve()
      s.frame = requestAnimationFrame(tick)
    }

    const detach = () => {
      s.closed = true
      if (s.frame != null) cancelAnimationFrame(s.frame)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
    const clear = () => {
      root.style.removeProperty(offsetVar)
      session.current = null
      setState(null)
    }
    s.stop = () => {
      detach()
      clear()
    }

    function onMove(moveEvent: PointerEvent) {
      if (s.closed) return
      s.pointer = axis === "y" ? moveEvent.clientY : moveEvent.clientX
      if (!s.active) {
        if (Math.abs(s.pointer - s.origin) < DRAG_THRESHOLD) return
        s.active = true
        document.body.style.cursor = "grabbing"
        document.body.style.userSelect = "none"
        setState({
          id,
          fromIndex: s.index,
          toIndex: s.index,
          size: s.items[s.index]!.size,
          settling: false,
        })
        s.frame = requestAnimationFrame(tick)
      }
      resolve()
    }

    function onUp() {
      if (s.closed) return
      if (!s.active) {
        s.stop()
        return
      }
      detach()
      const from = s.index
      const to = s.toIndex
      const commit = () => {
        clear()
        if (to !== from) optionsRef.current.onCommit(from, to)
      }
      const rest = restOffset(s.items, from, to)
      if (prefersReducedMotion() || Math.abs(rest - s.offset) < 1) {
        commit()
        return
      }
      setState((prev) => (prev ? { ...prev, settling: true } : prev))
      s.offset = rest
      publish()
      window.setTimeout(commit, duration.fast)
    }

    function onCancel() {
      s.stop()
    }

    function onKey(keyEvent: KeyboardEvent) {
      if (keyEvent.key !== "Escape") return
      keyEvent.preventDefault()
      s.stop()
    }

    session.current = s
    publish()
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey)
  }

  return { state, start }
}

export interface DataTableGripProps
  extends Omit<React.ComponentProps<"button">, "onPointerDown" | "aria-disabled"> {
  label: string
  axis: "rows" | "columns"
  locked?: React.ReactNode
  onGrab?: (event: React.PointerEvent<HTMLElement>) => void
  onNudge?: (direction: -1 | 1) => void
  dragging?: boolean
}

export function DataTableGrip({
  label,
  axis,
  locked,
  onGrab,
  onNudge,
  dragging,
  className,
  ...props
}: DataTableGripProps) {
  const Icon = axis === "rows" ? DotsSixVertical : DotsSix
  const keys: readonly string[] =
    axis === "rows" ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"]
  const isLocked = locked != null

  const grip = (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isLocked || undefined}
      aria-keyshortcuts={isLocked ? undefined : keys.join(" ")}
      data-dragging={dragging ? "true" : undefined}
      onPointerDown={isLocked ? undefined : onGrab}
      onKeyDown={(event) => {
        if (isLocked) return
        const index = keys.indexOf(event.key)
        if (index === -1) return
        event.preventDefault()
        onNudge?.(index === 0 ? -1 : 1)
      }}
      className={cn(
        "inline-flex size-7 shrink-0 touch-none items-center justify-center rounded-md",
        "text-muted-foreground/60 outline-none",
        "transition-[color,background-color,opacity] duration-fast ease-out",
        "cursor-grab hover:bg-accent hover:text-foreground active:cursor-grabbing",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
        "data-[dragging=true]:bg-accent data-[dragging=true]:text-foreground",
        "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        "aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground/60",
        className,
      )}
      {...props}
    >
      <Icon weight="bold" className="size-4" />
    </button>
  )

  return isLocked ? <Tooltip touch content={locked}>{grip}</Tooltip> : grip
}
