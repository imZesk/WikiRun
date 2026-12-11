// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { createContext } from "@/lib/create-context"
import { ControlSizeProvider, DomainProvider, type ButtonSize } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"
import { cn } from "@/lib/utils"
import { useInView } from "@/lib/in-view"

export const sectionHeaderVariants = tv({
  slots: {
    root: "flex w-full flex-col gap-6",
    text: "flex flex-col gap-4",
    heading: "font-semibold tracking-tight text-balance text-foreground",
    description: "text-balance text-body",
    actions:
      "flex flex-col items-stretch gap-3 self-stretch sm:flex-row sm:flex-wrap sm:items-center sm:self-auto",
  },
  variants: {
    align: {
      left: {
        text: "items-start text-left",
        actions: "sm:justify-start",
      },
      center: {
        root: "items-center",
        text: "w-full mx-auto max-w-2xl items-center text-center",
        actions: "sm:justify-center",
      },
    },
    orientation: {
      stacked: {},
      split: {},
    },
    size: {
      sm: { heading: "text-2xl sm:text-3xl", description: "text-sm sm:text-base" },
      md: { heading: "section-heading", description: "text-base sm:text-lg" },
      lg: {
        text: "gap-5",
        heading: "text-4xl font-bold leading-[1.1] sm:text-5xl lg:text-6xl",
        description: "text-lg",
      },
    },
  },
  compoundVariants: [
    {
      align: "center",
      size: "lg",
      class: { text: "max-w-3xl" },
    },
    {
      orientation: "split",
      align: "left",
      class: {
        root: "lg:flex-row lg:items-center lg:justify-between lg:gap-10",
        text: "lg:max-w-2xl",
        actions: "lg:shrink-0",
      },
    },
  ],
  defaultVariants: { align: "left", orientation: "stacked", size: "md" },
})

export const sectionHeaderChipVariants = tv({
  base: [
    "inline-flex shrink-0 items-center justify-center align-middle",
    "-translate-y-[0.06em]",
  ],
  variants: {
    variant: {
      framed: [
        "size-[1.16em] overflow-hidden rounded-[0.26em]",
        "bg-card text-foreground ring-1 ring-border shadow-sm",
        "[&_svg:not([class*='size-'])]:size-[0.62em] [&_img:not([class*='size-'])]:size-[0.62em]",
      ],
      bare: [
        "[&_svg:not([class*='size-'])]:size-[0.9em] [&_img:not([class*='size-'])]:size-[0.9em]",
      ],
    },
  },
  defaultVariants: { variant: "framed" },
})

const STAGGER_STEP = 70

export type SectionHeaderStaggerBy = "phrase" | "word" | "line"

export type SectionHeaderStaggerTrigger = "mount" | "inView"

type SectionHeaderSlots = ReturnType<typeof sectionHeaderVariants>
const [SectionHeaderProvider, useSectionHeaderContext] = createContext<{
  slots: SectionHeaderSlots
  staggerStep: number | null
  staggerBy: SectionHeaderStaggerBy
  staggerBlur: boolean
  staggerPaused: boolean
  actionsIndex: number
}>("SectionHeader")

export interface SectionHeaderStaggerOptions {
  stagger?: boolean | number
  staggerBy?: SectionHeaderStaggerBy
  staggerBlur?: boolean
  staggerTrigger?: SectionHeaderStaggerTrigger
}

const SectionHeaderStaggerContext = React.createContext<SectionHeaderStaggerOptions>({})

export function SectionHeaderStaggerProvider({
  children,
  ...options
}: SectionHeaderStaggerOptions & { children: React.ReactNode }) {
  const { stagger, staggerBy, staggerBlur, staggerTrigger } = options
  const value = React.useMemo(
    () => ({ stagger, staggerBy, staggerBlur, staggerTrigger }),
    [stagger, staggerBy, staggerBlur, staggerTrigger],
  )
  return <SectionHeaderStaggerContext value={value}>{children}</SectionHeaderStaggerContext>
}

export interface SectionHeaderProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof sectionHeaderVariants>,
    SectionHeaderStaggerOptions {}

export function SectionHeader({
  align,
  orientation,
  size,
  stagger: staggerProp,
  staggerBy: staggerByProp,
  staggerBlur: staggerBlurProp,
  staggerTrigger: staggerTriggerProp,
  ref,
  className,
  children,
  ...props
}: SectionHeaderProps) {
  const defaults = React.useContext(SectionHeaderStaggerContext)
  const stagger = staggerProp ?? defaults.stagger ?? false
  const staggerBy = staggerByProp ?? defaults.staggerBy ?? "phrase"
  const staggerBlur = staggerBlurProp ?? defaults.staggerBlur ?? false
  const staggerTrigger = staggerTriggerProp ?? defaults.staggerTrigger ?? "mount"
  const slots = sectionHeaderVariants({ align, orientation, size })
  const staggerStep = stagger === false ? null : stagger === true ? STAGGER_STEP : stagger

  const armInView = staggerStep != null && staggerTrigger === "inView"
  const [setInViewRef, visible] = useInView<HTMLDivElement>({ enabled: armInView })
  const lineStep = staggerStep != null && staggerBy === "line" ? staggerStep : null
  const nodeRef = React.useRef<HTMLDivElement | null>(null)
  const playingRef = React.useRef(false)

  React.useEffect(() => {
    playingRef.current = !armInView || visible
  }, [armInView, visible])

  React.useLayoutEffect(() => {
    const node = nodeRef.current
    if (lineStep == null || !node) return
    const assign = () => {
      lineBeats(node).forEach((beat, index) => {
        for (const el of beat) el.style.animationDelay = `${index * lineStep}ms`
      })
      node.dataset.staggerReady = ""
    }
    assign()
    const observer = new ResizeObserver(() => {
      if (!playingRef.current) assign()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [lineStep])

  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      nodeRef.current = node
      setInViewRef(node)
      if (typeof ref === "function") ref(node)
      else if (ref) (ref as React.RefObject<HTMLDivElement | null>).current = node
    },
    [setInViewRef, ref],
  )

  const staggerPaused = armInView && !visible

  let actionsIndex = 0
  if (staggerStep != null) {
    React.Children.forEach(children, (child) => {
      if (React.isValidElement<{ children?: React.ReactNode }>(child) && child.type === SectionHeaderText) {
        React.Children.forEach(child.props.children, (unit) => {
          actionsIndex += unitCount(unit, staggerBy)
        })
      }
    })
  }

  return (
    <SectionHeaderProvider
      slots={slots}
      staggerStep={staggerStep}
      staggerBy={staggerBy}
      staggerBlur={staggerBlur}
      staggerPaused={staggerPaused}
      actionsIndex={actionsIndex}
    >
      <div
        ref={setRef}
        data-slot="section-header"
        className={slots.root({ className: cn(lineStep != null && "group/stagger", className) })}
        {...props}
      >
        <DomainProvider domain="marketing">{children}</DomainProvider>
      </div>
    </SectionHeaderProvider>
  )
}

function staggerInClass(blur: boolean, paused = false, line = false) {
  return cn(
    blur ? "animate-stagger-in-blur" : "animate-stagger-in",
    paused && "[animation-play-state:paused]",
    line && "group-not-data-[stagger-ready]/stagger:[animation-play-state:paused]",
    "motion-reduce:animate-none",
  )
}

function lineBeats(root: HTMLElement): HTMLElement[][] {
  const beats: HTMLElement[][] = []
  const text = root.querySelector<HTMLElement>("[data-slot=section-header-text]")
  for (const unit of Array.from(text?.children ?? []) as HTMLElement[]) {
    const words = Array.from(unit.querySelectorAll<HTMLElement>("[data-stagger-word]"))
    if (!words.length) {
      beats.push([unit])
      continue
    }
    let top: number | null = null
    for (const word of words) {
      if (top === null || Math.abs(word.offsetTop - top) > 2) {
        beats.push([])
        top = word.offsetTop
      }
      beats[beats.length - 1].push(word)
    }
  }
  const actions = root.querySelector<HTMLElement>("[data-slot=section-header-actions]")
  if (actions) beats.push([actions])
  return beats
}

function splitWords(children: React.ReactNode): string[] | null {
  if (typeof children !== "string") return null
  const words = children.split(/\s+/).filter(Boolean)
  return words.length > 1 ? words : null
}

function unitCount(child: React.ReactNode, by: SectionHeaderStaggerBy): number {
  if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return 0
  if (by === "word" && (child.type === SectionHeaderHeading || child.type === SectionHeaderDescription)) {
    const words = splitWords(child.props.children)
    if (words) return words.length
  }
  return 1
}

function renderStaggerWords(
  words: string[],
  base: number,
  step: number,
  blur: boolean,
  paused: boolean,
  line: boolean,
) {
  const cls = cn("inline-block", staggerInClass(blur, paused, line))
  return words.map((word, i) => (
    <React.Fragment key={i}>
      <span
        data-stagger-word={line || undefined}
        className={cls}
        style={line ? undefined : { animationDelay: `${(base + i) * step}ms` }}
      >
        {word}
      </span>
      {i < words.length - 1 ? " " : null}
    </React.Fragment>
  ))
}

function lineUnitClass(blur: boolean, paused: boolean) {
  return cn(
    blur
      ? "[&>*:not(:has([data-stagger-word]))]:animate-stagger-in-blur"
      : "[&>*:not(:has([data-stagger-word]))]:animate-stagger-in",
    paused && "[&>*]:[animation-play-state:paused]",
    "group-not-data-[stagger-ready]/stagger:[&>*]:[animation-play-state:paused]",
    "motion-reduce:[&>*:not(:has([data-stagger-word]))]:animate-none",
  )
}

export function SectionHeaderText({ className, children, ...props }: React.ComponentProps<"div">) {
  const { slots, staggerStep, staggerBy, staggerBlur, staggerPaused } =
    useSectionHeaderContext("SectionHeaderText")
  const line = staggerStep != null && staggerBy === "line"
  return (
    <div
      data-slot="section-header-text"
      className={slots.text({
        className: cn(line && lineUnitClass(staggerBlur, staggerPaused), className),
      })}
      {...props}
    >
      {staggerStep == null || line
        ? children
        : staggerChildren(children, staggerStep, staggerBy, staggerBlur, staggerPaused)}
    </div>
  )
}

function staggerChildren(
  children: React.ReactNode,
  step: number,
  by: SectionHeaderStaggerBy,
  blur: boolean,
  paused: boolean,
) {
  let base = 0
  return React.Children.map(children, (child) => {
    if (!React.isValidElement<StaggerableProps>(child)) return child
    const start = base
    const isTextPart =
      child.type === SectionHeaderHeading || child.type === SectionHeaderDescription
    const words = by === "word" && isTextPart ? splitWords(child.props.children) : null
    base += words ? words.length : 1
    if (words) {
      return React.cloneElement(child, { _staggerBase: start })
    }
    return React.cloneElement(child, {
      className: cn(staggerInClass(blur, paused), child.props.className),
      style: { animationDelay: `${start * step}ms`, ...child.props.style },
    })
  })
}

interface StaggerableProps {
  className?: string
  style?: React.CSSProperties
  children?: React.ReactNode
  _staggerBase?: number
}

export interface SectionHeaderHeadingProps extends React.ComponentProps<"h2"> {
  level?: 1 | 2 | 3
}

export function SectionHeaderHeading({
  level = 2,
  className,
  children,
  _staggerBase,
  ...props
}: SectionHeaderHeadingProps & { _staggerBase?: number }) {
  const { slots, staggerStep, staggerBy, staggerBlur, staggerPaused } =
    useSectionHeaderContext("SectionHeaderHeading")
  const Tag = `h${level}` as "h1" | "h2" | "h3"
  const words =
    staggerStep != null && (staggerBy === "line" || _staggerBase != null)
      ? splitWords(children)
      : null
  return (
    <Tag data-slot="section-header-heading" className={slots.heading({ className })} {...props}>
      {words
        ? renderStaggerWords(
            words,
            _staggerBase ?? 0,
            staggerStep!,
            staggerBlur,
            staggerPaused,
            staggerBy === "line",
          )
        : children}
    </Tag>
  )
}

export function SectionHeaderDescription({
  className,
  children,
  _staggerBase,
  ...props
}: React.ComponentProps<"p"> & { _staggerBase?: number }) {
  const { slots, staggerStep, staggerBy, staggerBlur, staggerPaused } =
    useSectionHeaderContext("SectionHeaderDescription")
  const words =
    staggerStep != null && (staggerBy === "line" || _staggerBase != null)
      ? splitWords(children)
      : null
  return (
    <p data-slot="section-header-description" className={slots.description({ className })} {...props}>
      {words
        ? renderStaggerWords(
            words,
            _staggerBase ?? 0,
            staggerStep!,
            staggerBlur,
            staggerPaused,
            staggerBy === "line",
          )
        : children}
    </p>
  )
}

export interface SectionHeaderActionsProps extends React.ComponentProps<"div"> {
  size?: ButtonSize
}

export function SectionHeaderActions({
  className,
  style,
  size = "md",
  children,
  ...props
}: SectionHeaderActionsProps) {
  const { slots, staggerStep, staggerBy, staggerBlur, staggerPaused, actionsIndex } =
    useSectionHeaderContext("SectionHeaderActions")
  const staggered = staggerStep != null
  return (
    <div
      data-slot="section-header-actions"
      className={slots.actions({
        className: staggered
          ? cn(staggerInClass(staggerBlur, staggerPaused, staggerBy === "line"), className)
          : className,
      })}
      style={
        staggered && staggerBy !== "line"
          ? { animationDelay: `${actionsIndex * staggerStep}ms`, ...style }
          : style
      }
      data-control-size={size}
      {...props}
    >
      <ControlSizeProvider size={size}>{children}</ControlSizeProvider>
    </div>
  )
}

export interface SectionHeaderChipProps
  extends React.ComponentProps<"span">,
    VariantProps<typeof sectionHeaderChipVariants> {
  reveal?: boolean
}

export function SectionHeaderChip({ variant, reveal = false, className, ...props }: SectionHeaderChipProps) {
  const labelled = props["aria-label"] != null
  const chip = (
    <span
      data-slot="section-header-chip"
      role={labelled ? "img" : undefined}
      aria-hidden={labelled ? undefined : true}
      className={sectionHeaderChipVariants({
        variant,
        className: reveal ? cn(CHIP_REVEAL_TILE, className) : className,
      })}
      {...props}
    />
  )
  return reveal ? <SectionHeaderChipReveal>{chip}</SectionHeaderChipReveal> : chip
}

const CHIP_REVEAL_GAP = cn(
  "inline-flex items-center justify-center align-middle -translate-y-[0.06em]",
  "w-[var(--chip-w,auto)] transition-[width,margin-inline-end] duration-slow ease-out motion-reduce:transition-none",
  "motion-safe:data-[state=closed]:w-0 motion-safe:data-[state=closed]:-me-[var(--chip-space,0.25em)]",
)

const CHIP_REVEAL_TILE = cn(
  "translate-y-0",
  "transition-[scale,opacity,filter] duration-slow ease-[var(--ease-spring),var(--ease-out),var(--ease-out)]",
  "delay-[calc((var(--chip-index,0)+0.5)*var(--duration-base))] motion-reduce:transition-none",
  "motion-safe:group-data-[state=closed]/chip-reveal:scale-50 motion-safe:group-data-[state=closed]/chip-reveal:opacity-0 motion-safe:group-data-[state=closed]/chip-reveal:blur-xs",
)

const CHIP_REVEAL_IN_VIEW = { rootMargin: "0px 0px -35% 0px" } as const

function measureChipReveal(node: HTMLSpanElement) {
  const chip = node.firstElementChild
  const fontSize = parseFloat(getComputedStyle(node).fontSize)
  if (!(chip instanceof HTMLElement) || !fontSize) return
  const probe = document.createElement("span")
  probe.textContent = " "
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre"
  node.after(probe)
  const space = probe.getBoundingClientRect().width
  probe.remove()
  node.style.setProperty("--chip-w", `${chip.offsetWidth / fontSize}em`)
  node.style.setProperty("--chip-space", `${space / fontSize}em`)
  const heading = node.closest("[data-slot=section-header-heading]")
  const index = heading
    ? Array.from(heading.querySelectorAll("[data-slot=section-header-chip-reveal]")).indexOf(node)
    : 0
  node.style.setProperty("--chip-index", String(Math.max(index, 0)))
}

function SectionHeaderChipReveal({ children }: { children: React.ReactNode }) {
  const [setInViewRef, open] = useInView<HTMLElement>(CHIP_REVEAL_IN_VIEW)
  const setRef = React.useCallback(
    (node: HTMLSpanElement | null) => {
      setInViewRef(node?.closest<HTMLElement>("[data-slot=section-header-heading]") ?? node)
      if (!node) return
      measureChipReveal(node)
      document.fonts?.ready.then(() => {
        if (node.isConnected) measureChipReveal(node)
      })
    },
    [setInViewRef],
  )
  return (
    <span
      ref={setRef}
      data-slot="section-header-chip-reveal"
      data-state={open ? "open" : "closed"}
      className={cn("group/chip-reveal", CHIP_REVEAL_GAP)}
    >
      {children}
    </span>
  )
}
