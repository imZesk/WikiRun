"use client"

import * as React from "react"

/** Where a key takes the highlight in a list. `null` when the key is not a list key. */
export type ListMove = "next" | "previous" | "first" | "last" | "page-down" | "page-up"

const MOVES: Record<string, ListMove> = {
  ArrowDown: "next",
  ArrowUp: "previous",
  Home: "first",
  End: "last",
  PageDown: "page-down",
  PageUp: "page-up",
}

export interface ListMoveOptions {
  /** Arrow keys wrap from the last row to the first and back. Home, End and paging never wrap. */
  loop?: boolean
  /** Rows a PageUp / PageDown jumps. */
  pageSize?: number
}

type KeyInput = Pick<KeyboardEvent, "key" | "isComposing" | "keyCode" | "altKey" | "metaKey">

/** True while an IME is composing a word. Safari reports it only as keyCode 229. */
export function isComposing(event: Pick<KeyboardEvent, "isComposing" | "keyCode">) {
  return event.isComposing || event.keyCode === 229
}

/**
 * The move a key asks for, or `null`. Cmd+arrow jumps to the ends, as in macOS lists. Keys typed
 * while an IME is composing are never list keys.
 */
export function listMoveFor(event: KeyInput): ListMove | null {
  if (isComposing(event) || event.altKey) return null
  if (event.metaKey && event.key === "ArrowDown") return "last"
  if (event.metaKey && event.key === "ArrowUp") return "first"
  return MOVES[event.key] ?? null
}

/**
 * The index a move lands on, for `count` rows with `current` highlighted (-1 for none).
 * From no highlight, "next" lands on the first row and "previous" on the last.
 */
export function moveIndex(current: number, count: number, move: ListMove, options: ListMoveOptions = {}) {
  const { loop = true, pageSize = 10 } = options
  if (count === 0) return -1
  const last = count - 1
  switch (move) {
    case "first":
      return 0
    case "last":
      return last
    case "page-down":
      return current < 0 ? Math.min(pageSize - 1, last) : Math.min(current + pageSize, last)
    case "page-up":
      return current < 0 ? 0 : Math.max(current - pageSize, 0)
    case "next":
      if (current < 0) return 0
      return current < last ? current + 1 : loop ? 0 : last
    case "previous":
      if (current < 0) return last
      return current > 0 ? current - 1 : loop ? last : 0
  }
}

/** True for the Enter that picks the highlighted row: not while an IME is composing a word. */
export function isPickKey(event: Pick<KeyboardEvent, "key" | "isComposing" | "keyCode">) {
  return event.key === "Enter" && !isComposing(event)
}

/** Where `el` sits inside `container`, in the container's scroll coordinates. */
export function offsetWithin(el: HTMLElement, container: HTMLElement) {
  let top = 0
  let left = 0
  let node: HTMLElement | null = el
  while (node && node !== container) {
    top += node.offsetTop
    left += node.offsetLeft
    node = node.offsetParent as HTMLElement | null
  }
  if (node) return { top, left }
  // The container is not positioned, so it is not on the row's offset chain: measure both from
  // the page and subtract. Offsets, not client rects, so a scale animation on an ancestor (a menu
  // opening) does not skew the result.
  let containerTop = container.clientTop
  let containerLeft = container.clientLeft
  for (let n: HTMLElement | null = container; n; n = n.offsetParent as HTMLElement | null) {
    containerTop += n.offsetTop
    containerLeft += n.offsetLeft
  }
  return { top: top - containerTop, left: left - containerLeft }
}

/** Scrolls `list` the least it can to show `el`, honouring the list's scroll-padding. */
export function scrollIntoList(list: HTMLElement, el: HTMLElement) {
  if (list.scrollHeight <= list.clientHeight) return
  const style = getComputedStyle(list)
  const padTop = parseFloat(style.scrollPaddingTop) || 0
  const padBottom = parseFloat(style.scrollPaddingBottom) || 0
  const { top } = offsetWithin(el, list)
  const bottom = top + el.offsetHeight
  if (top - padTop < list.scrollTop) list.scrollTop = top - padTop
  else if (bottom + padBottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom + padBottom - list.clientHeight
}

export interface UseActiveDescendantOptions {
  /** Holds the rows. Rows are found in it on every move, so filtering needs no bookkeeping. */
  listRef: React.RefObject<HTMLElement | null>
  /** Keeps focus while the highlight moves, and carries `aria-activedescendant`. A ref, or a lookup. */
  inputRef: React.RefObject<HTMLElement | null> | (() => HTMLElement | null)
  /** Selector for every row. Rows with `data-disabled` or `hidden` are skipped. */
  item: string
  loop?: boolean
  /** The element that scrolls to show a row, when it is not `listRef` (lists split into groups). */
  scrollContainer?: (row: HTMLElement) => HTMLElement | null
  /** Runs after the highlight moves: extra ARIA, a sliding highlight. `instant` skips animation. */
  onActiveChange?: (active: HTMLElement | null, details: { instant: boolean }) => void
}

export interface SetActiveOptions {
  /** Jump without animating, for a highlight placed by filtering rather than by the person. */
  instant?: boolean
  /** Scroll the row into view. Off for pointer moves: the row is already under the pointer. */
  scroll?: boolean
}

/**
 * A highlight that moves through rows while focus stays in an input: the combobox / listbox
 * pattern with `aria-activedescendant`. The active row carries `data-active`; style it from CSS.
 * The DOM is the source of truth, so a highlight move never re-renders the list.
 */
export function useActiveDescendant({
  listRef,
  inputRef,
  item,
  loop = true,
  scrollContainer,
  onActiveChange,
}: UseActiveDescendantOptions) {
  const latest = React.useRef({ onActiveChange, scrollContainer })
  React.useLayoutEffect(() => {
    latest.current = { onActiveChange, scrollContainer }
  })

  const enabled = `${item}:not([data-disabled]):not([hidden])`

  const getItems = React.useCallback(
    () => Array.from(listRef.current?.querySelectorAll<HTMLElement>(enabled) ?? []),
    [listRef, enabled],
  )

  const getActive = React.useCallback(
    () => listRef.current?.querySelector<HTMLElement>(`${item}[data-active]`) ?? null,
    [listRef, item],
  )

  const setActive = React.useCallback(
    (el: HTMLElement | null, options: SetActiveOptions = {}) => {
      const { instant = false, scroll = true } = options
      const list = listRef.current
      if (!list) return
      if (el && !instant && el.hasAttribute("data-active")) return
      list.querySelectorAll(`${item}[data-active]`).forEach((row) => row.removeAttribute("data-active"))
      const input = typeof inputRef === "function" ? inputRef() : inputRef.current
      if (el) {
        el.setAttribute("data-active", "true")
        input?.setAttribute("aria-activedescendant", el.id)
        if (scroll) scrollIntoList(latest.current.scrollContainer?.(el) ?? list, el)
      } else {
        input?.removeAttribute("aria-activedescendant")
      }
      latest.current.onActiveChange?.(el, { instant })
    },
    [listRef, inputRef, item],
  )

  const move = React.useCallback(
    (to: ListMove) => {
      const items = getItems()
      const active = getActive()
      const next = moveIndex(active ? items.indexOf(active) : -1, items.length, to, { loop })
      setActive(items[next] ?? null)
    },
    [getItems, getActive, setActive, loop],
  )

  /**
   * Handles the list keys (arrows, Home/End, PageUp/PageDown, Enter on the active row) and
   * returns true when it did. Call it from the input's onKeyDown after the component's own keys.
   */
  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent) => {
      if (isPickKey(event.nativeEvent)) {
        const active = getActive()
        if (!active) return false
        event.preventDefault()
        active.click()
        return true
      }
      const to = listMoveFor(event.nativeEvent)
      if (!to || getItems().length === 0) return false
      event.preventDefault()
      move(to)
      return true
    },
    [getActive, getItems, move],
  )

  /**
   * For each row's onPointerMove: the pointer lights the row it moves over, without scrolling.
   * A finger never does: on touch, sliding past a row is scrolling, not choosing.
   */
  const highlightOnPointer = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType === "touch") return
      const row = event.currentTarget
      if (row.hasAttribute("data-disabled") || row.hasAttribute("data-active")) return
      setActive(row, { scroll: false })
    },
    [setActive],
  )

  return { getItems, getActive, setActive, move, handleKeyDown, highlightOnPointer }
}

export type ActiveDescendant = ReturnType<typeof useActiveDescendant>
