// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Collapsible as CollapsiblePrimitive } from "radix-ui"
import { CaretRight } from "koala-icons"

import "@/lib/disclosure"
import { createContext } from "@/lib/create-context"
import { tv, type VariantProps } from "@/lib/tv"

export const treeVariants = tv({
  slots: {
    root: "flex w-full flex-col gap-0.5 text-sm text-foreground [--tree-indent:calc(var(--spacing)*5.5)] has-[[data-slot=tree-icon]]:[--tree-indent:calc(var(--spacing)*6.5)]",
    item: "group/item flex list-none flex-col gap-0.5",
    group:
      "relative flex flex-col gap-0.5 data-[state=open]:animate-disclosure-open data-[state=closed]:animate-disclosure-close",
    guide:
      "before:pointer-events-none before:absolute before:inset-y-0 before:z-[1] before:w-px before:bg-border before:content-[''] before:start-[calc(var(--tree-level,0)*var(--tree-indent)+var(--spacing)*4-0.5px)]",
    row: [
      "group/row relative flex w-full cursor-pointer select-none items-center gap-1.5 rounded-md py-1.5 pe-2 text-start outline-none",
      "ps-[calc(var(--tree-level,0)*var(--tree-indent)+var(--spacing)*2)]",
      "transition-colors duration-fast ease-out",
      "hover:bg-accent hover:text-accent-foreground",
      "focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      "data-[selected=true]:bg-accent data-[selected=true]:font-medium data-[selected=true]:text-accent-foreground",
      "data-[dragging=true]:opacity-50",
      "data-[drop=inside]:bg-foreground/5",
      "aria-disabled:pointer-events-none aria-disabled:opacity-50",
    ],
    caret: "flex size-4 shrink-0 items-center justify-center text-muted-foreground",
    caretIcon:
      "size-3.5 caret-turn group-data-[expanded=true]/row:rotate-90",
    icon: "flex size-5 shrink-0 items-center justify-center text-muted-foreground [&_svg:not([class*='size-'])]:size-5",
    label: "min-w-0 flex-1 truncate",
    actions: "ms-auto flex shrink-0 items-center gap-1 ps-2 tabular-nums text-muted-foreground",
    // A row-tall slot that opens where the drag will land; closed, its negative margin cancels the item gap.
    dropSlot: [
      "pointer-events-none grid grid-rows-[0fr] transition-[grid-template-rows,margin] duration-base ease-out motion-reduce:transition-none",
      "data-[open=true]:grid-rows-[1fr]",
      "data-[open=false]:data-[edge=before]:-mb-0.5 data-[open=false]:data-[edge=after]:-mt-0.5",
    ],
    footprint: [
      "min-h-0 overflow-hidden",
      "after:block after:h-(--tree-slot-h) after:rounded-md after:bg-foreground/5 after:content-['']",
      "after:ms-[calc(var(--tree-level,0)*var(--tree-indent))]",
    ],
  },
})

type TreeSlots = ReturnType<typeof treeVariants>

export type TreeDropPosition = "before" | "after" | "inside"

export interface TreeMoveEvent {
  value: string
  target: string
  position: TreeDropPosition
}

type DropTarget = { value: string; position: TreeDropPosition } | null

/** A visible row as it sat when the drag began, relative to the tree's top. */
type DragRow = { value: string; top: number; bottom: number; level: number; el: HTMLElement; blocked: boolean }

interface TreeContextValue {
  slots: TreeSlots
  guides: boolean
  selectedValue: string | undefined
  onSelect: (value: string) => void
  isExpanded: (value: string) => boolean
  setExpanded: (value: string, open: boolean) => void
  dragEnabled: boolean
  dragging: string | null
  dropTarget: DropTarget
  slotHeight: number
  onDragStartItem: (value: string, row: HTMLElement) => void
  endDrag: () => void
}

const [TreeProvider, useTreeContext] = createContext<TreeContextValue>("Tree")

const TreeLevelContext = React.createContext(0)
const useTreeLevel = () => React.useContext(TreeLevelContext)

const escapeValue = (value: string) =>
  typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value

export function useTreeExpansion({
  expandedValues,
  defaultExpandedValues,
  onExpandedChange,
}: {
  expandedValues?: string[]
  defaultExpandedValues?: string[]
  onExpandedChange?: (values: string[]) => void
}) {
  const [expandedState, setExpandedState] = React.useState<Set<string>>(
    () => new Set(defaultExpandedValues),
  )
  const isControlled = expandedValues !== undefined
  const current = isControlled ? new Set(expandedValues) : expandedState
  const isExpanded = (value: string) => current.has(value)
  const setExpanded = (value: string, open: boolean) => {
    const next = new Set(current)
    if (open) next.add(value)
    else next.delete(value)
    if (!isControlled) setExpandedState(next)
    onExpandedChange?.([...next])
  }
  return { isExpanded, setExpanded }
}

export function navigateTree(
  event: React.KeyboardEvent<HTMLElement>,
  rowSelector: string,
  setExpanded: (value: string, open: boolean) => void,
) {
  const NAV = ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"]
  if (!NAV.includes(event.key)) return

  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(`${rowSelector}:not([aria-disabled="true"])`),
  )
  if (rows.length === 0) return

  const active = document.activeElement as HTMLElement | null
  const index = active ? rows.indexOf(active) : -1
  const current = index >= 0 ? rows[index] : null
  const focusAt = (i: number) => rows[Math.max(0, Math.min(i, rows.length - 1))]?.focus()

  switch (event.key) {
    case "ArrowDown":
      event.preventDefault()
      focusAt(index + 1)
      break
    case "ArrowUp":
      event.preventDefault()
      focusAt(index - 1)
      break
    case "Home":
      event.preventDefault()
      focusAt(0)
      break
    case "End":
      event.preventDefault()
      focusAt(rows.length - 1)
      break
    case "ArrowRight":
      event.preventDefault()
      if (!current || current.dataset.branch !== "true") break
      if (current.dataset.expanded !== "true") setExpanded(current.dataset.value ?? "", true)
      else focusAt(index + 1)
      break
    case "ArrowLeft": {
      event.preventDefault()
      if (!current) break
      if (current.dataset.branch === "true" && current.dataset.expanded === "true") {
        setExpanded(current.dataset.value ?? "", false)
        break
      }
      const level = Number(current.dataset.level)
      for (let i = index - 1; i >= 0; i--) {
        if (Number(rows[i].dataset.level) === level - 1) {
          rows[i].focus()
          break
        }
      }
      break
    }
  }
}

export type TreeProps = Omit<React.ComponentProps<"ul">, "onSelect"> &
  VariantProps<typeof treeVariants> & {
    value?: string
    defaultValue?: string
    onValueChange?: (value: string) => void
    expandedValues?: string[]
    defaultExpandedValues?: string[]
    onExpandedChange?: (values: string[]) => void
    guides?: boolean
    onMove?: (move: TreeMoveEvent) => void
  }

export function Tree({
  className,
  value,
  defaultValue,
  onValueChange,
  expandedValues,
  defaultExpandedValues,
  onExpandedChange,
  guides = true,
  onMove,
  children,
  ...props
}: TreeProps) {
  const slots = treeVariants()

  const [selectedState, setSelectedState] = React.useState(defaultValue)
  const isSelectionControlled = value !== undefined
  const selectedValue = isSelectionControlled ? value : selectedState
  const onSelect = (next: string) => {
    if (!isSelectionControlled) setSelectedState(next)
    if (next !== selectedValue) onValueChange?.(next)
  }

  const { isExpanded, setExpanded } = useTreeExpansion({
    expandedValues,
    defaultExpandedValues,
    onExpandedChange,
  })

  const dragEnabled = onMove !== undefined
  const [dragging, setDragging] = React.useState<string | null>(null)
  const [dropTarget, setDropTargetState] = React.useState<DropTarget>(null)
  const [slotHeight, setSlotHeight] = React.useState(0)
  const rowsRef = React.useRef<DragRow[]>([])

  const setDropTarget = (next: DropTarget) => {
    if (next?.value !== dropTarget?.value || next?.position !== dropTarget?.position) {
      setDropTargetState(next)
    }
  }
  const endDrag = () => {
    rowsRef.current = []
    setDragging(null)
    setDropTargetState(null)
  }

  // Rows are measured once, at drag start: the open slot moves rows under the pointer, so
  // hit-testing against where they sat keeps the target from flipping back and forth.
  const onDragStartItem = (dragged: string, row: HTMLElement) => {
    const root = row.closest<HTMLElement>('[data-slot="tree"]')
    if (!root) return
    const draggedItem = row.closest('[data-slot="tree-item"]')
    const rootTop = root.getBoundingClientRect().top
    rowsRef.current = Array.from(
      root.querySelectorAll<HTMLElement>('[data-slot="tree-row"]'),
    ).flatMap((el) => {
      const rect = el.getBoundingClientRect()
      if (rect.height === 0) return []
      return [
        {
          value: el.dataset.value ?? "",
          top: rect.top - rootTop,
          bottom: rect.bottom - rootTop,
          level: Number(el.dataset.level),
          el,
          blocked: draggedItem?.contains(el) ?? false,
        },
      ]
    })
    setSlotHeight(row.getBoundingClientRect().height)
    setDragging(dragged)
  }

  /** The landing spot under `clientY`; `undefined` in the hairline between two rows. */
  const resolveTarget = (clientY: number, root: HTMLElement): DropTarget | undefined => {
    const rows = rowsRef.current
    if (rows.length === 0) return null
    const y = clientY - root.getBoundingClientRect().top
    const last = rows.length - 1
    const index =
      y < rows[0].top ? 0 : y >= rows[last].bottom ? last : rows.findIndex((r) => y >= r.top && y < r.bottom)
    if (index < 0) return undefined
    const row = rows[index]
    if (row.blocked) return null
    const ratio = (y - row.top) / (row.bottom - row.top)
    const isBranch = row.el.dataset.branch === "true"
    const edge = ratio < (isBranch ? 0.25 : 0.5) ? "before" : ratio > (isBranch ? 0.75 : 0.5) ? "after" : "inside"
    let target: { value: string; position: TreeDropPosition } = { value: row.value, position: edge }
    // The low edge of an open branch lands above its first child, right under the row.
    const next = rows[index + 1]
    if (edge === "after" && row.el.dataset.expanded === "true" && next && next.level > row.level) {
      target = { value: next.value, position: "before" }
    } else if (edge === "after") {
      // One slot per gap: "after a node" becomes "before its next sibling" when there is one.
      const sibling = row.el.closest('[data-slot="tree-item"]')?.nextElementSibling
      const siblingValue = sibling?.querySelector<HTMLElement>(':scope > [data-slot="tree-row"]')?.dataset.value
      if (siblingValue !== undefined) target = { value: siblingValue, position: "before" }
    }
    // Right before the dragged node is where it already sits.
    return target.value === dragging ? null : target
  }

  const handleDragOver = (event: React.DragEvent<HTMLUListElement>) => {
    if (!dragging) return
    const target = resolveTarget(event.clientY, event.currentTarget)
    if (target === undefined) {
      if (dropTarget) event.preventDefault()
      return
    }
    setDropTarget(target)
    if (!target) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
  }

  const handleDrop = (event: React.DragEvent<HTMLUListElement>) => {
    if (!dragging) return
    event.preventDefault()
    if (dropTarget) onMove?.({ value: dragging, target: dropTarget.value, position: dropTarget.position })
    endDrag()
  }

  const handleDragLeave = (event: React.DragEvent<HTMLUListElement>) => {
    if (dragging && !event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const root = event.currentTarget

    if (onMove && event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const active = document.activeElement as HTMLElement | null
      if (!active?.matches('[data-slot="tree-row"]')) return
      event.preventDefault()
      const item = active.closest('[data-slot="tree-item"]')
      const sibling =
        event.key === "ArrowUp" ? item?.previousElementSibling : item?.nextElementSibling
      if (sibling?.getAttribute("data-slot") !== "tree-item") return
      const target = sibling.querySelector<HTMLElement>('[data-slot="tree-row"]')?.dataset.value
      const moved = active.dataset.value
      if (!target || !moved) return
      onMove({ value: moved, target, position: event.key === "ArrowUp" ? "before" : "after" })
      requestAnimationFrame(() =>
        root
          .querySelector<HTMLElement>(`[data-slot="tree-row"][data-value="${escapeValue(moved)}"]`)
          ?.focus(),
      )
      return
    }

    navigateTree(event, '[data-slot="tree-row"]', setExpanded)
  }

  return (
    <TreeProvider
      slots={slots}
      guides={guides}
      selectedValue={selectedValue}
      onSelect={onSelect}
      isExpanded={isExpanded}
      setExpanded={setExpanded}
      dragEnabled={dragEnabled}
      dragging={dragging}
      dropTarget={dropTarget}
      slotHeight={slotHeight}
      onDragStartItem={onDragStartItem}
      endDrag={endDrag}
    >
      <ul
        role="tree"
        data-slot="tree"
        className={slots.root({ className })}
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onDragLeave={handleDragLeave}
        {...props}
      >
        {children}
      </ul>
    </TreeProvider>
  )
}

export type TreeItemProps = Omit<React.ComponentProps<"li">, "onSelect"> & {
  value: string
  label?: React.ReactNode
  icon?: React.ReactNode
  expandedIcon?: React.ReactNode
  actions?: React.ReactNode
  disabled?: boolean
  children?: React.ReactNode
}

export function TreeItem({
  className,
  value,
  label,
  icon,
  expandedIcon,
  actions,
  disabled,
  children,
  ...props
}: TreeItemProps) {
  const {
    slots,
    guides,
    selectedValue,
    onSelect,
    isExpanded,
    setExpanded,
    dragEnabled,
    dragging,
    dropTarget,
    slotHeight,
    onDragStartItem,
    endDrag,
  } = useTreeContext("TreeItem")
  const level = useTreeLevel()

  const isBranch = React.Children.toArray(children).length > 0
  const expanded = isBranch && isExpanded(value)
  const selected = selectedValue === value
  const drop = dropTarget?.value === value ? dropTarget.position : null
  const draggable = dragEnabled && !disabled

  const activate = () => {
    if (disabled) return
    onSelect(value)
    if (isBranch) setExpanded(value, !expanded)
  }

  const onRowKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      activate()
    }
  }

  const onDragStart = (event: React.DragEvent<HTMLDivElement>) => {
    if (!draggable) return
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", value)
    onDragStartItem(value, event.currentTarget)
  }

  // The footprint: neighbours step aside to open a row-tall slot where the node will land.
  const slot = (edge: "before" | "after") =>
    dragging !== null && (
      <div
        aria-hidden
        data-slot="tree-drop-slot"
        data-edge={edge}
        data-open={drop === edge ? "true" : "false"}
        className={slots.dropSlot()}
        style={{ "--tree-level": level, "--tree-slot-h": `${slotHeight}px` } as React.CSSProperties}
      >
        <div className={slots.footprint()} />
      </div>
    )

  const row = (
    <div
      role="treeitem"
      data-slot="tree-row"
      data-value={value}
      data-level={level}
      data-branch={isBranch ? "true" : "false"}
      data-expanded={expanded ? "true" : "false"}
      data-selected={selected ? "true" : "false"}
      data-dragging={dragging === value ? "true" : undefined}
      data-drop={drop ?? undefined}
      aria-level={level + 1}
      aria-selected={selected}
      aria-expanded={isBranch ? expanded : undefined}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      draggable={draggable || undefined}
      className={slots.row()}
      style={{ "--tree-level": level } as React.CSSProperties}
      onClick={activate}
      onKeyDown={onRowKeyDown}
      onDragStart={onDragStart}
      onDragEnd={endDrag}
    >
      <span data-slot="tree-caret" aria-hidden className={slots.caret()}>
        {isBranch && <CaretRight weight="bold" className={slots.caretIcon()} />}
      </span>
      {(expanded ? (expandedIcon ?? icon) : icon) && (
        <span data-slot="tree-icon" className={slots.icon()}>
          {expanded ? (expandedIcon ?? icon) : icon}
        </span>
      )}
      <span data-slot="tree-label" className={slots.label()}>
        {label}
      </span>
      {actions && (
        <span data-slot="tree-actions" className={slots.actions()}>
          {actions}
        </span>
      )}
    </div>
  )

  if (!isBranch) {
    return (
      <li role="none" data-slot="tree-item" className={slots.item({ className })} {...props}>
        {slot("before")}
        {row}
        {slot("after")}
      </li>
    )
  }

  return (
    <CollapsiblePrimitive.Root
      asChild
      open={expanded}
      onOpenChange={(open) => !disabled && setExpanded(value, open)}
    >
      <li role="none" data-slot="tree-item" className={slots.item({ className })} {...props}>
        {slot("before")}
        {row}
        <CollapsiblePrimitive.Content asChild>
          <ul
            role="group"
            data-slot="tree-group"
            className={slots.group({ className: guides ? slots.guide() : undefined })}
            style={{ "--tree-level": level } as React.CSSProperties}
          >
            <TreeLevelContext.Provider value={level + 1}>{children}</TreeLevelContext.Provider>
          </ul>
        </CollapsiblePrimitive.Content>
        {slot("after")}
      </li>
    </CollapsiblePrimitive.Root>
  )
}
