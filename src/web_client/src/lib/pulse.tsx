"use client"

import * as React from "react"

import { tv, type VariantProps } from "@/lib/tv"

export const ringPulse = tv({
  base: "pointer-events-none absolute rounded-[inherit] animate-ring-pulse motion-reduce:animate-ring-pulse-fade motion-reduce:focus-ring",
  variants: {
    edge: {
      border: "-inset-px",
      flush: "inset-0",
    },
  },
  defaultVariants: { edge: "border" },
})

export type RingPulseEdge = NonNullable<VariantProps<typeof ringPulse>["edge"]>

export interface RingPulseProps {
  n: number
  onDone: () => void
  slot: string
  edge?: RingPulseEdge
  className?: string
}

export function RingPulse({ n, onDone, slot, edge, className }: RingPulseProps) {
  if (!n) return null
  return (
    <span
      key={n}
      aria-hidden
      data-slot={slot}
      data-pulse=""
      className={ringPulse({ edge, className })}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onDone()
      }}
    />
  )
}

const OFF_STATES = new Set(["unchecked", "off"])

export function pulseOnTurnOn<E extends React.MouseEvent<HTMLElement>>(fire: () => void, handler?: (event: E) => void) {
  return (event: E) => {
    handler?.(event)
    if (!event.defaultPrevented && OFF_STATES.has(event.currentTarget.dataset.state ?? "")) fire()
  }
}

export function PressPulse({ slot, edge, className }: UsePulseOptions) {
  const [node, fire] = usePulse({ slot, edge, className })
  const anchor = React.useRef<HTMLSpanElement>(null)
  React.useEffect(() => {
    const target = anchor.current?.parentElement
    if (!target) return
    const onClick = () => {
      if (target.getAttribute("aria-pressed") === "false") fire()
    }
    target.addEventListener("click", onClick)
    return () => target.removeEventListener("click", onClick)
  }, [fire])
  return (
    <>
      <span ref={anchor} hidden data-pulse="" />
      {node}
    </>
  )
}

export interface UsePulseOptions {
  slot: string
  edge?: RingPulseEdge
  className?: string
}

export function usePulse({ slot, edge, className }: UsePulseOptions) {
  const [n, setN] = React.useState(0)
  const fire = React.useCallback(() => setN((k) => k + 1), [])
  const done = React.useCallback(() => setN(0), [])
  const node = <RingPulse n={n} onDone={done} slot={slot} edge={edge} className={className} />
  return [node, fire] as const
}
