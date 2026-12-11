// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Check, Funnel as FunnelSimple, X } from "koala-icons"
import type { Column, Table } from "@tanstack/react-table"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover"

export interface DataTableFilterOption {
  label: string
  value: string
  icon?: React.ReactNode
}

export interface DataTableFilterField {
  columnId: string
  title: string
  options: DataTableFilterOption[]
}

export interface DataTableFacetedFilterProps<TData> {
  column?: Column<TData, unknown>
  title: string
  options: DataTableFilterOption[]
  value?: string[]
  onValueChange?: (value: string[]) => void
  counts?: Record<string, number>
}

export function DataTableFacetedFilter<TData>({
  column,
  title,
  options,
  value,
  onValueChange,
  counts,
}: DataTableFacetedFilterProps<TData>) {
  const facets = column?.getFacetedUniqueValues()
  const selected = new Set(value ?? (column?.getFilterValue() as string[] | undefined) ?? [])

  function commit(next: string[]) {
    if (onValueChange) onValueChange(next)
    else column?.setFilterValue(next.length ? next : undefined)
  }

  function toggle(option: string) {
    const next = new Set(selected)
    if (next.has(option)) next.delete(option)
    else next.add(option)
    commit(Array.from(next))
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="border-dashed">
          <FunnelSimple weight="bold" />
          {title}
          {selected.size > 0 && (
            <>
              <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />
              {selected.size <= 2 ? (
                options
                  .filter((option) => selected.has(option.value))
                  .map((option) => (
                    <Badge key={option.value} variant="secondary" size="sm" pill>
                      {option.label}
                    </Badge>
                  ))
              ) : (
                <Badge variant="secondary" size="sm" pill className="tabular-nums">
                  {selected.size} selected
                </Badge>
              )}
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" density="compact" className="w-56 p-1">
        <div role="listbox" aria-multiselectable className="flex flex-col">
          {options.map((option) => {
            const isSelected = selected.has(option.value)
            const count = counts ? counts[option.value] : facets?.get(option.value)
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => toggle(option.value)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none",
                  "transition-colors duration-fast ease-out hover:bg-accent hover:text-accent-foreground",
                  "focus-visible:bg-accent focus-visible:text-accent-foreground",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-[calc(var(--radius-sm)*0.8)] border transition-colors duration-fast ease-out",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input",
                  )}
                >
                  {isSelected && <Check weight="bold" className="size-3" />}
                </span>
                {option.icon && (
                  <span className="flex shrink-0 items-center text-muted-foreground [&>svg]:size-5">
                    {option.icon}
                  </span>
                )}
                <span className="truncate">{option.label}</span>
                {count != null && (
                  <span className="ml-auto pl-2 text-xs text-muted-foreground tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        {selected.size > 0 && (
          <>
            <div role="separator" className="my-1 h-px bg-border" />
            <button
              type="button"
              onClick={() => commit([])}
              className={cn(
                "flex w-full cursor-pointer items-center justify-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none",
                "transition-colors duration-fast ease-out hover:bg-accent hover:text-accent-foreground",
                "focus-visible:bg-accent focus-visible:text-accent-foreground",
              )}
            >
              Clear filter
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

interface ActiveChip {
  key: string
  columnId: string
  value: string
  title: string
  label: string
}

interface RenderedChip extends ActiveChip {
  exiting: boolean
}

function reconcileChips(prev: RenderedChip[], chips: ActiveChip[]): RenderedChip[] {
  const live = new Map(chips.map((c) => [c.key, c]))
  const seen = new Set<string>()
  const next: RenderedChip[] = []
  for (const old of prev) {
    seen.add(old.key)
    const liveChip = live.get(old.key)
    next.push(liveChip ? { ...liveChip, exiting: false } : { ...old, exiting: true })
  }
  for (const c of chips) {
    if (!seen.has(c.key)) next.push({ ...c, exiting: false })
  }
  return next
}

export function DataTableActiveFilters<TData>({
  table,
  filters,
}: {
  table: Table<TData>
  filters: DataTableFilterField[]
}) {
  const { columnFilters, globalFilter } = table.getState()
  const filterSig = JSON.stringify(columnFilters)

  const chips = React.useMemo<ActiveChip[]>(() => {
    return filters.flatMap((field) => {
      const values = (table.getColumn(field.columnId)?.getFilterValue() as string[]) ?? []
      return values.map((value) => ({
        key: `${field.columnId}:${value}`,
        columnId: field.columnId,
        value,
        title: field.title,
        label: field.options.find((o) => o.value === value)?.label ?? value,
      }))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSig, filters])

  const [rendered, setRendered] = React.useState<RenderedChip[]>(() =>
    chips.map((c) => ({ ...c, exiting: false })),
  )
  const [prevSig, setPrevSig] = React.useState(filterSig)
  if (filterSig !== prevSig) {
    setPrevSig(filterSig)
    setRendered((prev) => reconcileChips(prev, chips))
  }

  function finalizeExit(key: string) {
    setRendered((prev) => prev.filter((c) => c.key !== key))
  }

  const hasGlobalFilter = typeof globalFilter === "string" && globalFilter.trim().length > 0
  const hasActive = rendered.some((c) => !c.exiting)

  if (rendered.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rendered.map((chip) => (
        <Badge
          key={chip.key}
          variant="secondary"
          size="md"
          pill
          className={cn(
            "duration-fast ease-out",
            chip.exiting
              ? "pointer-events-none animate-out fade-out-0 zoom-out-95 fill-mode-forwards"
              : "animate-in fade-in-0 zoom-in-95",
          )}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && chip.exiting) finalizeExit(chip.key)
          }}
          onRemove={
            chip.exiting
              ? undefined
              : () => {
                  const column = table.getColumn(chip.columnId)
                  const values = (column?.getFilterValue() as string[]) ?? []
                  const next = values.filter((v) => v !== chip.value)
                  column?.setFilterValue(next.length ? next : undefined)
                }
          }
          removeLabel={`Remove ${chip.title} ${chip.label} filter`}
        >
          <span className="text-muted-foreground">{chip.title}:</span>
          <span className="font-medium">{chip.label}</span>
        </Badge>
      ))}
      {hasActive && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            table.resetColumnFilters()
            if (hasGlobalFilter) table.setGlobalFilter("")
          }}
          className="animate-in fade-in-0 text-muted-foreground duration-fast ease-out"
        >
          <X weight="bold" />
          Reset
        </Button>
      )}
    </div>
  )
}
