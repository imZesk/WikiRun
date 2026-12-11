// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { MagnifyingGlass } from "koala-icons"

import { cn } from "@/lib/utils"
import { tv } from "@/lib/tv"
import { useControlSize, ControlSizeProvider, type ControlSize } from "@/lib/density"
import {
  InputRoot,
  InputField,
  InputPrefix,
  InputSuffix,
  type InputFieldProps,
  type InputRootProps,
} from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"

const dataTableToolbarVariants = tv({
  slots: {
    root: [
      "flex flex-wrap items-center justify-between gap-x-3 gap-y-2",
      "max-sm:justify-start max-sm:gap-x-1.5",
      "max-sm:[&>[data-slot=data-table-toolbar-section]:last-child:not(:first-child)>:first-child]:ml-auto",
    ],
    section: [
      "flex items-center gap-1.5 max-sm:contents",
      "[&>[data-icon-only]+[data-icon-only]]:-ms-1",
    ],
  },
})

const { root: rootSlot, section: sectionSlot } = dataTableToolbarVariants()

export interface DataTableToolbarProps extends React.ComponentProps<"div"> {
  size?: ControlSize
}

export function DataTableToolbar({ size, className, ...props }: DataTableToolbarProps) {
  const resolvedSize = useControlSize(size)
  const bar = (
    <div
      data-slot="data-table-toolbar"
      data-control-size={resolvedSize}
      className={rootSlot({ className })}
      {...props}
    />
  )
  return <ControlSizeProvider size={resolvedSize}>{bar}</ControlSizeProvider>
}

export type DataTableToolbarSectionProps = React.ComponentProps<"div">

export function DataTableToolbarSection({ className, ...props }: DataTableToolbarSectionProps) {
  return (
    <div data-slot="data-table-toolbar-section" className={sectionSlot({ className })} {...props} />
  )
}

export interface DataTableSearchProps extends InputFieldProps {
  size?: InputRootProps["size"]
  rootClassName?: string
  shortcut?: React.ReactNode | false
}

export function DataTableSearch({
  size,
  rootClassName,
  shortcut = "⌘K",
  placeholder = "Search for anything",
  className,
  ...props
}: DataTableSearchProps) {
  return (
    <InputRoot size={size} className={cn("w-full sm:w-72", rootClassName)}>
      <InputPrefix>
        <MagnifyingGlass weight="bold" />
      </InputPrefix>
      <InputField type="search" placeholder={placeholder} className={className} {...props} />
      {shortcut !== false && (
        <InputSuffix>
          <Kbd size="sm">
            {shortcut}
          </Kbd>
        </InputSuffix>
      )}
    </InputRoot>
  )
}
