// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Tray, MagnifyingGlass } from "koala-icons"

import {
  EmptyState,
  EmptyStateMedia,
  EmptyStateTitle,
  EmptyStateDescription,
  EmptyStateActions,
} from "@/components/ui/empty-state"

const PRESETS = {
  empty: {
    icon: <Tray weight="bold" />,
    title: "No data yet",
    description: "There's nothing here yet. New records will show up in this table.",
  },
  search: {
    icon: <MagnifyingGlass weight="bold" />,
    title: "No results found",
    description: "No records matched your search or filters. Try broadening them.",
  },
} as const

export interface DataTableEmptyProps {
  kind?: keyof typeof PRESETS
  icon?: React.ReactNode
  title?: React.ReactNode
  description?: React.ReactNode
  children?: React.ReactNode
  className?: string
}

export function DataTableEmpty({
  kind = "empty",
  icon,
  title,
  description,
  children,
  className,
}: DataTableEmptyProps) {
  const preset = PRESETS[kind]
  return (
    <EmptyState density="compact" className={className}>
      <EmptyStateMedia>{icon ?? preset.icon}</EmptyStateMedia>
      <EmptyStateTitle>{title ?? preset.title}</EmptyStateTitle>
      <EmptyStateDescription>{description ?? preset.description}</EmptyStateDescription>
      {children && <EmptyStateActions>{children}</EmptyStateActions>}
    </EmptyState>
  )
}
