// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { tv, type VariantProps } from "@/lib/tv"

type FlagArtSet = Record<
  string,
  React.ComponentType<{ className?: string; preserveAspectRatio?: string }>
>

let flagArt: FlagArtSet | undefined
let flagArtLoad: Promise<void> | undefined

function loadFlagArt() {
  flagArtLoad ??= import("country-flag-icons/react/3x2").then((flags) => {
    flagArt = flags as unknown as FlagArtSet
  })
  return flagArtLoad
}

if (typeof window === "undefined") void loadFlagArt()

function FlagArt({ code, className }: { code: string; className?: string }) {
  if (!flagArt) React.use(loadFlagArt())
  const Art = flagArt?.[code]
  return Art ? <Art className={className} preserveAspectRatio="xMidYMid slice" /> : null
}

export const flagVariants = tv({
  base: [
    "relative inline-flex shrink-0 overflow-hidden bg-muted align-middle",
    "transition-[aspect-ratio,border-radius] duration-base ease-out motion-reduce:transition-none",
    "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge",
  ],
  variants: {
    shape: {
      rectangle: "aspect-[3/2]",
      square: "aspect-square",
      circle: "aspect-square rounded-[50%]",
    },
    size: {
      xs: "h-3",
      sm: "h-4",
      md: "h-5",
      lg: "h-6",
      xl: "h-8",
      "2xl": "h-10",
    },
  },
  compoundVariants: [
    {
      shape: ["rectangle", "square"],
      size: ["xs", "sm", "md"],
      class: "rounded-[calc(var(--radius)*0.125)]",
    },
    {
      shape: ["rectangle", "square"],
      size: ["lg", "xl"],
      class: "rounded-[calc(var(--radius)*0.1875)]",
    },
    {
      shape: ["rectangle", "square"],
      size: "2xl",
      class: "rounded-[calc(var(--radius)*0.25)]",
    },
  ],
  defaultVariants: {
    shape: "rectangle",
    size: "md",
  },
})

export interface FlagProps
  extends Omit<React.ComponentProps<"span">, "children">,
    VariantProps<typeof flagVariants> {
  code: string
  label?: string
}

export function Flag({ code, shape, size, label, className, ...props }: FlagProps) {
  const labelled = label != null
  return (
    <span
      data-slot="flag"
      data-shape={shape ?? "rectangle"}
      role={labelled ? "img" : undefined}
      aria-label={labelled ? label : undefined}
      aria-hidden={labelled ? undefined : true}
      className={flagVariants({ shape, size, className })}
      {...props}
    >
      <React.Suspense fallback={null}>
        <FlagArt code={code.toUpperCase().replace("-", "_")} className="size-full" />
      </React.Suspense>
    </span>
  )
}
