// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"

import { createContext } from "@/lib/create-context"
import { DomainProvider, useDensity } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"
import { hitBox } from "@/lib/hit-area"

export const footerVariants = tv({
  slots: {
    root: "@container/footer w-full border-t border-border bg-background text-foreground",
    container: "mx-auto flex w-full max-w-7xl flex-col px-6 @[40rem]/footer:px-8",
    top: "flex flex-col gap-10 @5xl/footer:flex-row @5xl/footer:justify-between",
    brand: "flex flex-col gap-4 @5xl/footer:max-w-xs",
    tagline: "text-sm text-pretty text-muted-foreground",
    columns: [
      "grid grid-cols-2 gap-8 @[40rem]/footer:grid-cols-3 @[40rem]/footer:has-[>:nth-child(4):last-child]:grid-cols-4",
      "@5xl/footer:flex @5xl/footer:justify-between @5xl/footer:gap-16",
    ],
    column: "flex flex-col gap-3",
    columnTitle: "font-sans text-sm font-semibold text-foreground",
    link: [
      "inline-flex w-fit items-center gap-2 py-1 text-sm text-muted-foreground",
      "transition-colors duration-fast ease-out hover:text-foreground",
      "aria-disabled:pointer-events-none",
      "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "[&_svg]:size-4 [&_svg]:shrink-0",
    ],
    social: "flex items-center gap-1",
    socialLink: [
      "relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground",
      "transition duration-fast ease-out hover:bg-accent hover:text-foreground",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "[&_svg]:size-5 [&_svg]:shrink-0",
      hitBox,
    ],
    bottom:
      "flex flex-col gap-4 border-t border-border @[40rem]/footer:flex-row @[40rem]/footer:items-center @[40rem]/footer:justify-between",
    copyright: "text-sm text-muted-foreground tabular-nums",
    legal: "flex flex-wrap items-center gap-x-6 gap-y-2",
  },
  variants: {
    layout: {
      aside: { columns: "@5xl/footer:w-[55%]" },
      wide: { columns: "@5xl/footer:w-full @5xl/footer:gap-8" },
    },
    density: {
      comfortable: { container: "py-12", bottom: "mt-10 pt-8" },
      compact: { container: "py-8", bottom: "mt-8 pt-6" },
    },
  },
  defaultVariants: {
    layout: "aside",
    density: "comfortable",
  },
})

type FooterSlots = ReturnType<typeof footerVariants>
const [FooterProvider, useFooterContext] = createContext<{ slots: FooterSlots }>("Footer")

export interface FooterProps
  extends React.ComponentProps<"footer">,
    VariantProps<typeof footerVariants> {}

export function Footer({ className, layout, density, children, ...props }: FooterProps) {
  const slots = footerVariants({ layout, density: useDensity(density) })
  return (
    <FooterProvider slots={slots}>
      <footer data-slot="footer" className={slots.root({ className })} {...props}>
        <div className={slots.container()}>
          <DomainProvider domain="marketing">{children}</DomainProvider>
        </div>
      </footer>
    </FooterProvider>
  )
}

export function FooterTop({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFooterContext("FooterTop")
  return <div data-slot="footer-top" className={slots.top({ className })} {...props} />
}

export function FooterBrand({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFooterContext("FooterBrand")
  return <div data-slot="footer-brand" className={slots.brand({ className })} {...props} />
}

export function FooterTagline({ className, ...props }: React.ComponentProps<"p">) {
  const { slots } = useFooterContext("FooterTagline")
  return <p data-slot="footer-tagline" className={slots.tagline({ className })} {...props} />
}

export function FooterColumns({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFooterContext("FooterColumns")
  return <div data-slot="footer-columns" className={slots.columns({ className })} {...props} />
}

export interface FooterColumnProps extends Omit<React.ComponentProps<"div">, "title"> {
  title?: React.ReactNode
}

export function FooterColumn({ className, title, children, ...props }: FooterColumnProps) {
  const { slots } = useFooterContext("FooterColumn")
  return (
    <div data-slot="footer-column" className={slots.column({ className })} {...props}>
      {title != null && (
        <h3 data-slot="footer-column-title" className={slots.columnTitle()}>
          {title}
        </h3>
      )}
      {children}
    </div>
  )
}

export interface FooterLinkProps extends Omit<React.ComponentProps<"a">, "ref"> {
  asChild?: boolean
}

export function FooterLink({ className, asChild = false, ...props }: FooterLinkProps) {
  const { slots } = useFooterContext("FooterLink")
  const Comp = asChild ? Slot.Root : "a"
  return <Comp data-slot="footer-link" className={slots.link({ className })} {...props} />
}

export function FooterSocial({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFooterContext("FooterSocial")
  return <div data-slot="footer-social" className={slots.social({ className })} {...props} />
}

export interface FooterSocialLinkProps extends Omit<React.ComponentProps<"a">, "ref"> {
  asChild?: boolean
}

export function FooterSocialLink({ className, asChild = false, ...props }: FooterSocialLinkProps) {
  const { slots } = useFooterContext("FooterSocialLink")
  const Comp = asChild ? Slot.Root : "a"
  return <Comp data-slot="footer-social-link" className={slots.socialLink({ className })} {...props} />
}

export function FooterBottom({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFooterContext("FooterBottom")
  return <div data-slot="footer-bottom" className={slots.bottom({ className })} {...props} />
}

export function FooterCopyright({ className, ...props }: React.ComponentProps<"p">) {
  const { slots } = useFooterContext("FooterCopyright")
  return <p data-slot="footer-copyright" className={slots.copyright({ className })} {...props} />
}

export function FooterLegal({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useFooterContext("FooterLegal")
  return <div data-slot="footer-legal" className={slots.legal({ className })} {...props} />
}
