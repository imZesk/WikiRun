// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
import * as React from "react"

import { cn } from "@/lib/utils"
import { tv, type VariantProps } from "@/lib/tv"

const MORPH =
  "transition-[fill,stroke,fill-opacity,stroke-opacity,opacity] duration-base ease-out motion-reduce:transition-none"

export const fileIconVariants = tv({
  slots: {
    root: "inline-block aspect-[5/6] w-auto shrink-0 align-middle",
    sheet: ["fill-card stroke-border", MORPH],
    sheetTone: ["fill-current stroke-current", MORPH],
    fold: ["fill-muted stroke-border", MORPH],
    foldTone: ["fill-current stroke-current", MORPH],
    lines: ["stroke-muted-foreground/25", MORPH],
    linesTone: ["stroke-current", MORPH],
    stamp: MORPH,
    band: "fill-current",
    label: "fill-card font-sans",
    labelTone: [
      "text-[color:color-mix(in_oklab,currentColor_70%,var(--foreground))] fill-current font-sans",
      MORPH,
    ],
  },
  variants: {
    variant: {
      default: {
        sheetTone: "[fill-opacity:0] [stroke-opacity:0]",
        foldTone: "[fill-opacity:0] [stroke-opacity:0]",
        linesTone: "[stroke-opacity:0]",
        labelTone: "opacity-0",
      },
      soft: {
        sheet: "opacity-0",
        sheetTone: "[fill-opacity:0.1] [stroke-opacity:0.3]",
        fold: "opacity-0",
        foldTone: "[fill-opacity:0.15] [stroke-opacity:0.3]",
        lines: "opacity-0",
        linesTone: "[stroke-opacity:0.3]",
        stamp: "opacity-0",
      },
      solid: {
        sheetTone: "[fill-opacity:1] [stroke-opacity:1]",
        fold: "fill-card/35 [stroke-opacity:0]",
        foldTone: "[fill-opacity:0] [stroke-opacity:1]",
        lines: "stroke-card/40",
        linesTone: "[stroke-opacity:0]",
        labelTone: "opacity-0",
      },
    },
    size: {
      sm: { root: "h-8" },
      md: { root: "h-10" },
      lg: { root: "h-12" },
      xl: { root: "h-16" },
    },
  },
  defaultVariants: {
    variant: "default",
    size: "md",
  },
})

const SHEET = "M8 3 H26 L35 12 V42 A3 3 0 0 1 32 45 H8 A3 3 0 0 1 5 42 V6 A3 3 0 0 1 8 3 Z"
const FOLD = "M26 3 V12 H35 Z"
const LINES = "M10 17 H24 M10 21.5 H30"

export type FileIconType =
  | "pdf"
  | "image"
  | "video"
  | "audio"
  | "doc"
  | "sheet"
  | "slides"
  | "archive"
  | "code"
  | "design"
  | "text"
  | "default"

export const FILE_ICON_TYPES: Record<FileIconType, { name: string; tone: string; label: string }> = {
  pdf: { name: "PDF", tone: "text-destructive", label: "PDF" },
  image: { name: "Image", tone: "text-purple", label: "IMG" },
  video: { name: "Video", tone: "text-pink", label: "VID" },
  audio: { name: "Audio", tone: "text-orange", label: "MP3" },
  doc: { name: "Document", tone: "text-info", label: "DOC" },
  sheet: { name: "Spreadsheet", tone: "text-success", label: "XLS" },
  slides: { name: "Presentation", tone: "text-warning", label: "PPT" },
  archive: { name: "Archive", tone: "text-teal", label: "ZIP" },
  code: { name: "Code", tone: "text-teal", label: "</>" },
  design: { name: "Design", tone: "text-foreground", label: "FIG" },
  text: { name: "Text", tone: "text-muted-foreground", label: "TXT" },
  default: { name: "Other", tone: "text-muted-foreground", label: "FILE" },
}

const EXTENSION_TYPES: Record<string, FileIconType> = {
  pdf: "pdf",
  png: "image", jpg: "image", jpeg: "image", gif: "image", svg: "image", webp: "image", avif: "image", heic: "image", tif: "image", tiff: "image", bmp: "image", ico: "image",
  mp4: "video", mov: "video", webm: "video", avi: "video", mkv: "video", m4v: "video",
  mp3: "audio", wav: "audio", ogg: "audio", flac: "audio", m4a: "audio", aac: "audio",
  doc: "doc", docx: "doc", rtf: "doc", pages: "doc", odt: "doc",
  xls: "sheet", xlsx: "sheet", csv: "sheet", numbers: "sheet", ods: "sheet",
  ppt: "slides", pptx: "slides", key: "slides", odp: "slides",
  zip: "archive", rar: "archive", "7z": "archive", tar: "archive", gz: "archive",
  js: "code", ts: "code", jsx: "code", tsx: "code", json: "code", html: "code", css: "code", py: "code", rb: "code", go: "code", rs: "code", sh: "code", xml: "code", yml: "code", yaml: "code", sql: "code", php: "code",
  fig: "design", sketch: "design", ai: "design", psd: "design", xd: "design", eps: "design", indd: "design",
  txt: "text", md: "text", log: "text",
}

export function fileTypeFromName(name: string): FileIconType {
  const ext = name.split(".").pop()?.toLowerCase()
  return (ext && EXTENSION_TYPES[ext]) || "default"
}

export interface FileIconProps
  extends Omit<React.ComponentProps<"svg">, "children">,
    VariantProps<typeof fileIconVariants> {
  type?: FileIconType
  extension?: string
  label?: string
}

export function FileIcon({
  type,
  extension,
  label,
  variant,
  size,
  className,
  ...props
}: FileIconProps) {
  const ext = extension?.split(".").pop()?.toUpperCase()
  const resolvedType = type ?? (extension ? fileTypeFromName(extension) : "default")
  const meta = FILE_ICON_TYPES[resolvedType]
  const text = label ?? ext ?? meta.label
  const slots = fileIconVariants({ variant, size })
  const fontSize = text.length <= 3 ? 8.5 : text.length === 4 ? 7 : 5.75
  const labelled = props["aria-label"] != null
  const labelProps = {
    x: 20,
    y: 34,
    textAnchor: "middle",
    dominantBaseline: "central",
    fontSize,
    fontWeight: 700,
    letterSpacing: -0.3,
  } as const

  return (
    <svg
      data-slot="file-icon"
      viewBox="0 0 40 48"
      fill="none"
      role={labelled ? "img" : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      className={slots.root({ className: cn(meta.tone, className) })}
      {...props}
    >
      <path d={SHEET} className={slots.sheet()} strokeWidth="1.25" strokeLinejoin="round" />
      <path d={SHEET} className={slots.sheetTone()} strokeWidth="1.25" strokeLinejoin="round" />
      <path d={FOLD} className={slots.fold()} strokeWidth="1.25" strokeLinejoin="round" />
      <path d={FOLD} className={slots.foldTone()} strokeWidth="1.25" strokeLinejoin="round" />
      <path d={LINES} className={slots.lines()} strokeWidth="1.5" strokeLinecap="round" />
      <path d={LINES} className={slots.linesTone()} strokeWidth="1.5" strokeLinecap="round" />
      <g className={slots.stamp()}>
        <rect x="8" y="27" width="24" height="13" rx="2.5" className={slots.band()} />
        <text {...labelProps} className={slots.label()}>
          {text}
        </text>
      </g>
      <text {...labelProps} className={slots.labelTone()}>
        {text}
      </text>
    </svg>
  )
}
