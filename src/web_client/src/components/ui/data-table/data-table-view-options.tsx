// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import { SlidersHorizontal, Rows, SquaresFour } from "koala-icons"
import type { Column, Table } from "@tanstack/react-table"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu"

export type DataTableLayout = "rows" | "cards"

export function columnLabel<TData>(column: Column<TData, unknown>): string | undefined {
  const meta = column.columnDef.meta
  if (meta?.label) return meta.label
  const header = column.columnDef.header
  if (typeof header === "string" && header.trim() !== "") return header
  return undefined
}

export interface DataTableViewOptionsProps<TData> {
  table: Table<TData>
  layout?: DataTableLayout
  onLayoutChange?: (layout: DataTableLayout) => void
  enableLayout?: boolean
  label?: string
}

export function DataTableViewOptions<TData>({
  table,
  layout = "rows",
  onLayoutChange,
  enableLayout = false,
  label = "View options",
}: DataTableViewOptionsProps<TData>) {
  const hideableColumns = table
    .getAllColumns()
    .filter((column) => column.getCanHide() && columnLabel(column) !== undefined)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" iconOnly aria-label={label} tooltip={false}>
          <SlidersHorizontal weight="bold" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {enableLayout && (
          <>
            <DropdownMenuLabel>Layout</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={layout}
              onValueChange={(value) => onLayoutChange?.(value as DataTableLayout)}
            >
              <DropdownMenuRadioItem value="rows">
                <Rows weight="bold" />
                Rows
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="cards">
                <SquaresFour weight="bold" />
                Cards
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuLabel>Columns</DropdownMenuLabel>
        {hideableColumns.map((column) => (
          <DropdownMenuCheckboxItem
            key={column.id}
            checked={column.getIsVisible()}
            onCheckedChange={(value) => column.toggleVisibility(!!value)}
            onSelect={(event) => event.preventDefault()}
          >
            {columnLabel(column)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
