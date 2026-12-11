// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { AnimatedNumber } from "@/components/ui/animated-number"
import { Badge } from "@/components/ui/badge"
import {
  Tabs,
  TabsList,
  TabsTrigger,
  type TabsProps,
  type TabsTriggerProps,
} from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

interface DataTableTabsContextValue {
  value: string | undefined
}

const DataTableTabsContext = React.createContext<DataTableTabsContextValue | null>(null)

export function useDataTableTabs() {
  return React.useContext(DataTableTabsContext)
}

export type DataTableTabsProps = Omit<TabsProps, "variant" | "orientation">

export function DataTableTabs({
  value,
  defaultValue,
  onValueChange,
  className,
  ...props
}: DataTableTabsProps) {
  const [ownValue, setOwnValue] = React.useState(defaultValue)
  const active = value ?? ownValue
  const context = React.useMemo(() => ({ value: active }), [active])

  return (
    <DataTableTabsContext.Provider value={context}>
      <Tabs
        variant="folder"
        value={active}
        onValueChange={(next) => {
          setOwnValue(next)
          onValueChange?.(next)
        }}
        className={cn("gap-4", className)}
        {...props}
      />
    </DataTableTabsContext.Provider>
  )
}

export function DataTableTabsList({ className, ...props }: React.ComponentProps<typeof TabsList>) {
  return <TabsList className={cn("w-full", className)} {...props} />
}

export interface DataTableTabProps extends TabsTriggerProps {
  count?: number
}

export function DataTableTab({ count, children, static: isStatic = true, ...props }: DataTableTabProps) {
  return (
    <TabsTrigger static={isStatic} {...props}>
      {children}
      {count != null && (
        <Badge variant="secondary" size="sm" className="tabular-nums">
          <AnimatedNumber value={count} />
        </Badge>
      )}
    </TabsTrigger>
  )
}
