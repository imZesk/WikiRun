// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"
import { CheckCircle, WarningCircle } from "koala-icons"

import { cn } from "@/lib/utils"
import { createContext } from "@/lib/create-context"
import { useDensity } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import {
  FileIcon,
  FILE_ICON_TYPES,
  fileTypeFromName,
  type FileIconType,
} from "@/components/ui/file-icon"

export const fileCardVariants = tv({
  slots: {
    root: "flex items-center gap-3 rounded-xl text-card-foreground",
    glyph: "grid shrink-0 place-items-center",
    icon: "grid shrink-0 place-items-center bg-muted text-muted-foreground",
    thumbnail:
      "relative shrink-0 overflow-hidden bg-muted [&>img]:size-full [&>img]:object-cover after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge",
    content: "flex min-w-0 flex-1 flex-col gap-0.5",
    name: "truncate text-sm font-medium text-foreground",
    meta: "flex items-center gap-1.5 truncate not-has-[>svg]:block text-xs tabular-nums text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0",
    value: "shrink-0 text-xs tabular-nums text-muted-foreground",
    actions: "flex shrink-0 items-center gap-0.5",
    progress: "mt-1.5",
  },
  variants: {
    variant: {
      default: { root: "shadow-xs ring-1 ring-edge" },
      outline: { root: "shadow-none ring-1 ring-border" },
      elevated: { root: "bg-card shadow-lg ring-1 ring-edge [--surface:var(--card)]" },
      ghost: { root: "bg-transparent shadow-none" },
    },
    state: {
      idle: {},
      uploading: {},
      success: {},
      error: {
        root: "bg-destructive/5 ring-1 ring-destructive/40",
        value: "text-destructive",
      },
    },
    density: {
      compact: {
        root: "gap-3 p-3",
        glyph: "size-10",
        icon: "size-10 rounded-sm [&>svg]:size-6",
        thumbnail: "size-10 rounded-sm",
      },
      comfortable: {
        root: "gap-4 p-4",
        glyph: "size-12",
        icon: "size-12 rounded-md [&>svg]:size-7",
        thumbnail: "size-12 rounded-md",
      },
    },
    interactive: {
      true: {
        root: "cursor-pointer text-left transition duration-fast ease-out hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      },
    },
    layout: {
      row: {},
      tile: {
        root: [
          "group/tile relative aspect-square w-full items-stretch overflow-hidden gap-0 p-0",
          "ring-0",
          "after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge",
          "[transform:translateZ(0)]",
        ],
        thumbnail: [
          "absolute inset-0 size-full rounded-none bg-transparent after:hidden",
          "[&>img]:transition-[scale] [&>img]:duration-slow [&>img]:ease-out",
          "group-hover/tile:[&>img]:scale-105 motion-reduce:[&>img]:transition-none",
        ],
        actions: [
          "absolute inset-0 z-10 flex items-center justify-center gap-1 rounded-[inherit]",
          "bg-transparent backdrop-blur-none",
          "transition-[background-color,backdrop-filter] duration-base ease-out",
          "group-hover/tile:bg-black/40 group-hover/tile:backdrop-blur-xs",
          "group-focus-within/tile:bg-black/40 group-focus-within/tile:backdrop-blur-xs",
          "pointer-coarse:items-start pointer-coarse:justify-end pointer-coarse:p-1.5",
          "pointer-coarse:*:rounded-full pointer-coarse:*:bg-black/50 pointer-coarse:*:backdrop-blur-xs",
          "[--surface:oklch(0_0_0)]",
          "*:opacity-0 *:transition-opacity *:duration-base *:ease-out",
          "group-hover/tile:*:opacity-100 group-focus-within/tile:*:opacity-100 pointer-coarse:*:opacity-100",
        ],
      },
    },
  },
  compoundVariants: [
    { variant: "ghost", class: { root: "p-0" } },
    {
      variant: "ghost",
      interactive: true,
      class: { root: "-mx-2 p-2 hover:bg-muted hover:shadow-none" },
    },
    {
      layout: "tile",
      interactive: true,
      class: { root: "hover:shadow-none active:scale-100" },
    },
    {
      layout: "tile",
      state: "error",
      class: { root: "after:ring-destructive/50" },
    },
  ],
  defaultVariants: {
    layout: "row",
    variant: "default",
    state: "idle",
    density: "compact",
  },
})

type FileCardSlots = ReturnType<typeof fileCardVariants>
type FileCardState = NonNullable<VariantProps<typeof fileCardVariants>["state"]>

const [FileCardProvider, useFileCardContext] = createContext<{
  slots: FileCardSlots
  state: FileCardState
}>("FileCard")

export type FileCardType = FileIconType
export { fileTypeFromName }

export interface FileCardProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof fileCardVariants> {
  asChild?: boolean
}

export function FileCard({
  className,
  layout,
  variant,
  state,
  density,
  interactive,
  asChild = false,
  ...props
}: FileCardProps) {
  const resolvedState = state ?? "idle"
  const slots = fileCardVariants({
    layout,
    variant,
    state,
    interactive,
    density: useDensity(density),
  })
  const Comp = asChild ? Slot.Root : "div"
  return (
    <FileCardProvider slots={slots} state={resolvedState}>
      <Comp data-slot="file-card" data-state={resolvedState} className={slots.root({ className })} {...props} />
    </FileCardProvider>
  )
}

export interface FileCardIconProps extends React.ComponentProps<"div"> {
  type?: FileCardType
  label?: string
}

export function FileCardIcon({ type, label, className, children, ...props }: FileCardIconProps) {
  const { slots } = useFileCardContext("FileCardIcon")

  if (children) {
    return (
      <div data-slot="file-card-icon" aria-hidden className={slots.icon({ className })} {...props}>
        {children}
      </div>
    )
  }

  const meta = FILE_ICON_TYPES[type ?? "default"]
  return (
    <div
      data-slot="file-card-icon"
      aria-hidden
      className={slots.glyph({ className: cn(meta.tone, className) })}
      {...props}
    >
      <FileIcon type={type ?? "default"} label={label ?? meta.label} className="h-full text-inherit" />
    </div>
  )
}

export interface FileCardThumbnailProps extends React.ComponentProps<"img"> {
  alt: string
}

export function FileCardThumbnail({ className, alt, ...props }: FileCardThumbnailProps) {
  const { slots } = useFileCardContext("FileCardThumbnail")
  return (
    <div data-slot="file-card-thumbnail" className={slots.thumbnail({ className })}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt={alt} {...props} />
    </div>
  )
}

export function FileCardContent({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFileCardContext("FileCardContent")
  return <div data-slot="file-card-content" className={slots.content({ className })} {...props} />
}

export function FileCardName({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFileCardContext("FileCardName")
  return <div data-slot="file-card-name" className={slots.name({ className })} {...props} />
}

export function FileCardMeta({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFileCardContext("FileCardMeta")
  return <div data-slot="file-card-meta" className={slots.meta({ className })} {...props} />
}

export function FileCardValue({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFileCardContext("FileCardValue")
  return <div data-slot="file-card-value" className={slots.value({ className })} {...props} />
}

export function FileCardActions({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFileCardContext("FileCardActions")
  return <div data-slot="file-card-actions" className={slots.actions({ className })} {...props} />
}

export interface FileCardProgressProps extends Omit<React.ComponentProps<"div">, "children"> {
  value?: number
  label?: React.ReactNode
  hideValue?: boolean
  progressLabel?: string
}

export function FileCardProgress({
  className,
  value = 0,
  label,
  hideValue = false,
  progressLabel = "Upload progress",
  ...props
}: FileCardProgressProps) {
  const { slots, state } = useFileCardContext("FileCardProgress")

  const header = [
    label ? (
      <ProgressLabel key="label" className="truncate text-xs">
        {label}
      </ProgressLabel>
    ) : null,
    hideValue ? null : (
      <ProgressValue
        key="value"
        className={cn("text-xs", state === "error" && "text-destructive")}
      />
    ),
  ].filter(Boolean)

  return (
    <div data-slot="file-card-progress" className={slots.progress({ className })} {...props}>
      <Progress
        value={value}
        size="sm"
        tone={state === "error" ? "destructive" : "foreground"}
        aria-label={label ? undefined : progressLabel}
      >
        {header.length ? header : undefined}
      </Progress>
    </div>
  )
}

const STATUS_ICON = {
  uploading: { icon: null, tone: "text-muted-foreground" },
  success: { icon: CheckCircle, tone: "text-success" },
  error: { icon: WarningCircle, tone: "text-destructive" },
} as const

export interface FileCardStatusProps extends React.ComponentProps<"span"> {
  status?: "uploading" | "success" | "error"
  label?: string
}

export function FileCardStatus({ status, label, className, ...props }: FileCardStatusProps) {
  const { state } = useFileCardContext("FileCardStatus")
  const resolved = status ?? (state === "idle" ? undefined : state)
  if (!resolved) return null
  const { icon: Glyph, tone } = STATUS_ICON[resolved]
  const informative = label != null
  return (
    <span
      data-slot="file-card-status"
      aria-hidden={informative ? undefined : true}
      role={informative ? "img" : undefined}
      aria-label={informative ? label : undefined}
      tabIndex={informative ? 0 : undefined}
      className={cn(
        "grid place-items-center [&>svg]:size-5",
        informative &&
          "cursor-help rounded-full outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        tone,
        className,
      )}
      {...props}
    >
      {Glyph ? <Glyph weight="bold" /> : <Spinner aria-hidden />}
    </span>
  )
}
