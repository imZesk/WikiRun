// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Collapsible as CollapsiblePrimitive } from "radix-ui"
import { CaretRight, FileText } from "koala-icons"

import "@/lib/disclosure"
import { createContext } from "@/lib/create-context"
import { tv } from "@/lib/tv"
import { navigateTree, useTreeExpansion } from "@/components/ui/tree/tree"
import { SidebarItem, useSidebarContext } from "./sidebar"

export const sidebarTreeVariants = tv({
  slots: {
    root: "flex flex-col gap-0.5",
    item: "flex list-none flex-col gap-0.5",
    row: [
      "group/tree-row before:hidden data-[active=true]:bg-accent aria-disabled:pointer-events-none aria-disabled:opacity-50",
      "ps-[calc(var(--sidebar-item-px)+var(--sidebar-tree-level,0)*(var(--spacing)*5+var(--sidebar-item-gap)))]",
    ],
    lead: "relative z-[1] grid size-5 shrink-0 place-items-center",
    icon: [
      "col-start-1 row-start-1 grid size-5 place-items-center text-base leading-none",
      "[&_svg]:size-5 [&_svg]:shrink-0",
      "transition-opacity duration-fast ease-out motion-reduce:transition-none",
    ],
    caret: [
      "relative col-start-1 row-start-1 grid size-5 cursor-pointer place-items-center rounded-sm text-muted-foreground",
      "opacity-0 transition-[opacity,color,background-color] duration-fast ease-out motion-reduce:transition-none",
      "group-hover/tree-row:opacity-100 group-focus-visible/tree-row:opacity-100 pointer-coarse:opacity-100",
      "hover:bg-foreground/8 hover:text-foreground",
      "after:absolute after:-inset-1.5 after:content-['']",
    ],
    caretIcon: "size-3.5 caret-turn group-data-[expanded=true]/tree-row:rotate-90",
    label: "min-w-0 flex-1 truncate text-start",
    link: "absolute inset-0 rounded-[inherit] outline-none",
    actions: [
      "relative z-[1] -my-0.5 -me-1 -ms-3 grid grid-cols-[0fr] opacity-0",
      "transition-opacity duration-fast ease-out motion-reduce:transition-none",
      "group-hover/tree-row:-ms-2 group-hover/tree-row:grid-cols-[1fr] group-hover/tree-row:opacity-100",
      "group-has-focus-visible/tree-row:-ms-2 group-has-focus-visible/tree-row:grid-cols-[1fr] group-has-focus-visible/tree-row:opacity-100",
      "group-focus-visible/tree-row:-ms-2 group-focus-visible/tree-row:grid-cols-[1fr] group-focus-visible/tree-row:opacity-100",
      "has-[[data-state=open]]:-ms-2 has-[[data-state=open]]:grid-cols-[1fr] has-[[data-state=open]]:opacity-100",
      "pointer-coarse:-ms-2 pointer-coarse:grid-cols-[1fr] pointer-coarse:opacity-100",
    ],
    actionsInner: [
      "flex min-w-0 items-center gap-1 overflow-hidden",
      "group-hover/tree-row:overflow-visible group-has-focus-visible/tree-row:overflow-visible group-focus-visible/tree-row:overflow-visible",
      "group-has-[[data-state=open]]/tree-row:overflow-visible pointer-coarse:overflow-visible",
    ],
    group: [
      "flex flex-col gap-0.5",
      "data-[state=open]:animate-disclosure-open data-[state=closed]:animate-disclosure-close motion-reduce:animate-none",
    ],
  },
  variants: {
    density: {
      comfortable: {},
      compact: {},
    },
    branch: {
      true: {
        icon: "group-hover/tree-row:opacity-0 group-focus-visible/tree-row:opacity-0 pointer-coarse:opacity-0",
      },
      false: {},
    },
  },
  defaultVariants: { density: "compact", branch: false },
})

type SidebarTreeSlots = ReturnType<typeof sidebarTreeVariants>

const ROW = '[data-slot="sidebar-tree-row"]'

const [SidebarTreeProvider, useSidebarTreeContext] = createContext<{
  current: string | undefined
  onNavigate: (value: string) => void
  isExpanded: (value: string) => boolean
  setExpanded: (value: string, open: boolean) => void
  linkAs: React.ElementType
  collapsed: boolean
}>("SidebarTree")

const SidebarTreeLevelContext = React.createContext(0)

function containsValue(children: React.ReactNode, target: string | undefined): boolean {
  if (target === undefined) return false
  return React.Children.toArray(children).some(
    (child) =>
      React.isValidElement<{ value?: unknown; children?: React.ReactNode }>(child) &&
      (child.props.value === target || containsValue(child.props.children, target)),
  )
}

export interface SidebarTreeProps
  extends Omit<React.ComponentProps<"ul">, "defaultValue" | "onSelect"> {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  expandedValues?: string[]
  defaultExpandedValues?: string[]
  onExpandedChange?: (values: string[]) => void
  linkAs?: React.ElementType
}

export function SidebarTree({
  className,
  value,
  defaultValue,
  onValueChange,
  expandedValues,
  defaultExpandedValues,
  onExpandedChange,
  linkAs = "a",
  children,
  ...props
}: SidebarTreeProps) {
  const { density, collapsed } = useSidebarContext("SidebarTree")
  const slots = sidebarTreeVariants({ density })

  const [currentState, setCurrentState] = React.useState(defaultValue)
  const isControlled = value !== undefined
  const current = isControlled ? value : currentState
  const onNavigate = (next: string) => {
    if (!isControlled) setCurrentState(next)
    if (next !== current) onValueChange?.(next)
  }

  const { isExpanded, setExpanded } = useTreeExpansion({
    expandedValues,
    defaultExpandedValues,
    onExpandedChange,
  })

  const onKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    props.onKeyDown?.(event)
    if (event.defaultPrevented || !(event.target as Element).matches(ROW)) return
    navigateTree(event, ROW, setExpanded)
  }

  return (
    <SidebarTreeProvider
      current={current}
      onNavigate={onNavigate}
      isExpanded={isExpanded}
      setExpanded={setExpanded}
      linkAs={linkAs}
      collapsed={collapsed}
    >
      {collapsed ? (
        <ul
          data-slot="sidebar-tree"
          data-collapsed
          className={slots.root({ className: ["items-center", className] })}
          {...props}
        >
          {children}
        </ul>
      ) : (
        <ul
          role="tree"
          data-slot="sidebar-tree"
          className={slots.root({ className })}
          {...props}
          onKeyDown={onKeyDown}
        >
          {children}
        </ul>
      )}
    </SidebarTreeProvider>
  )
}

export interface SidebarTreeItemProps
  extends Omit<React.ComponentProps<"div">, "children" | "onSelect"> {
  value: string
  label: React.ReactNode
  icon?: React.ReactNode
  href?: string
  actions?: React.ReactNode
  disabled?: boolean
  children?: React.ReactNode
}

export function SidebarTreeItem({
  className,
  value,
  label,
  icon,
  href,
  actions,
  disabled = false,
  children,
  ...props
}: SidebarTreeItemProps) {
  const { slots: sidebarSlots, density } = useSidebarContext("SidebarTreeItem")
  const { current, onNavigate, isExpanded, setExpanded, linkAs: Link, collapsed } =
    useSidebarTreeContext("SidebarTreeItem")
  const level = React.useContext(SidebarTreeLevelContext)

  const isBranch = React.Children.toArray(children).length > 0
  const slots: SidebarTreeSlots = sidebarTreeVariants({ density, branch: isBranch })
  const glyph = icon ?? <FileText weight="bold" />

  if (collapsed) {
    if (level > 0) return null
    const lit = current === value || containsValue(children, current)
    const lead = (
      <span
        data-slot="sidebar-tree-icon"
        aria-hidden
        className={sidebarTreeVariants({ density }).icon()}
      >
        {glyph}
      </span>
    )
    return (
      <li data-slot="sidebar-tree-item" className="list-none">
        {href ? (
          <SidebarItem asChild active={lit} label={typeof label === "string" ? label : undefined}>
            <Link href={href} onClick={() => onNavigate(value)}>
              {lead}
              {label}
            </Link>
          </SidebarItem>
        ) : (
          <SidebarItem
            active={lit}
            disabled={disabled}
            label={typeof label === "string" ? label : undefined}
            onClick={() => onNavigate(value)}
          >
            {lead}
            {label}
          </SidebarItem>
        )}
      </li>
    )
  }

  const expanded = isBranch && isExpanded(value)
  const active = current === value

  const onRowClick = () => {
    if (!disabled) onNavigate(value)
  }

  const onRowKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    props.onKeyDown?.(event)
    if (event.target !== event.currentTarget || disabled) return
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    const link = event.currentTarget.querySelector<HTMLElement>('[data-slot="sidebar-tree-link"]')
    if (link) link.click()
    else onNavigate(value)
  }

  const onCaretClick = (event: React.MouseEvent<HTMLSpanElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    setExpanded(value, !expanded)
    event.currentTarget.closest<HTMLElement>(ROW)?.focus()
  }

  const stop = (event: React.SyntheticEvent) => event.stopPropagation()

  const row = (
    <div
      role="treeitem"
      data-slot="sidebar-tree-row"
      data-value={value}
      data-level={level}
      data-branch={isBranch ? "true" : "false"}
      data-expanded={expanded ? "true" : "false"}
      data-active={active || undefined}
      aria-level={level + 1}
      aria-expanded={isBranch ? expanded : undefined}
      aria-current={active ? "page" : undefined}
      aria-selected={active}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      className={sidebarSlots.item({ className: slots.row({ className }) })}
      style={{ "--sidebar-tree-level": level } as React.CSSProperties}
      {...props}
      onClick={(event) => {
        props.onClick?.(event)
        onRowClick()
      }}
      onKeyDown={onRowKeyDown}
    >
      {href ? (
        <Link
          href={href}
          data-slot="sidebar-tree-link"
          tabIndex={-1}
          aria-hidden
          className={slots.link()}
        />
      ) : null}
      <span data-slot="sidebar-tree-lead" className={slots.lead()}>
        <span data-slot="sidebar-tree-icon" aria-hidden className={slots.icon()}>
          {glyph}
        </span>
        {isBranch ? (
          <span
            data-slot="sidebar-tree-caret"
            aria-hidden
            className={slots.caret()}
            onClick={onCaretClick}
          >
            <CaretRight weight="bold" className={slots.caretIcon()} />
          </span>
        ) : null}
      </span>
      <span data-slot="sidebar-tree-label" className={slots.label()}>
        {label}
      </span>
      {actions ? (
        <span
          data-slot="sidebar-tree-actions"
          className={slots.actions()}
          onClick={stop}
          onKeyDown={stop}
        >
          <span className={slots.actionsInner()}>{actions}</span>
        </span>
      ) : null}
    </div>
  )

  if (!isBranch) {
    return (
      <li role="none" data-slot="sidebar-tree-item" className={slots.item()}>
        {row}
      </li>
    )
  }

  return (
    <CollapsiblePrimitive.Root
      asChild
      open={expanded}
      onOpenChange={(open) => !disabled && setExpanded(value, open)}
    >
      <li role="none" data-slot="sidebar-tree-item" className={slots.item()}>
        {row}
        <CollapsiblePrimitive.Content asChild>
          <ul role="group" data-slot="sidebar-tree-group" className={slots.group()}>
            <SidebarTreeLevelContext.Provider value={level + 1}>
              {children}
            </SidebarTreeLevelContext.Provider>
          </ul>
        </CollapsiblePrimitive.Content>
      </li>
    </CollapsiblePrimitive.Root>
  )
}
