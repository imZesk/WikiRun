// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { ArrowClockwise, CheckCircle, Image as ImageSquare, WarningCircle, X } from "koala-icons"

import { cn } from "@/lib/utils"
import { createContext } from "@/lib/create-context"
import { useDensity } from "@/lib/density"
import { duration, prefersReducedMotion } from "@/lib/motion"
import { tv, type VariantProps } from "@/lib/tv"
import { Button, type ButtonProps } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { Spinner } from "@/components/ui/spinner"
import {
  FileCard,
  FileCardActions,
  FileCardContent,
  FileCardIcon,
  FileCardMeta,
  FileCardName,
  FileCardProgress,
  FileCardStatus,
  fileTypeFromName,
  type FileCardProps,
} from "@/components/ui/file-card"

export const fileUploadVariants = tv({
  slots: {
    root: "flex w-full flex-col gap-3",
    dropzone: [
      "group/dropzone relative flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border text-center shadow-xs outline-none",
      "transition-[border-color,background-color,box-shadow] duration-fast ease-out",
      "hover:border-muted-foreground/40 hover:bg-accent/40",
      "data-[drag=accept]:border-primary data-[drag=accept]:bg-primary/5",
      "data-[drag=reject]:border-destructive data-[drag=reject]:bg-destructive/5",
      "focus-visible:border-focus focus-visible:focus-ring",
      "has-[:focus-visible]:border-focus has-[:focus-visible]:focus-ring",
      "motion-reduce:animate-none",
      "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-60",
    ],
    icon: [
      "shrink-0 text-muted-foreground transition-[color,translate] duration-base ease-out motion-reduce:transition-none",
      "group-data-[drag=accept]/dropzone:-translate-y-1 group-data-[drag=accept]/dropzone:text-foreground",
      "group-data-[drag=reject]/dropzone:text-destructive",
    ],
    title: "grid text-balance text-base font-medium text-foreground",
    titleLayer: [
      "col-start-1 row-start-1 transition-[opacity,translate,visibility] motion-reduce:translate-y-0",
      "data-[active=true]:visible data-[active=true]:translate-y-0 data-[active=true]:opacity-100 data-[active=true]:duration-base data-[active=true]:ease-out data-[active=true]:delay-(--duration-fast)",
      "data-[active=false]:invisible data-[active=false]:opacity-0 data-[active=false]:duration-fast data-[active=false]:ease-out",
    ],
    description: "text-pretty text-sm text-muted-foreground",
    link: [
      "cursor-pointer rounded-xs text-foreground underline-offset-2 transition-colors duration-fast ease-out",
      "hover:text-foreground/80 hover:underline group-hover/dropzone:underline",
      "outline-none focus-visible:underline focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface,var(--background))]",
      "disabled:pointer-events-none",
    ],
    sources: "flex flex-wrap items-start justify-center gap-4",
    source: [
      "group/source flex cursor-pointer flex-col items-center gap-1.5 rounded-sm",
      "transition-[scale] duration-fast ease-out motion-reduce:transition-none",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface,var(--background))]",
      "disabled:pointer-events-none disabled:opacity-60",
    ],
    sourceMark: [
      "grid size-9 place-items-center rounded-md border border-border bg-background text-foreground shadow-xs [--surface:var(--background)]",
      "transition-[border-color,box-shadow] duration-fast ease-out",
      "group-hover/source:border-muted-foreground/40 group-hover/source:shadow-sm",
      "[&>svg]:size-5",
    ],
    sourceLabel: "text-sm font-medium text-muted-foreground",
    list: "flex flex-col gap-2",
    grid: "grid grid-cols-2 gap-3 sm:grid-cols-3",
    queue: "-m-1 flex flex-col",
    queueRow: [
      "grid grid-rows-[1fr] opacity-100",
      "transition-[grid-template-rows,opacity] duration-base ease-out [transition-delay:calc(var(--stagger,0)*var(--duration-fast)/3)]",
      "starting:grid-rows-[0fr] starting:opacity-0",
      "data-[leaving=true]:grid-rows-[0fr] data-[leaving=true]:opacity-0 data-[leaving=true]:[transition-delay:0s]",
      "motion-reduce:transition-none",
    ],
    queueClip: "min-h-0 overflow-hidden",
    queuePad: "p-1",
    summary: [
      "flex min-h-10 items-center gap-2 text-sm tabular-nums text-muted-foreground",
      "[&>svg]:size-4 [&>svg]:shrink-0",
    ],
    summaryText: "min-w-0 flex-1 truncate",
  },
  variants: {
    density: {
      comfortable: { dropzone: "gap-6 px-8 py-8", icon: "[&>svg]:size-10" },
      compact: { dropzone: "gap-4 px-6 py-6", icon: "[&>svg]:size-8" },
    },
  },
  defaultVariants: {
    density: "comfortable",
  },
})

type FileUploadSlots = ReturnType<typeof fileUploadVariants>

export type FileRejectionReason = "type" | "size" | "count"

export interface FileRejection {
  file: File
  reason: FileRejectionReason
}

export type FileUploadItemStatus = "uploading" | "success" | "error"

export interface FileUploadItem {
  id: string
  file: File
  name: string
  size: number
  status: FileUploadItemStatus
  progress: number
  eta?: number
  error?: string
  rejection?: FileRejectionReason
  failures: number
}

export interface FileUploadHandlers {
  onProgress: (progress: number) => void
  signal: AbortSignal
}

export type FileUploadHandler = (file: File, handlers: FileUploadHandlers) => Promise<unknown>

export interface FileUploadDrag {
  count: number
  accepted: number
  reason: Exclude<FileRejectionReason, "size"> | null
}

interface QueueEntry {
  item: FileUploadItem
  stagger: number
  leaving: boolean
}

const [FileUploadProvider, useFileUploadContext] = createContext<{
  slots: FileUploadSlots
  openFileDialog: () => void
  addFiles: (files: FileList | File[] | null) => void
  analyzeDrag: (data: DataTransfer) => FileUploadDrag | null
  disabled: boolean
  accept?: string
  maxSize?: number
  multiple: boolean
  rejectTick: number
  entries: QueueEntry[]
  retry: (id: string) => void
  remove: (id: string) => void
  clear: () => void
}>("FileUpload")

const DropzoneContext = React.createContext<{
  drag: FileUploadDrag | null
  asButton: boolean
  titleId: string
  descriptionId: string
  register: (part: "control" | "title" | "description") => () => void
} | null>(null)

const EXTENSION_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  zip: "application/zip",
  csv: "text/csv",
  txt: "text/plain",
  json: "application/json",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}

const TYPE_FAMILIES: Record<string, string> = {
  "image/": "images",
  "video/": "videos",
  "audio/": "audio",
  "text/": "text files",
}

function acceptPatterns(accept?: string) {
  return (accept ?? "")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
}

function matchesAccept(file: File, accept?: string): boolean {
  const patterns = acceptPatterns(accept)
  if (patterns.length === 0) return true
  const name = file.name.toLowerCase()
  const mime = file.type.toLowerCase()
  return patterns.some((p) => {
    if (p.startsWith(".")) return name.endsWith(p)
    if (p.endsWith("/*")) return mime.startsWith(p.slice(0, p.indexOf("/") + 1))
    return mime === p
  })
}

function mimeMayMatch(mime: string, accept?: string): boolean {
  const patterns = acceptPatterns(accept)
  if (patterns.length === 0 || !mime) return true
  const type = mime.toLowerCase()
  return patterns.some((p) => {
    if (p.startsWith(".")) {
      const known = EXTENSION_TYPES[p.slice(1)]
      return !known || known === type
    }
    if (p.endsWith("/*")) return type.startsWith(p.slice(0, p.indexOf("/") + 1))
    return type === p
  })
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** i
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

function formatLimit(bytes: number) {
  return formatBytes(bytes).replace(".0 ", " ")
}

function formatBytesOf(part: number, total: number) {
  if (!total) return formatBytes(0)
  const i = Math.min(4, Math.floor(Math.log(total) / Math.log(1024)))
  return `${(part / 1024 ** i).toFixed(i === 0 ? 0 : 1)} of ${formatBytes(total)}`
}

function formatEta(eta?: number) {
  if (eta == null) return null
  if (eta < 3) return "almost done"
  if (eta < 60) return `${Math.ceil(eta)}s left`
  return `${Math.ceil(eta / 60)} min left`
}

export function describeAccept(accept?: string, maxSize?: number): string {
  const labels: string[] = []
  for (const p of acceptPatterns(accept)) {
    const family = Object.keys(TYPE_FAMILIES).find((f) => p === `${f}*`)
    const label = family
      ? TYPE_FAMILIES[family]
      : p.startsWith(".")
        ? p.slice(1).toUpperCase()
        : (Object.entries(EXTENSION_TYPES).find(([, mime]) => mime === p)?.[0] ?? p).toUpperCase()
    if (!labels.includes(label)) labels.push(label)
  }
  const types =
    labels.length > 1 ? `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}` : labels[0]
  const size = maxSize != null ? `up to ${formatLimit(maxSize)}` : null
  const sentence = [types, size].filter(Boolean).join(", ")
  return sentence ? sentence.charAt(0).toUpperCase() + sentence.slice(1) : ""
}

function rejectionMessage(reason: FileRejectionReason, maxSize?: number) {
  if (reason === "size") return maxSize != null ? `Too large, ${formatLimit(maxSize)} max` : "Too large"
  if (reason === "type") return "This file type isn't accepted"
  return "One file at a time"
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === "string" && error) return error
  return "Upload failed"
}

export interface FileUploadProps
  extends Omit<React.ComponentProps<"div">, "onError" | "onChange">,
    VariantProps<typeof fileUploadVariants> {
  accept?: string
  multiple?: boolean
  maxSize?: number
  disabled?: boolean
  onFiles?: (files: File[]) => void
  onReject?: (rejections: FileRejection[]) => void
  onUpload?: FileUploadHandler
  onQueueChange?: (items: FileUploadItem[]) => void
}

export function FileUpload({
  className,
  density,
  accept,
  multiple = false,
  maxSize,
  disabled = false,
  onFiles,
  onReject,
  onUpload,
  onQueueChange,
  children,
  ...props
}: FileUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const slots = fileUploadVariants({ density: useDensity(density) })
  const [rejectTick, setRejectTick] = React.useState(0)
  const [entries, setEntries] = React.useState<QueueEntry[]>([])
  const [announcement, setAnnouncement] = React.useState("")
  const idRef = React.useRef(0)
  const controllers = React.useRef(new Map<string, AbortController>())
  const handlers = React.useRef({ onUpload, onQueueChange })
  const queued = onUpload != null

  React.useEffect(() => {
    handlers.current = { onUpload, onQueueChange }
  })

  const teardown = React.useRef<number | null>(null)
  React.useEffect(() => {
    if (teardown.current != null) window.clearTimeout(teardown.current)
    const running = controllers.current
    return () => {
      teardown.current = window.setTimeout(() => running.forEach((c) => c.abort()))
    }
  }, [])

  const items = React.useMemo(() => entries.map((e) => e.item), [entries])
  const notified = React.useRef<FileUploadItem[] | null>(null)
  React.useEffect(() => {
    if (notified.current === null) {
      notified.current = items
      return
    }
    if (notified.current === items) return
    notified.current = items
    handlers.current.onQueueChange?.(items)
  }, [items])

  function patch(id: string, next: Partial<FileUploadItem> | ((item: FileUploadItem) => Partial<FileUploadItem>)) {
    setEntries((prev) =>
      prev.map((e) =>
        e.item.id === id ? { ...e, item: { ...e.item, ...(typeof next === "function" ? next(e.item) : next) } } : e,
      ),
    )
  }

  function start(id: string, file: File) {
    const upload = handlers.current.onUpload
    if (!upload) return
    controllers.current.get(id)?.abort()
    const controller = new AbortController()
    controllers.current.set(id, controller)
    const startedAt = performance.now()

    function onProgress(value: number) {
      if (controller.signal.aborted) return
      const progress = Math.min(1, Math.max(0, value))
      const elapsed = (performance.now() - startedAt) / 1000
      const eta = progress > 0.05 && progress < 1 ? (elapsed * (1 - progress)) / progress : undefined
      patch(id, { progress, eta })
    }

    upload(file, { onProgress, signal: controller.signal }).then(
      () => {
        if (controller.signal.aborted) return
        controllers.current.delete(id)
        patch(id, { status: "success", progress: 1, eta: undefined })
        setAnnouncement(`${file.name} uploaded`)
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        controllers.current.delete(id)
        const message = errorMessage(error)
        patch(id, (item) => ({ status: "error", eta: undefined, error: message, failures: item.failures + 1 }))
        setAnnouncement(`${file.name} failed: ${message}`)
      },
    )
  }

  function openFileDialog() {
    if (disabled) return
    inputRef.current?.click()
  }

  function addFiles(fileList: FileList | File[] | null) {
    if (disabled || !fileList) return
    const incoming = Array.from(fileList)
    if (incoming.length === 0) return

    const accepted: File[] = []
    const rejected: FileRejection[] = []
    const ordered: { file: File; reason?: FileRejectionReason }[] = []
    for (const file of incoming) {
      let reason: FileRejectionReason | undefined
      if (!matchesAccept(file, accept)) reason = "type"
      else if (maxSize != null && file.size > maxSize) reason = "size"
      else if (!multiple && accepted.length >= 1) reason = "count"
      if (reason) rejected.push({ file, reason })
      else accepted.push(file)
      ordered.push({ file, reason })
    }

    if (queued) {
      const added: QueueEntry[] = ordered.map(({ file, reason }, index) => ({
        stagger: index,
        leaving: false,
        item: {
          id: `upload-${(idRef.current += 1)}`,
          file,
          name: file.name,
          size: file.size,
          status: reason ? "error" : "uploading",
          progress: 0,
          failures: 0,
          rejection: reason,
          error: reason ? rejectionMessage(reason, maxSize) : undefined,
        },
      }))
      setEntries((prev) => [...prev, ...added])
      for (const { item } of added) if (!item.rejection) start(item.id, item.file)
      if (rejected.length) {
        setAnnouncement(
          rejected.length === 1
            ? `${rejected[0].file.name} not added: ${rejectionMessage(rejected[0].reason, maxSize)}`
            : `${rejected.length} files not added`,
        )
      }
    }

    if (accepted.length) onFiles?.(accepted)
    if (rejected.length) onReject?.(rejected)
    if (rejected.length && !accepted.length) setRejectTick((n) => n + 1)
  }

  function analyzeDrag(data: DataTransfer): FileUploadDrag | null {
    if (!Array.from(data.types).includes("Files")) return null
    const files = Array.from(data.items).filter((item) => item.kind === "file")
    const count = files.length
    if (!multiple && count > 1) return { count, accepted: 1, reason: "count" }
    const accepted = files.filter((item) => mimeMayMatch(item.type, accept)).length
    return { count, accepted, reason: count > 0 && accepted === 0 ? "type" : null }
  }

  function retry(id: string) {
    const entry = entries.find((e) => e.item.id === id)
    if (!entry || entry.item.status !== "error" || entry.item.rejection) return
    patch(id, { status: "uploading", progress: 0, eta: undefined, error: undefined })
    start(id, entry.item.file)
  }

  function remove(id: string) {
    controllers.current.get(id)?.abort()
    controllers.current.delete(id)
    if (prefersReducedMotion()) {
      setEntries((prev) => prev.filter((e) => e.item.id !== id))
      return
    }
    setEntries((prev) => prev.map((e) => (e.item.id === id ? { ...e, leaving: true } : e)))
    window.setTimeout(() => setEntries((prev) => prev.filter((e) => e.item.id !== id)), duration.base)
  }

  function clear() {
    for (const e of entries) if (!e.leaving && e.item.status !== "uploading") remove(e.item.id)
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    addFiles(e.target.files)
    e.target.value = ""
  }

  return (
    <FileUploadProvider
      slots={slots}
      openFileDialog={openFileDialog}
      addFiles={addFiles}
      analyzeDrag={analyzeDrag}
      disabled={disabled}
      accept={accept}
      maxSize={maxSize}
      multiple={multiple}
      rejectTick={rejectTick}
      entries={entries}
      retry={retry}
      remove={remove}
      clear={clear}
    >
      <div data-slot="file-upload" data-disabled={disabled || undefined} className={slots.root({ className })} {...props}>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={handleInputChange}
        />
        {children}
        {queued && (
          <div role="status" aria-live="polite" aria-atomic className="sr-only">
            {announcement}
          </div>
        )}
      </div>
    </FileUploadProvider>
  )
}

export function useFileUpload() {
  const { entries, retry, remove, clear, openFileDialog, addFiles } = useFileUploadContext("useFileUpload")
  const items = React.useMemo(() => entries.filter((e) => !e.leaving).map((e) => e.item), [entries])
  return { items, addFiles, retry, remove, clear, openFileDialog }
}

export type FileUploadDropzoneProps = React.ComponentProps<"div">

export function FileUploadDropzone({ className, children, onKeyDown, ...props }: FileUploadDropzoneProps) {
  const { slots, openFileDialog, addFiles, analyzeDrag, disabled, rejectTick } =
    useFileUploadContext("FileUploadDropzone")
  const [drag, setDrag] = React.useState<FileUploadDrag | null>(null)
  const [parts, setParts] = React.useState({ control: 0, title: 0, description: 0 })
  const depthRef = React.useRef(0)
  const titleId = React.useId()
  const descriptionId = React.useId()
  const asButton = parts.control === 0

  const register = React.useCallback((part: "control" | "title" | "description") => {
    setParts((prev) => ({ ...prev, [part]: prev[part] + 1 }))
    return () => setParts((prev) => ({ ...prev, [part]: prev[part] - 1 }))
  }, [])

  function handleDragEnter(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    if (disabled) return
    depthRef.current += 1
    if (depthRef.current === 1) setDrag(analyzeDrag(e.dataTransfer))
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    depthRef.current -= 1
    if (depthRef.current <= 0) {
      depthRef.current = 0
      setDrag(null)
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    depthRef.current = 0
    setDrag(null)
    addFiles(e.dataTransfer.files)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(e)
    if (e.defaultPrevented || !asButton || e.target !== e.currentTarget) return
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openFileDialog()
    }
  }

  const shake = rejectTick === 0 ? undefined : rejectTick % 2 ? "animate-shake-a" : "animate-shake-b"

  return (
    <DropzoneContext.Provider value={{ drag, asButton, titleId, descriptionId, register }}>
      <div
        data-slot="file-upload-dropzone"
        data-dragging={drag ? true : undefined}
        data-drag={drag ? (drag.reason ? "reject" : "accept") : undefined}
        data-disabled={disabled || undefined}
        role={asButton ? "button" : undefined}
        tabIndex={asButton ? (disabled ? -1 : 0) : undefined}
        aria-disabled={asButton && disabled ? true : undefined}
        aria-labelledby={asButton && parts.title > 0 ? titleId : undefined}
        aria-describedby={asButton && parts.description > 0 ? descriptionId : undefined}
        className={slots.dropzone({ className: cn(shake, className) })}
        onClick={openFileDialog}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        {...props}
      >
        {children}
      </div>
    </DropzoneContext.Provider>
  )
}

function useDropzonePart(part: "control" | "title" | "description") {
  const dropzone = React.useContext(DropzoneContext)
  const register = dropzone?.register
  React.useEffect(() => register?.(part), [register, part])
  return dropzone
}

export type FileUploadIconProps = React.ComponentProps<"div">

export function FileUploadIcon({ className, children, ...props }: FileUploadIconProps) {
  const { slots } = useFileUploadContext("FileUploadIcon")
  return (
    <div data-slot="file-upload-icon" aria-hidden className={slots.icon({ className })} {...props}>
      {children ?? <ImageSquare />}
    </div>
  )
}

function defaultDragLabel(drag: FileUploadDrag) {
  if (drag.reason === "count") return "One file at a time"
  if (drag.reason === "type") return drag.count > 1 ? "These files aren't accepted" : "This file type isn't accepted"
  if (drag.count > 1 && drag.accepted < drag.count) return `Drop to add ${drag.accepted} of ${drag.count} files`
  if (drag.count > 1) return `Drop ${drag.count} files`
  return "Drop to upload"
}

export interface FileUploadTitleProps extends React.ComponentProps<"div"> {
  dragLabel?: React.ReactNode | ((drag: FileUploadDrag) => React.ReactNode)
}

export function FileUploadTitle({ className, id, children, dragLabel = defaultDragLabel, ...props }: FileUploadTitleProps) {
  const { slots } = useFileUploadContext("FileUploadTitle")
  const dropzone = useDropzonePart("title")
  const drag = dropzone?.drag ?? null
  const [shownDrag, setShownDrag] = React.useState(drag)
  if (drag && drag !== shownDrag) setShownDrag(drag)
  const relayed = drag != null && dragLabel != null
  const label =
    shownDrag && dragLabel != null ? (typeof dragLabel === "function" ? dragLabel(shownDrag) : dragLabel) : null

  return (
    <div data-slot="file-upload-title" id={id ?? dropzone?.titleId} className={slots.title({ className })} {...props}>
      <span data-active={!relayed} className={slots.titleLayer({ className: "data-[active=false]:-translate-y-1" })}>
        {children}
      </span>
      {dropzone && (
        <span aria-hidden data-active={relayed} className={slots.titleLayer({ className: "data-[active=false]:translate-y-1" })}>
          {label}
        </span>
      )}
    </div>
  )
}

export function FileUploadDescription({ className, id, children, ...props }: React.ComponentProps<"div">) {
  const { slots, accept, maxSize } = useFileUploadContext("FileUploadDescription")
  const dropzone = useDropzonePart("description")
  const content = children ?? describeAccept(accept, maxSize)
  if (!content) return null
  return (
    <div data-slot="file-upload-description" id={id ?? dropzone?.descriptionId} className={slots.description({ className })} {...props}>
      {content}
    </div>
  )
}

export type FileUploadLinkProps = React.ComponentProps<"button">

export function FileUploadLink({ className, onClick, children, ...props }: FileUploadLinkProps) {
  const { slots, openFileDialog, disabled } = useFileUploadContext("FileUploadLink")
  const dropzone = React.useContext(DropzoneContext)

  if (dropzone?.asButton) {
    return (
      <span data-slot="file-upload-link" className={slots.link({ className })}>
        {children ?? "click here"}
      </span>
    )
  }

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation()
    onClick?.(e)
    openFileDialog()
  }

  return (
    <button
      type="button"
      data-slot="file-upload-link"
      disabled={disabled}
      className={slots.link({ className })}
      {...props}
      onClick={handleClick}
    >
      {children ?? "click here"}
    </button>
  )
}

export type FileUploadTriggerProps = ButtonProps

export function FileUploadTrigger({
  onClick,
  children,
  variant = "outline",
  disabled,
  ...props
}: FileUploadTriggerProps) {
  const { openFileDialog, disabled: ctxDisabled } = useFileUploadContext("FileUploadTrigger")
  useDropzonePart("control")

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation()
    onClick?.(e)
    openFileDialog()
  }

  return (
    <Button
      type="button"
      variant={variant}
      disabled={disabled || ctxDisabled}
      onClick={handleClick}
      {...props}
    >
      {children ?? "Browse files"}
    </Button>
  )
}

export type FileUploadSourcesProps = React.ComponentProps<"div">

export function FileUploadSources({ className, ...props }: FileUploadSourcesProps) {
  const { slots } = useFileUploadContext("FileUploadSources")
  return <div data-slot="file-upload-sources" className={slots.sources({ className })} {...props} />
}

export interface FileUploadSourceProps extends React.ComponentProps<"button"> {
  label: React.ReactNode
}

export function FileUploadSource({
  className,
  label,
  onClick,
  children,
  disabled,
  ...props
}: FileUploadSourceProps) {
  const { slots, disabled: ctxDisabled } = useFileUploadContext("FileUploadSource")
  useDropzonePart("control")

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation()
    onClick?.(e)
  }

  return (
    <button
      type="button"
      data-slot="file-upload-source"
      disabled={disabled || ctxDisabled}
      className={slots.source({ className })}
      {...props}
      onClick={handleClick}
    >
      <span aria-hidden className={slots.sourceMark()}>
        {children}
      </span>
      <span className={slots.sourceLabel()}>{label}</span>
    </button>
  )
}

export type FileUploadListProps = React.ComponentProps<"div">

export function FileUploadList({ className, ...props }: FileUploadListProps) {
  const { slots } = useFileUploadContext("FileUploadList")
  return <div data-slot="file-upload-list" className={slots.list({ className })} {...props} />
}

export type FileUploadGridProps = React.ComponentProps<"div">

export function FileUploadGrid({ className, ...props }: FileUploadGridProps) {
  const { slots } = useFileUploadContext("FileUploadGrid")
  return <div data-slot="file-upload-grid" className={slots.grid({ className })} {...props} />
}

export interface FileUploadQueueProps extends Omit<React.ComponentProps<"div">, "children"> {
  children?: (item: FileUploadItem) => React.ReactNode
}

export function FileUploadQueue({ className, children, ...props }: FileUploadQueueProps) {
  const { slots, entries } = useFileUploadContext("FileUploadQueue")
  if (entries.length === 0) return null
  return (
    <div data-slot="file-upload-queue" role="list" className={slots.queue({ className })} {...props}>
      {entries.map(({ item, stagger, leaving }) => (
        <div
          key={item.id}
          role="listitem"
          data-leaving={leaving || undefined}
          style={{ "--stagger": stagger } as React.CSSProperties}
          className={slots.queueRow()}
        >
          <div className={slots.queueClip()}>
            <div className={slots.queuePad()}>{children ? children(item) : <FileUploadQueueItem item={item} />}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

export interface FileUploadQueueItemProps extends Omit<FileCardProps, "children" | "state"> {
  item: FileUploadItem
}

export function FileUploadQueueItem({ item, className, ...props }: FileUploadQueueItemProps) {
  const { retry, remove } = useFileUploadContext("FileUploadQueueItem")
  const uploading = item.status === "uploading"
  const failed = item.status === "error"
  const retryable = failed && !item.rejection
  const shake = retryable && item.failures > 0 ? (item.failures % 2 ? "animate-shake-a" : "animate-shake-b") : undefined
  const meta = uploading
    ? [formatBytesOf(item.size * item.progress, item.size), formatEta(item.eta)].filter(Boolean).join(" · ")
    : failed
      ? item.error
      : formatBytes(item.size)

  return (
    <FileCard
      data-rejected={item.rejection ? true : undefined}
      state={item.status}
      className={cn("motion-reduce:animate-none", shake, className)}
      {...props}
    >
      <FileCardIcon type={fileTypeFromName(item.name)} />
      <FileCardContent>
        <FileCardName title={item.name}>{item.name}</FileCardName>
        <FileCardMeta className={failed ? "text-destructive" : undefined}>{meta}</FileCardMeta>
        {(uploading || retryable) && (
          <FileCardProgress value={Math.round(item.progress * 100)} hideValue progressLabel={`${item.name} upload progress`} />
        )}
      </FileCardContent>
      <FileCardActions>
        {item.status === "success" && (
          <FileCardStatus className="transition-[scale,opacity] duration-base ease-spring starting:scale-50 starting:opacity-0 motion-reduce:transition-none" />
        )}
        {retryable && (
          <Button variant="ghost" size="sm" iconOnly aria-label={`Retry ${item.name}`} onClick={() => retry(item.id)}>
            <ArrowClockwise />
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          aria-label={`${uploading ? "Cancel" : "Remove"} ${item.name}`}
          onClick={() => remove(item.id)}
        >
          <X />
        </Button>
      </FileCardActions>
    </FileCard>
  )
}

export type FileUploadSummaryProps = Omit<React.ComponentProps<"div">, "children">

export function FileUploadSummary({ className, ...props }: FileUploadSummaryProps) {
  const { slots, entries, retry, clear } = useFileUploadContext("FileUploadSummary")
  const items = entries.filter((e) => !e.leaving).map((e) => e.item)
  if (items.length === 0) return null

  const uploads = items.filter((i) => !i.rejection)
  const done = items.filter((i) => i.status === "success").length
  const inFlight = items.filter((i) => i.status === "uploading").length
  const failed = items.filter((i) => i.status === "error")
  const retryable = failed.filter((i) => !i.rejection)
  const settled = items.length - inFlight
  const rejected = items.length - uploads.length

  const parts: string[] = []
  if (inFlight > 0) {
    const total = uploads.reduce((sum, i) => sum + i.size, 0)
    const loaded = uploads.reduce((sum, i) => sum + i.size * i.progress, 0)
    parts.push(`${done} of ${uploads.length} uploaded`, formatBytesOf(loaded, total))
  } else if (uploads.length > 0) {
    parts.push(
      done < uploads.length
        ? `${done} of ${uploads.length} uploaded`
        : done === 1
          ? "1 file uploaded"
          : `${done} files uploaded`,
    )
  }
  if (rejected > 0) parts.push(uploads.length > 0 ? `${rejected} not added` : rejected === 1 ? "1 file not added" : `${rejected} files not added`)
  const text = parts.join(" · ")

  return (
    <div data-slot="file-upload-summary" className={slots.summary({ className })} {...props}>
      {inFlight > 0 ? (
        <Spinner aria-hidden />
      ) : failed.length > 0 ? (
        <WarningCircle weight="bold" aria-hidden className="text-warning" />
      ) : (
        <CheckCircle weight="bold" aria-hidden className="text-success" />
      )}
      <span className={slots.summaryText()}>{text}</span>
      {(retryable.length > 1 || settled > 0) && (
        <ButtonGroup attached={false}>
          {retryable.length > 1 && (
            <Button variant="ghost" size="sm" onClick={() => retryable.forEach((i) => retry(i.id))}>
              Retry all
            </Button>
          )}
          {settled > 0 && (
            <Button variant="ghost" size="sm" onClick={clear}>
              Clear
            </Button>
          )}
        </ButtonGroup>
      )}
    </div>
  )
}
