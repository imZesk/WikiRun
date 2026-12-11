// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { CheckCircle } from "koala-icons"

import { createContext } from "@/lib/create-context"
import { ControlSizeProvider, DomainProvider, type ButtonSize } from "@/lib/density"
import { cn } from "@/lib/utils"
import { tv } from "@/lib/tv"
import { AnimatedLabel } from "@/components/ui/animated-label"
import { Rating } from "@/components/ui/rating"

export const heroVariants = tv({
  slots: {
    root: "relative isolate w-full overflow-clip bg-background text-foreground",
    content: "mx-auto w-full px-6 sm:px-8",
    column: "flex w-full min-w-0 flex-col gap-4",
    title: "text-4xl font-bold leading-[1.1] tracking-tight text-balance sm:text-5xl lg:text-6xl",
    highlight: "box-decoration-clone rounded-lg bg-primary/10 px-2 text-foreground",
    subtitle: "max-w-2xl text-lg text-balance text-body",
    actions:
      "mt-4 flex flex-col items-stretch gap-3 self-stretch sm:flex-row sm:flex-wrap sm:items-center sm:self-auto",
    features: "mt-4 flex flex-wrap items-center gap-x-6 gap-y-3",
    feature:
      "inline-flex items-center gap-1.5 text-sm font-medium text-foreground [&_svg]:size-5 [&_svg]:shrink-0",
    featureIcon: "text-success",
    featureMark: "text-foreground [&_svg]:size-5",
    featureTitle: "text-base font-semibold text-balance text-foreground",
    featureText: "text-sm leading-relaxed text-pretty text-body",
    socialProof: "mt-6 flex flex-col gap-3 sm:flex-row sm:gap-4",
    rating: "flex items-center gap-2 text-sm text-muted-foreground",
    media: "relative w-full",
    background:
      "absolute inset-0 overflow-hidden [&>img]:size-full [&>img]:object-cover [&>video]:size-full [&>video]:object-cover",
    scrim: "absolute inset-0 bg-gradient-to-b from-black/50 via-black/40 to-black/70",
    cursors: "pointer-events-none absolute inset-0 z-10 select-none @container",
    cursor: "absolute hidden @5xl:block",
    cursorDrift: "absolute top-0 left-0 animate-cursor-drift motion-reduce:animate-none",
    cursorArrow:
      "absolute top-0 left-0 size-5 origin-top-left overflow-visible fill-current stroke-background drop-shadow-sm animate-cursor-click motion-reduce:animate-none",
    cursorPing:
      "absolute -top-3 -left-3 size-6 rounded-full bg-current opacity-0 animate-cursor-ping motion-reduce:hidden",
    cursorLabel:
      "absolute top-5 rounded-full px-2.5 py-1 text-sm font-semibold whitespace-nowrap text-background shadow-md ring-2 ring-background",
    scatter: "pointer-events-none absolute inset-0 -z-10 select-none @container",
    scatterTile:
      "absolute animate-stagger-in-blur overflow-hidden rounded-2xl bg-card p-1 shadow-lg ring-1 ring-border after:pointer-events-none after:absolute after:inset-1 after:rounded-xl after:ring-1 after:ring-inset after:ring-media-edge after:content-[''] motion-reduce:animate-none [&>img]:size-full [&>img]:rounded-xl [&>img]:object-cover",
    stage: "hero-stage-track",
    stagePin: "hero-stage-pin @container",
    stageMedia:
      "hero-stage-media z-10 overflow-hidden bg-muted after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge [&>img]:size-full [&>img]:object-cover [&>video]:size-full [&>video]:object-cover",
    stageTitle:
      "hero-stage-exit pointer-events-none absolute inset-x-0 top-1/2 z-20 -mt-[0.42em] select-none px-4 text-center text-[clamp(2.75rem,13vw,13rem)] leading-[0.84] font-bold tracking-tight whitespace-nowrap text-white [--hero-stage-exit-stagger:1.1%]",
    stageTitleMask: "inline-block -mb-[0.16em] overflow-hidden pb-[0.16em] align-bottom",
    stageTitleGlyph: "hero-stage-letter inline-block [--hero-stage-exit-end:24%]",
    stageScrim:
      "hero-stage-exit pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/20 via-black/50 to-black/40 [--hero-stage-exit-blur:0px] [--hero-stage-exit-scale:1] [--hero-stage-exit-shift:0%]",
    stageCard:
      "hero-stage-enter hero-stage-photo absolute overflow-hidden rounded-2xl bg-muted shadow-xl after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge [&>img]:size-full [&>img]:object-cover",
    stageReveal: "hero-stage-enter absolute inset-x-0 flex flex-col items-center gap-4 px-6 text-center",
    spread: "grid w-full grid-cols-1 lg:grid-cols-2",
    spreadMedia:
      "relative isolate aspect-[4/3] overflow-hidden bg-muted sm:aspect-[16/9] lg:aspect-auto lg:min-h-[56rem] [&>img]:absolute [&>img]:inset-0 [&>img]:size-full [&>img]:object-cover [&>video]:absolute [&>video]:inset-0 [&>video]:size-full [&>video]:object-cover",
    spreadPanel:
      "relative flex flex-col justify-between gap-16 px-8 pt-8 pb-6 sm:px-12 sm:pt-12 sm:pb-8 lg:min-h-[56rem] lg:px-16 lg:pt-16 lg:pb-10",
    spreadIndex:
      "absolute top-8 right-8 grid size-10 place-items-center rounded-full text-sm font-semibold tabular-nums sm:top-12 sm:right-12 lg:top-16 lg:right-16",
    statement:
      "max-w-[36ch] text-3xl leading-[1.2] font-semibold tracking-tight text-balance text-foreground sm:text-4xl lg:text-5xl",
    signoff:
      "flex flex-col gap-0.5 eyebrow-mono leading-relaxed",
    frame:
      "relative animate-stagger-in-blur overflow-hidden rounded-2xl bg-muted after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge after:content-[''] motion-reduce:animate-none [&>img]:size-full [&>img]:object-cover",
    mosaic: "grid w-full grid-cols-2 items-start gap-3 sm:gap-4 lg:grid-cols-12",
  },
  variants: {
    layout: {
      centered: {
        content: "flex max-w-3xl flex-col items-center gap-4 pt-10 pb-16 text-center sm:pt-14 sm:pb-24",
        column: "items-center text-center",
        actions: "sm:justify-center",
        features: "justify-center",
        socialProof: "items-center",
        media: "mt-12",
      },
      split: {
        content:
          "grid max-w-6xl grid-cols-1 items-center gap-x-16 gap-y-12 pt-10 pb-16 sm:pt-14 sm:pb-24 lg:grid-cols-2",
        column: "items-start text-left",
        actions: "sm:justify-start",
        features: "justify-start",
        socialProof: "items-start sm:items-center",
      },
      background: {
        root: "hero-parallax-track grid min-h-[40rem] place-items-center text-white",
        content:
          "relative z-10 flex max-w-3xl flex-col items-center gap-4 py-20 text-center sm:py-28",
        column: "items-center text-center",
        subtitle: "text-white/75",
        actions: "sm:justify-center",
        features: "justify-center",
        feature: "text-white/80",
        socialProof: "items-center",
      },
      cover: {
        root: "hero-cover-band grid h-[100svh] min-h-[34rem] items-end bg-background text-white sm:[--hero-cover-pad:2rem]",
        background:
          "hero-cover-frame after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-media-edge after:content-['']",
        content:
          "hero-parallax-lift relative z-10 flex max-w-8xl flex-col items-start gap-6 px-(--hero-cover-caption-pad) pb-10 sm:px-(--hero-cover-caption-pad) sm:pb-14 lg:flex-row lg:items-end lg:justify-between lg:gap-16",
        column: "items-start text-left",
        subtitle: "max-w-xl text-pretty text-white/85 lg:max-w-md lg:shrink-0",
        actions: "sm:justify-start",
        features: "justify-start",
        feature: "text-white/80",
        socialProof: "items-start",
        scrim: "bg-gradient-to-t from-black/80 via-black/40 via-40% to-black/5",
      },
    },
    balance: {
      true: { features: "max-w-xl" },
    },
    featureLayout: {
      inline: {},
      columns: {
        features:
          "mt-8 grid w-full max-w-3xl grid-cols-1 gap-x-12 gap-y-10 sm:grid-cols-3 sm:grid-rows-[auto_auto_1fr] sm:gap-y-3",
        feature:
          "flex flex-col gap-3 text-center text-sm font-normal [&_svg]:size-5 sm:row-span-3 sm:grid sm:grid-rows-subgrid sm:justify-items-center",
      },
    },
    cursorColor: {
      ink: { cursor: "text-foreground", cursorLabel: "bg-foreground text-background" },
      brand: { cursor: "text-brand", cursorLabel: "bg-brand text-brand-foreground" },
      purple: { cursor: "text-purple", cursorLabel: "bg-purple" },
      teal: { cursor: "text-teal", cursorLabel: "bg-teal" },
      pink: { cursor: "text-pink", cursorLabel: "bg-pink" },
      orange: { cursor: "text-orange", cursorLabel: "bg-orange" },
      success: { cursor: "text-success", cursorLabel: "bg-success" },
    },
    cursorFacing: {
      left: { cursorLabel: "left-3.5 -rotate-6" },
      right: { cursorLabel: "right-3.5 rotate-6" },
    },
    cursorCycling: {
      true: { cursorLabel: "hero-cursor-tick" },
    },
    size: {
      lg: {},
      xl: { title: "text-4xl leading-[1.1] sm:text-6xl lg:text-7xl" },
      "2xl": { title: "text-5xl leading-[1.02] sm:text-7xl lg:text-8xl" },
    },
    scatterSize: {
      sm: { scatterTile: "size-16 @3xl:size-20 @5xl:size-24" },
      md: { scatterTile: "size-20 @3xl:size-24 @5xl:size-28" },
      lg: { scatterTile: "size-24 @3xl:size-28 @5xl:size-36" },
    },
    scatterDepth: {
      near: {},
      far: { scatterTile: "opacity-70 shadow-md" },
    },
    spreadTone: {
      brand: {
        spreadPanel: "bg-brand text-brand-foreground [--surface:var(--brand)]",
        spreadIndex: "bg-white text-neutral-950",
      },
      ink: {
        spreadPanel:
          "dark [color-scheme:dark] bg-background text-foreground [--surface:var(--background)]",
        spreadIndex: "text-muted-foreground ring-1 ring-border",
      },
    },
    frameTone: {
      color: {},
      mono: { frame: "[&>img]:grayscale" },
    },
  },
  compoundVariants: [
    {
      layout: "split",
      featureLayout: "columns",
      class: { feature: "items-start text-left sm:justify-items-start" },
    },
    {
      layout: "background",
      featureLayout: "columns",
      class: {
        featureMark: "text-white",
        featureTitle: "text-white",
        featureText: "text-white/75",
      },
    },
  ],
  defaultVariants: {
    layout: "centered",
    size: "lg",
    featureLayout: "inline",
    scatterSize: "md",
    scatterDepth: "near",
    spreadTone: "ink",
    frameTone: "color",
  },
})

type HeroSlots = ReturnType<typeof heroVariants>
const [HeroProvider, useHeroContext] = createContext<{ slots: HeroSlots }>("Hero")

export interface HeroProps extends React.ComponentProps<"section"> {
  layout?: "centered" | "split" | "background" | "cover"
}

export function Hero({ layout = "centered", className, children, ...props }: HeroProps) {
  const slots = heroVariants({ layout })
  return (
    <HeroProvider slots={slots}>
      <section data-slot="hero" className={slots.root({ className })} {...props}>
        <DomainProvider domain="marketing">{children}</DomainProvider>
      </section>
    </HeroProvider>
  )
}

export function HeroContent({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroContent")
  return <div data-slot="hero-content" className={slots.content({ className })} {...props} />
}

export function HeroColumn({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroColumn")
  return <div data-slot="hero-column" className={slots.column({ className })} {...props} />
}

export interface HeroTitleProps extends React.ComponentProps<"h1"> {
  size?: "lg" | "xl" | "2xl"
}

export function HeroTitle({ className, size, ...props }: HeroTitleProps) {
  const { slots } = useHeroContext("HeroTitle")
  return <h1 data-slot="hero-title" className={slots.title({ size, className })} {...props} />
}

const HIGHLIGHT_CHAR_STEP = 28
const HIGHLIGHT_ROTATE_INTERVAL = 2600

const HIGHLIGHT_COLORS = [
  "bg-primary/10 text-foreground",
  "bg-purple/10 text-purple",
  "bg-teal/10 text-teal",
  "bg-pink/10 text-pink",
]

function highlightGlyphs(phrase: string, animate: boolean) {
  return Array.from(phrase).map((char, i) => (
    <span
      key={i}
      className={cn(
        "inline-block",
        animate && "animate-stagger-in-blur motion-reduce:animate-none",
      )}
      style={animate ? { animationDelay: `${i * HIGHLIGHT_CHAR_STEP}ms` } : undefined}
    >
      {char === " " ? " " : char}
    </span>
  ))
}

export interface HeroHighlightProps extends React.ComponentProps<"span"> {
  rotate?: string[]
  interval?: number
}

export function HeroHighlight({
  className,
  rotate,
  interval = HIGHLIGHT_ROTATE_INTERVAL,
  children,
  ...props
}: HeroHighlightProps) {
  const { slots } = useHeroContext("HeroHighlight")
  const wash = slots.highlight({ className })
  if (!rotate || rotate.length < 2) {
    return (
      <span data-slot="hero-highlight" className={wash} {...props}>
        {children}
      </span>
    )
  }
  return <HeroHighlightRotate phrases={rotate} interval={interval} washClassName={wash} {...props} />
}

function subscribeNever() {
  return () => {}
}

interface HeroHighlightRotateProps extends Omit<React.ComponentProps<"span">, "children"> {
  phrases: string[]
  interval: number
  washClassName: string
}

function HeroHighlightRotate({
  phrases,
  interval,
  washClassName,
  ...props
}: HeroHighlightRotateProps) {
  const [index, setIndex] = React.useState(0)
  const [widths, setWidths] = React.useState<number[]>()
  const probeRef = React.useRef<HTMLSpanElement>(null)
  const hydrated = React.useSyncExternalStore(subscribeNever, () => true, () => false)

  React.useLayoutEffect(() => {
    const el = probeRef.current
    if (!el) return
    function measure() {
      setWidths(
        Array.from(el!.querySelectorAll<HTMLElement>("[data-phrase]"), (node) =>
          Math.ceil(node.getBoundingClientRect().width),
        ),
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [phrases, hydrated])

  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    function advance() {
      setIndex((i) => (i + 1) % phrases.length)
    }
    const id = window.setInterval(advance, interval)
    return () => window.clearInterval(id)
  }, [phrases.length, interval])

  const active = phrases[index]
  const color = HIGHLIGHT_COLORS[index % HIGHLIGHT_COLORS.length]

  return (
    <span
      data-slot="hero-highlight"
      className={cn(
        washClassName,
        "inline-grid items-baseline justify-items-start box-content whitespace-nowrap align-baseline transition-[width,background-color] duration-base ease-out",
        color,
      )}
      style={{ width: widths?.[index] }}
      {...props}
    >
      {hydrated ? (
        <span ref={probeRef} aria-hidden className="invisible absolute whitespace-nowrap">
          {phrases.map((phrase, i) => (
            <span key={i} data-phrase className="inline-block">
              {highlightGlyphs(phrase, false)}
            </span>
          ))}
        </span>
      ) : null}

      <span className="sr-only">{active}</span>
      <span key={index} aria-hidden className="col-start-1 row-start-1">
        {highlightGlyphs(active, true)}
      </span>
    </span>
  )
}

export function HeroSubtitle({ className, ...props }: React.ComponentProps<"p">) {
  const { slots } = useHeroContext("HeroSubtitle")
  return <p data-slot="hero-subtitle" className={slots.subtitle({ className })} {...props} />
}

export interface HeroActionsProps extends React.ComponentProps<"div"> {
  size?: ButtonSize
}

export function HeroActions({ className, size = "xl", children, ...props }: HeroActionsProps) {
  const { slots } = useHeroContext("HeroActions")
  return (
    <div
      data-slot="hero-actions"
      data-control-size={size}
      className={slots.actions({ className })}
      {...props}
    >
      <ControlSizeProvider size={size}>{children}</ControlSizeProvider>
    </div>
  )
}

export type HeroFeatureLayout = "inline" | "columns"

const [HeroFeaturesProvider, useHeroFeaturesContext] =
  createContext<{ layout: HeroFeatureLayout }>("HeroFeatures")

export interface HeroFeaturesProps extends React.ComponentProps<"ul"> {
  balance?: boolean
  layout?: HeroFeatureLayout
}

export function HeroFeatures({
  className,
  balance = false,
  layout = "inline",
  children,
  ...props
}: HeroFeaturesProps) {
  const { slots } = useHeroContext("HeroFeatures")
  return (
    <HeroFeaturesProvider layout={layout}>
      <ul
        data-slot="hero-features"
        data-layout={layout}
        className={slots.features({ balance, featureLayout: layout, className })}
        {...props}
      >
        {children}
      </ul>
    </HeroFeaturesProvider>
  )
}

export interface HeroFeatureProps extends Omit<React.ComponentProps<"li">, "title"> {
  icon?: React.ReactNode
  title?: React.ReactNode
}

export function HeroFeature({ className, icon, title, children, ...props }: HeroFeatureProps) {
  const { slots } = useHeroContext("HeroFeature")
  const { layout } = useHeroFeaturesContext("HeroFeature")
  const columns = layout === "columns" && title !== undefined
  return (
    <li
      data-slot="hero-feature"
      className={slots.feature({ featureLayout: columns ? "columns" : "inline", className })}
      {...props}
    >
      {columns ? (
        <>
          {icon ? (
            <span aria-hidden className={slots.featureMark({ featureLayout: layout })}>
              {icon}
            </span>
          ) : null}
          <h3 className={slots.featureTitle({ featureLayout: layout })}>{title}</h3>
          {children ? (
            <p className={slots.featureText({ featureLayout: layout })}>{children}</p>
          ) : null}
        </>
      ) : (
        <>
          <CheckCircle aria-hidden className={slots.featureIcon()} />
          {children}
        </>
      )}
    </li>
  )
}

export function HeroSocialProof({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroSocialProof")
  return (
    <div data-slot="hero-social-proof" className={slots.socialProof({ className })} {...props} />
  )
}

export interface HeroRatingProps extends React.ComponentProps<"div"> {
  value?: number
  max?: number
  size?: "sm" | "md" | "lg"
}

export function HeroRating({
  value = 5,
  max = 5,
  size = "sm",
  className,
  children,
  ...props
}: HeroRatingProps) {
  const { slots } = useHeroContext("HeroRating")
  return (
    <div data-slot="hero-rating" className={slots.rating({ className })} {...props}>
      <Rating readOnly value={value} max={max} size={size} aria-label="Rating" />
      {children}
    </div>
  )
}

export function HeroMedia({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroMedia")
  return <div data-slot="hero-media" className={slots.media({ className })} {...props} />
}

export interface HeroBackgroundProps extends React.ComponentProps<"div"> {
  parallax?: boolean
}

export function HeroBackground({ parallax, className, children, ...props }: HeroBackgroundProps) {
  const { slots } = useHeroContext("HeroBackground")
  return (
    <div
      data-slot="hero-background"
      data-parallax={parallax ? "" : undefined}
      className={slots.background({ className: cn(parallax && "hero-parallax-media", className) })}
      {...props}
    >
      {children}
      <div data-slot="hero-scrim" aria-hidden className={slots.scrim()} />
    </div>
  )
}

export function HeroCursors({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroCursors")
  return <div data-slot="hero-cursors" aria-hidden className={slots.cursors({ className })} {...props} />
}

export type HeroCursorColor = "ink" | "brand" | "purple" | "teal" | "pink" | "orange" | "success"

export interface HeroCursorProps extends React.ComponentProps<"div"> {
  color?: HeroCursorColor
  facing?: "left" | "right"
  duration?: number
  phase?: number
  labels?: readonly string[]
}

const CURSOR_ARROW = {
  left: "M0 0 19 7 9.6 9.6 7 19Z",
  right: "M0 0-19 7-9.6 9.6-7 19Z",
}

export function HeroCursor({
  color = "ink",
  facing = "left",
  duration = 16,
  phase = 0,
  labels,
  className,
  style,
  children,
  ...props
}: HeroCursorProps) {
  const { slots } = useHeroContext("HeroCursor")
  const cycling = labels != null && labels.length > 1
  const variants = { cursorColor: color, cursorFacing: facing, cursorCycling: cycling }
  const [index, setIndex] = React.useState(0)
  const label = labels?.length ? (
    <AnimatedLabel swapKey={index} align={facing === "left" ? "start" : "end"}>
      {labels[index % labels.length]}
    </AnimatedLabel>
  ) : (
    children
  )
  return (
    <div
      data-slot="hero-cursor"
      data-color={color}
      data-facing={facing}
      aria-hidden
      className={slots.cursor({ ...variants, className })}
      style={
        {
          "--cursor-duration": `${duration}s`,
          "--cursor-delay": `${-phase * duration}s`,
          ...style,
        } as React.CSSProperties
      }
      {...props}
    >
      <div data-slot="hero-cursor-drift" className={slots.cursorDrift()}>
        <span data-slot="hero-cursor-ping" className={slots.cursorPing()} />
        <svg
          data-slot="hero-cursor-arrow"
          viewBox="0 0 20 20"
          strokeWidth={1.5}
          strokeLinejoin="round"
          className={slots.cursorArrow()}
        >
          <path d={CURSOR_ARROW[facing]} />
        </svg>
        {label != null ? (
          <span
            data-slot="hero-cursor-label"
            className={slots.cursorLabel(variants)}
            onAnimationIteration={
              cycling
                ? (event) => {
                    if (event.target === event.currentTarget && event.animationName === "hero-cursor-tick")
                      setIndex((i) => (i + 1) % labels.length)
                  }
                : undefined
            }
          >
            {label}
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function HeroScatter({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroScatter")
  return <div data-slot="hero-scatter" aria-hidden className={slots.scatter({ className })} {...props} />
}

export interface HeroScatterTileProps extends React.ComponentProps<"div"> {
  size?: "sm" | "md" | "lg"
  depth?: "near" | "far"
  tilt?: number
  delay?: number
}

export function HeroScatterTile({
  size,
  depth,
  tilt = 0,
  delay = 0,
  className,
  style,
  ...props
}: HeroScatterTileProps) {
  const { slots } = useHeroContext("HeroScatterTile")
  return (
    <div
      data-slot="hero-scatter-tile"
      className={slots.scatterTile({ scatterSize: size, scatterDepth: depth, className })}
      style={{ rotate: `${tilt}deg`, animationDelay: `${delay}ms`, ...style }}
      {...props}
    />
  )
}

export function HeroStage({ className, children, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroStage")
  return (
    <div data-slot="hero-stage" className={slots.stage({ className })} {...props}>
      <div data-slot="hero-stage-pin" className={slots.stagePin()}>
        {children}
      </div>
    </div>
  )
}

export interface HeroStageMediaProps extends React.ComponentProps<"div"> {
  scrim?: boolean
}

export function HeroStageMedia({ scrim = true, className, children, ...props }: HeroStageMediaProps) {
  const { slots } = useHeroContext("HeroStageMedia")
  return (
    <div data-slot="hero-stage-media" className={slots.stageMedia({ className })} {...props}>
      {children}
      {scrim ? <div data-slot="hero-stage-scrim" aria-hidden className={slots.stageScrim()} /> : null}
    </div>
  )
}

export function HeroStageTitle({ className, children, ...props }: React.ComponentProps<"h1">) {
  const { slots } = useHeroContext("HeroStageTitle")
  const text = typeof children === "string" ? children : null
  return (
    <h1
      data-slot="hero-stage-title"
      className={slots.stageTitle({
        className: cn(
          text && "[--hero-stage-exit-blur:0px] [--hero-stage-exit-opacity:1]",
          className,
        ),
      })}
      aria-label={text ?? undefined}
      {...props}
    >
      {text ? (
        <span aria-hidden>
          {Array.from(text).map((char, i) => (
            <span key={i} className={slots.stageTitleMask()}>
              <span
                className={slots.stageTitleGlyph()}
                style={{ "--hero-stage-step": i } as React.CSSProperties}
              >
                {char === " " ? " " : char}
              </span>
            </span>
          ))}
        </span>
      ) : (
        children
      )}
    </h1>
  )
}

function stageStep(index: number, style?: React.CSSProperties) {
  return { "--hero-stage-step": index, ...style } as React.CSSProperties
}

export interface HeroStageRevealProps extends React.ComponentProps<"div"> {
  index?: number
}

export function HeroStageReveal({ index = 0, className, style, ...props }: HeroStageRevealProps) {
  const { slots } = useHeroContext("HeroStageReveal")
  return (
    <div
      data-slot="hero-stage-reveal"
      className={slots.stageReveal({ className })}
      style={stageStep(index, style)}
      {...props}
    />
  )
}

export interface HeroStageCardProps extends React.ComponentProps<"div"> {
  index?: number
}

export function HeroStageCard({ index = 0, className, style, ...props }: HeroStageCardProps) {
  const { slots } = useHeroContext("HeroStageCard")
  return (
    <div
      data-slot="hero-stage-card"
      className={slots.stageCard({ className })}
      style={stageStep(index, {
        "--hero-stage-float-duration": `${22 + index * 4}s`,
        "--hero-stage-float-x": index % 2 === 0 ? "-1.5%" : "1.8%",
        "--hero-stage-float-y": index % 3 === 0 ? "-2%" : "-1.2%",
        ...style,
      } as React.CSSProperties)}
      {...props}
    />
  )
}

export function HeroSpread({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroSpread")
  return <div data-slot="hero-spread" className={slots.spread({ className })} {...props} />
}

export function HeroSpreadMedia({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroSpreadMedia")
  return <div data-slot="hero-spread-media" className={slots.spreadMedia({ className })} {...props} />
}

export interface HeroSpreadPanelProps extends React.ComponentProps<"div"> {
  tone?: "brand" | "ink"
}

export function HeroSpreadPanel({ tone, className, ...props }: HeroSpreadPanelProps) {
  const { slots } = useHeroContext("HeroSpreadPanel")
  return (
    <div
      data-slot="hero-spread-panel"
      className={slots.spreadPanel({ spreadTone: tone, className })}
      {...props}
    />
  )
}

export interface HeroSpreadIndexProps extends React.ComponentProps<"div"> {
  tone?: "brand" | "ink"
}

export function HeroSpreadIndex({ tone, className, ...props }: HeroSpreadIndexProps) {
  const { slots } = useHeroContext("HeroSpreadIndex")
  return (
    <div
      data-slot="hero-spread-index"
      aria-hidden
      className={slots.spreadIndex({ spreadTone: tone, className })}
      {...props}
    />
  )
}

export function HeroStatement({ className, ...props }: React.ComponentProps<"h1">) {
  const { slots } = useHeroContext("HeroStatement")
  return <h1 data-slot="hero-statement" className={slots.statement({ className })} {...props} />
}

export function HeroSignoff({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroSignoff")
  return <div data-slot="hero-signoff" className={slots.signoff({ className })} {...props} />
}

export function HeroMosaic({ className, ...props }: React.ComponentProps<"div">) {
  const { slots } = useHeroContext("HeroMosaic")
  return <div data-slot="hero-mosaic" className={slots.mosaic({ className })} {...props} />
}

export interface HeroFrameProps extends React.ComponentProps<"div"> {
  tone?: "color" | "mono"
  delay?: number
}

export function HeroFrame({ tone, delay = 0, className, style, ...props }: HeroFrameProps) {
  const { slots } = useHeroContext("HeroFrame")
  return (
    <div
      data-slot="hero-frame"
      className={slots.frame({ frameTone: tone, className })}
      style={{ animationDelay: `${delay}ms`, ...style }}
      {...props}
    />
  )
}
