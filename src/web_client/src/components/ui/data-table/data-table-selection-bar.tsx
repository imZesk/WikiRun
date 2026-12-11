// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { X } from "koala-icons"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

export interface DataTableSelectionBarProps extends React.ComponentProps<"div"> {
  count: React.ReactNode
  onClear: () => void
  children?: React.ReactNode
}

export function DataTableSelectionBar({
  count,
  onClear,
  children,
  className,
  ...props
}: DataTableSelectionBarProps) {
  return (
    <div
      data-slot="data-table-selection-bar"
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center"
      {...props}
    >
      <div
        className={cn(
          "dark pointer-events-auto flex items-center gap-1.5 rounded-lg bg-popover py-1 pl-4 pr-1 text-sm text-popover-foreground shadow-lg ring-1 ring-inset ring-border",
          "animate-in fade-in-0 slide-in-from-bottom-2 zoom-in-95 duration-base ease-out",
          className,
        )}
      >
        <span className="whitespace-nowrap ps-0.5">
          <span className="font-semibold tabular-nums">{count}</span>{" "}
          <span className="text-muted-foreground">selected</span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          iconOnly
          onClick={onClear}
          aria-label="Clear selection"
          className="text-muted-foreground"
        >
          <X weight="bold" />
        </Button>
        {children != null && (
          <>
            <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
            <div className="flex items-center gap-1 [&>[data-variant=ghost]+[data-variant=ghost]]:-ml-0.5">{children}</div>
          </>
        )}
      </div>
    </div>
  )
}
