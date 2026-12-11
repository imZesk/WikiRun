// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
import * as React from "react"

import { DomainProvider } from "@/lib/density"
import { tv } from "@/lib/tv"
import { cn } from "@/lib/utils"

export const sectionVariants = tv({
  slots: {
    root: "w-full",
    container: "mx-auto flex w-full flex-col gap-12 px-6 sm:px-8 lg:gap-18",
  },
  variants: {
    padding: {
      default: {
        root: "pt-16 pb-[var(--section-pb,calc(var(--spacing)*16))] sm:pt-24 sm:pb-[var(--section-pb,calc(var(--spacing)*24))]",
      },
      none: { root: "" },
    },
  },
  defaultVariants: { padding: "default" },
})

const sectionContainerWidths = {
  wide: "max-w-7xl",
  xlarge: "max-w-8xl",
  default: "max-w-6xl",
  narrow: "max-w-3xl",
  full: "max-w-none",
} as const

export type SectionProps = React.ComponentProps<"section"> & {
  padding?: "default" | "none"
}

export function Section({ className, padding, children, ...props }: SectionProps) {
  const { root } = sectionVariants({ padding })
  return (
    <section data-slot="section" className={root({ className })} {...props}>
      <DomainProvider domain="marketing">{children}</DomainProvider>
    </section>
  )
}

export interface SectionContainerProps extends React.ComponentProps<"div"> {
  width?: keyof typeof sectionContainerWidths
}

export function SectionContainer({ className, width = "wide", ...props }: SectionContainerProps) {
  const { container } = sectionVariants()
  return (
    <div
      data-slot="section-container"
      className={container({ className: cn(sectionContainerWidths[width], className) })}
      {...props}
    />
  )
}
