// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"
import { List, X, MagnifyingGlass } from "koala-icons"

import { createContext } from "@/lib/create-context"
import { ControlSizeProvider, useDomain, type ControlSize } from "@/lib/density"
import { useDensity } from "@/lib/density"
import { cn } from "@/lib/utils"
import { tv, type VariantProps } from "@/lib/tv"
import { hitBox, hitY } from "@/lib/hit-area"
import {
  InputRoot,
  InputField,
  InputPrefix,
  type InputRootProps,
  type InputFieldProps,
} from "@/components/ui/input"
import { ExpandableSearch } from "@/components/ui/expandable-search"

export const navbarVariants = tv({
  slots: {
    root: "group/navbar w-full bg-background text-foreground",
    inner: "mx-auto flex w-full max-w-7xl items-center gap-2",
    brand:
      "mr-2 inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-md text-base font-semibold tracking-tight text-foreground outline-none transition-opacity duration-fast ease-out hover:opacity-80 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background [&_svg]:size-6 [&_svg]:shrink-0",
    nav: "hidden items-center gap-0.5",
    linkIcon: [
      "inline-flex shrink-0 items-center text-muted-foreground transition-colors duration-fast ease-out",
      "group-hover:text-foreground group-data-[active=true]:text-foreground group-data-[state=open]:text-foreground",
      "group-aria-disabled:text-current",
    ],
    link: [
      "group relative inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-sm font-medium",
      "text-foreground transition duration-fast ease-out",
      "hover:text-foreground",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "data-[state=open]:text-foreground",
      "aria-disabled:pointer-events-none aria-disabled:text-muted-foreground",
      "[&_svg]:size-4 [&_svg]:shrink-0 [&>svg]:caret-turn-fast [&[data-state=open]>svg]:rotate-180",
      "has-[[data-slot=navbar-link-icon]]:gap-1.5",
      hitY,
      "data-[active=true]:text-foreground",
    ],
    actions: [
      "flex shrink-0 items-center gap-2",
      "data-marketing:[&>[data-icon-only]]:size-9 [&>[data-icon-only]]:rounded-md [&>[data-icon-only][data-variant=ghost]]:hover:bg-nav-hover",
      // Adjacent ghosts sit 2px apart (8px gap less 6px), the house spacing for a ghost run.
      "[&>[data-variant=ghost]+[data-variant=ghost]]:-ml-1.5",
    ],
    toggle: [
      "relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground",
      "[[data-slot=navbar-actions]:has(>[data-icon-only]:last-child)+&]:-ml-1.5",
      "transition duration-fast ease-out hover:bg-nav-hover",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
      "[&_svg]:size-5 [&_svg]:shrink-0",
      hitBox,
    ],
    mobileMenu:
      "flex flex-col gap-0.5 border-t border-border px-4 pb-4 pt-2 animate-in fade-in-0 slide-in-from-top-2 duration-base ease-out",
    mobileLink: [
      "flex h-10 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium text-foreground",
      "transition duration-fast ease-out hover:bg-nav-hover hover:text-foreground",
      "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset",
      "group data-[active=true]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
      "aria-disabled:pointer-events-none aria-disabled:text-muted-foreground",
    ],
    mobileActions: "mt-3 flex flex-col gap-2",
  },
  variants: {
    mobileMenu: {
      inline: { root: "@container/navbar relative z-30" },
      overlay: {
        mobileMenu: [
          "fixed inset-x-0 bottom-0 top-(--navbar-menu-top) z-40 gap-0 overflow-y-auto overscroll-contain",
          "border-t-0 bg-background pt-2 pb-0",
          "slide-in-from-top-1",
        ],
        mobileLink: [
          "relative h-14 rounded-none px-0 text-base",
          "hover:bg-transparent hover:text-foreground/80 active:scale-100",
          "after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border after:content-[''] last:after:hidden",
          "has-[[data-slot=navbar-link-icon]]:gap-3 [&_[data-slot=navbar-link-icon]_svg]:size-5",
          "[[data-slot=accordion-content]_&]:h-11 [[data-slot=accordion-content]_&]:gap-3 [[data-slot=accordion-content]_&]:after:hidden",
          "[[data-slot=accordion-content]_&]:[&_svg]:size-5 [[data-slot=accordion-content]_&]:[&_svg]:text-muted-foreground",
        ],
        mobileActions: [
          "sticky bottom-0 mt-auto border-t border-border bg-background pt-4",
          "pb-[max(--spacing(4),env(safe-area-inset-bottom))]",
        ],
      },
    },
    variant: {
      full: { root: "border-b border-border" },
      floating: {
        root: "bg-transparent",
        inner: "rounded-2xl border border-border bg-background shadow-sm",
      },
    },
    elevateOnScroll: {
      true: {},
      false: {},
    },
    linkStyle: {
      pill: {
        link: [
          "hover:bg-nav-hover data-[state=open]:bg-nav-hover",
          "data-[active=true]:after:absolute data-[active=true]:after:inset-x-2.5data-[active=true]:after:h-0.5 data-[active=true]:after:rounded-full data-[active=true]:after:bg-primary",
        ],
      },
      text: {
        link: [
          "text-muted-foreground",
          "active:scale-100",
          "aria-disabled:text-muted-foreground/60",
        ],
      },
      underline: {
        nav: "items-stretch gap-0 self-stretch",
        link: [
          "h-full rounded-none px-2",
          "before:hidden",
          "after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-transparent",
          "after:transition-colors after:duration-fast after:ease-out",
          "hover:after:bg-border data-[state=open]:after:bg-border",
          "data-[active=true]:after:bg-foreground",
          "data-[active=true]:hover:after:bg-foreground",
          "active:scale-100 active:text-foreground/60",
        ],
      },
    },
    density: {
      comfortable: { inner: "h-16" },
      compact: { inner: "h-14" },
    },
    collapseAt: {
      md: {},
      lg: {},
      xl: {},
    },
    docked: {
      true: { root: "border-b-0 bg-transparent", inner: "max-w-none" },
      false: {},
    },
  },
  compoundVariants: [
    { mobileMenu: "inline", collapseAt: "md", className: { nav: "@3xl/navbar:flex", toggle: "@3xl/navbar:hidden", mobileMenu: "@3xl/navbar:hidden" } },
    { mobileMenu: "inline", collapseAt: "lg", className: { nav: "@5xl/navbar:flex", toggle: "@5xl/navbar:hidden", mobileMenu: "@5xl/navbar:hidden" } },
    { mobileMenu: "inline", collapseAt: "xl", className: { nav: "@7xl/navbar:flex", toggle: "@7xl/navbar:hidden", mobileMenu: "@7xl/navbar:hidden" } },
    { mobileMenu: "overlay", collapseAt: "md", className: { nav: "md:flex", toggle: "md:hidden", mobileMenu: "md:hidden" } },
    { mobileMenu: "overlay", collapseAt: "lg", className: { nav: "lg:flex", toggle: "lg:hidden", mobileMenu: "lg:hidden" } },
    { mobileMenu: "overlay", collapseAt: "xl", className: { nav: "xl:flex", toggle: "xl:hidden", mobileMenu: "xl:hidden" } },
    { variant: "full", density: "comfortable", className: { inner: "px-6 sm:px-8" } },
    { variant: "full", density: "compact", className: { inner: "px-4" } },
    { variant: "floating", density: "comfortable", className: { inner: "px-4" } },
    { variant: "floating", density: "compact", className: { inner: "px-3" } },
    { mobileMenu: "overlay", variant: "full", density: "comfortable", className: { mobileMenu: "px-6 sm:px-8" } },
    {
      linkStyle: "pill",
      density: "comfortable",
      className: { link: "data-[active=true]:after:-bottom-[16px]" },
    },
    {
      linkStyle: "pill",
      density: "compact",
      className: { link: "data-[active=true]:after:-bottom-[12px]" },
    },
    {
      variant: "floating",
      elevateOnScroll: true,
      className: {
        inner: [
          "border-transparent shadow-none transition-[box-shadow,border-color] duration-base ease-out",
          "group-data-[scrolled]/navbar:border-border group-data-[scrolled]/navbar:shadow-lg",
        ],
      },
    },
    {
      variant: "full",
      elevateOnScroll: true,
      className: {
        root: [
          "border-transparent transition-[border-color] duration-base ease-out",
          "data-[scrolled]:border-border",
        ],
      },
    },
  ],
  defaultVariants: {
    variant: "full",
    linkStyle: "pill",
    density: "comfortable",
    elevateOnScroll: false,
    collapseAt: "md",
    docked: false,
    mobileMenu: "inline",
  },
})

type NavbarSlots = ReturnType<typeof navbarVariants>
const [NavbarProvider, useNavbarContext] = createContext<{
  slots: NavbarSlots
  open: boolean
  setOpen: (open: boolean) => void
  mobileMenu: "inline" | "overlay"
  headerRef: React.RefObject<HTMLElement | null>
}>("Navbar")

export const NavbarShellContext = React.createContext<{ docked?: boolean } | null>(null)

export interface NavbarProps
  extends Omit<React.ComponentProps<"header">, "onChange">,
    VariantProps<typeof navbarVariants> {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  docked?: boolean
}

export function Navbar({
  className,
  variant,
  linkStyle,
  density,
  elevateOnScroll = false,
  collapseAt,
  docked,
  mobileMenu = "inline",
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}: NavbarProps) {
  const shell = React.useContext(NavbarShellContext)
  const isDocked = docked ?? shell?.docked ?? false
  const slots = navbarVariants({
    variant,
    linkStyle,
    density: useDensity(density),
    elevateOnScroll,
    collapseAt,
    docked: isDocked,
    mobileMenu,
  })

  const [openState, setOpenState] = React.useState(defaultOpen)
  const open = openProp ?? openState
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOpenState(next)
      onOpenChange?.(next)
    },
    [openProp, onOpenChange],
  )

  const headerRef = React.useRef<HTMLElement>(null)
  const [scrolled, setScrolled] = React.useState(false)
  React.useEffect(() => {
    if (!elevateOnScroll) return
    const scrollParent = getScrollParent(headerRef.current)
    const read = () =>
      scrollParent ? scrollParent.scrollTop > 4 : window.scrollY > 4
    const onScroll = () => setScrolled(read())
    const target: Window | HTMLElement = scrollParent ?? window
    const raf = requestAnimationFrame(onScroll)
    target.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      target.removeEventListener("scroll", onScroll)
    }
  }, [elevateOnScroll])

  return (
    <NavbarProvider slots={slots} open={open} setOpen={setOpen} mobileMenu={mobileMenu} headerRef={headerRef}>
      <header
        ref={headerRef}
        data-slot="navbar"
        data-mobile-menu={open ? "open" : "closed"}
        data-scrolled={elevateOnScroll && scrolled ? "" : undefined}
        className={slots.root({ className })}
        {...props}
      >
        {children}
      </header>
    </NavbarProvider>
  )
}

function getScrollParent(node: HTMLElement | null): HTMLElement | null {
  let el = node?.parentElement ?? null
  while (el) {
    const overflowY = getComputedStyle(el).overflowY
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") return el
    el = el.parentElement
  }
  return null
}

const navbarInnerRows = {
  default: "",
  tabs: [
    "h-11 [&>[data-slot=navbar-nav]]:-ml-2 [&>[data-slot=navbar-nav]]:flex [&>[data-slot=navbar-nav]]:min-w-0",
    "[&>[data-slot=navbar-nav]]:overflow-x-auto [&>[data-slot=navbar-nav]]:[scrollbar-width:none]",
  ],
  search: [
    "@[40rem]/navbar:grid @[40rem]/navbar:grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)]",
    "[&>[data-slot=navbar-search]]:max-w-none @max-[40rem]/navbar:[&>[data-slot=navbar-search]]:hidden",
    "[&>[data-slot=navbar-actions]]:justify-self-end @max-[40rem]/navbar:[&>[data-slot=navbar-actions]]:ml-auto",
  ],
} as const

export interface NavbarInnerProps extends React.ComponentProps<"div"> {
  row?: keyof typeof navbarInnerRows
}

export function NavbarInner({ className, row = "default", ...props }: NavbarInnerProps) {
  const { slots } = useNavbarContext("NavbarInner")
  return (
    <div
      data-slot="navbar-inner"
      data-row={row}
      className={slots.inner({ className: cn(navbarInnerRows[row], className) })}
      {...props}
    />
  )
}

export function NavbarStart({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="navbar-start" className={cn("flex min-w-0 items-center gap-1", className)} {...props} />
}

export function NavbarSeparator({ className, children = "/", ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="navbar-separator"
      aria-hidden
      className={cn("text-lg font-light text-border select-none", className)}
      {...props}
    >
      {children}
    </span>
  )
}

export interface NavbarBrandProps extends React.ComponentProps<"a"> {
  asChild?: boolean
}

export function NavbarBrand({ className, asChild = false, ...props }: NavbarBrandProps) {
  const { slots } = useNavbarContext("NavbarBrand")
  const Comp = asChild ? Slot.Root : "a"
  return <Comp data-slot="navbar-brand" className={slots.brand({ className })} {...props} />
}

export function NavbarNav({ className, ...props }: React.ComponentProps<"nav">) {
  const { slots } = useNavbarContext("NavbarNav")
  return (
    <nav
      data-slot="navbar-nav"
      aria-label={props["aria-label"] ?? "Main"}
      className={slots.nav({ className })}
      {...props}
    />
  )
}

export interface NavbarLinkProps extends Omit<React.ComponentProps<"a">, "ref"> {
  asChild?: boolean
  active?: boolean
}

export function NavbarLink({
  className,
  asChild = false,
  active = false,
  ...props
}: NavbarLinkProps) {
  const { slots } = useNavbarContext("NavbarLink")
  const Comp = asChild ? Slot.Root : "a"
  return (
    <Comp
      data-slot="navbar-link"
      data-active={active || undefined}
      aria-current={active ? "page" : undefined}
      className={slots.link({ className })}
      {...props}
    />
  )
}

export function NavbarLinkIcon({ className, ...props }: React.ComponentProps<"span">) {
  const { slots } = useNavbarContext("NavbarLinkIcon")
  return <span data-slot="navbar-link-icon" aria-hidden className={slots.linkIcon({ className })} {...props} />
}

export interface NavbarActionsProps extends React.ComponentProps<"div"> {
  size?: ControlSize
}

export function NavbarActions({ className, size = "sm", children, ...props }: NavbarActionsProps) {
  const { slots } = useNavbarContext("NavbarActions")
  const marketing = useDomain() === "marketing"
  return (
    <div
      data-slot="navbar-actions"
      data-control-size={size}
      data-marketing={marketing || undefined}
      className={slots.actions({ className })}
      {...props}
    >
      <ControlSizeProvider size={size}>{children}</ControlSizeProvider>
    </div>
  )
}

export interface NavbarSearchProps extends Omit<InputRootProps, "children"> {
  placeholder?: string
  inputProps?: InputFieldProps
  children?: React.ReactNode
  collapsible?: boolean
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

export function NavbarSearch({
  className,
  placeholder = "Search",
  size,
  inputProps,
  children,
  collapsible = false,
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: NavbarSearchProps) {
  if (collapsible) {
    return (
      <ExpandableSearch
        data-navbar-search=""
        size={size ?? "md"}
        placeholder={placeholder}
        inputProps={inputProps}
        open={open}
        defaultOpen={defaultOpen}
        onOpenChange={onOpenChange}
        className={cn(
          "shrink-0 data-[state=closed]:rounded-md data-[state=closed]:hover:bg-nav-hover",
          className,
        )}
        {...props}
      >
        {children}
      </ExpandableSearch>
    )
  }
  return (
    <InputRoot
      data-slot="navbar-search"
      size={size ?? "sm"}
      className={cn("w-full min-w-0 max-w-xs sm:min-w-40", className)}
      {...props}
    >
      <InputPrefix>
        <MagnifyingGlass weight="bold" />
      </InputPrefix>
      <InputField type="search" placeholder={placeholder} aria-label={placeholder} {...inputProps} />
      {children}
    </InputRoot>
  )
}

export function NavbarSpacer({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="navbar-spacer" aria-hidden className={cn("flex-1", className)} {...props} />
}

export interface NavbarMobileToggleProps extends React.ComponentProps<"button"> {
  label?: string
}

export function NavbarMobileToggle({
  className,
  label = "Toggle menu",
  onClick,
  ...props
}: NavbarMobileToggleProps) {
  const { slots, open, setOpen } = useNavbarContext("NavbarMobileToggle")
  return (
    <button
      type="button"
      data-slot="navbar-mobile-toggle"
      aria-label={label}
      aria-expanded={open}
      data-state={open ? "open" : "closed"}
      onClick={(event) => {
        setOpen(!open)
        onClick?.(event)
      }}
      className={slots.toggle({ className })}
      {...props}
    >
      <span aria-hidden className="relative inline-flex size-5 items-center justify-center">
        <List
          weight="bold"
          className={cn(
            "absolute transition-[transform,opacity] duration-fast ease-out motion-reduce:transition-none",
            open ? "scale-[0.25] opacity-0" : "scale-100 opacity-100",
          )}
        />
        <X
          weight="bold"
          className={cn(
            "absolute transition-[transform,opacity] duration-fast ease-out motion-reduce:transition-none",
            open ? "scale-100 opacity-100" : "scale-[0.25] opacity-0",
          )}
        />
      </span>
    </button>
  )
}

export function NavbarMobileMenu({ className, style, ...props }: React.ComponentProps<"div">) {
  const { slots, open, setOpen, mobileMenu, headerRef } = useNavbarContext("NavbarMobileMenu")
  const panelRef = React.useRef<HTMLDivElement>(null)
  const [top, setTop] = React.useState<number>()
  const overlay = mobileMenu === "overlay"

  React.useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, setOpen])

  React.useLayoutEffect(() => {
    if (!open || !overlay) return
    const measure = () => {
      if (panelRef.current && getComputedStyle(panelRef.current).display === "none") {
        setOpen(false)
        return
      }
      const header = headerRef.current
      if (header) setTop(header.getBoundingClientRect().bottom)
    }
    measure()
    const root = document.documentElement
    const previous = root.style.overflow
    root.style.overflow = "hidden"
    root.dataset.navbarMenu = "open"
    window.addEventListener("resize", measure)
    return () => {
      root.style.overflow = previous
      delete root.dataset.navbarMenu
      window.removeEventListener("resize", measure)
    }
  }, [open, overlay, setOpen, headerRef])

  if (!open) return null
  return (
    <div
      ref={panelRef}
      data-slot="navbar-mobile-menu"
      className={slots.mobileMenu({ className })}
      style={overlay ? ({ "--navbar-menu-top": `${top ?? 0}px`, ...style } as React.CSSProperties) : style}
      {...props}
    />
  )
}

export interface NavbarMobileActionsProps extends React.ComponentProps<"div"> {
  size?: ControlSize
}

export function NavbarMobileActions({ className, size = "lg", children, ...props }: NavbarMobileActionsProps) {
  const { slots } = useNavbarContext("NavbarMobileActions")
  return (
    <div data-slot="navbar-mobile-actions" className={slots.mobileActions({ className })} {...props}>
      <ControlSizeProvider size={size}>{children}</ControlSizeProvider>
    </div>
  )
}

export interface NavbarMobileLinkProps extends Omit<React.ComponentProps<"a">, "ref"> {
  asChild?: boolean
  active?: boolean
}

export function NavbarMobileLink({
  className,
  asChild = false,
  active = false,
  ...props
}: NavbarMobileLinkProps) {
  const { slots } = useNavbarContext("NavbarMobileLink")
  const Comp = asChild ? Slot.Root : "a"
  return (
    <Comp
      data-slot="navbar-mobile-link"
      data-active={active || undefined}
      aria-current={active ? "page" : undefined}
      className={slots.mobileLink({ className })}
      {...props}
    />
  )
}
