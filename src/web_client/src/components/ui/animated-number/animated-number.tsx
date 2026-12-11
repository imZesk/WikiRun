// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { tv } from "@/lib/tv"

export const animatedNumberVariants = tv({
  slots: {
    root: "relative inline-block whitespace-pre align-bottom tabular-nums",
    cell: "relative inline-block data-[digit=false]:[font-variant-numeric:normal]",
    reader: "sr-only",
    incoming: "block",
    outgoing: "absolute top-0 right-0 block opacity-0 number-roll-out",
  },
})

const MAX_STAGGER_STEPS = 6

const NO_GLYPH = "\u200B"

type Cell = {
  pos: number
  char: string
  prev: string | null
  step: number
}

const isText = (v: React.ReactNode): v is string | number =>
  typeof v === "string" || typeof v === "number"

function splitCells(value: React.ReactNode, prev: React.ReactNode | null): Cell[] | null {
  if (!isText(value)) return null
  if (prev !== null && !isText(prev)) return null

  const next = Array.from(String(value))
  const old = prev === null ? null : Array.from(String(prev))
  const length = Math.max(next.length, old?.length ?? 0)

  const cells: Cell[] = []
  for (let pos = length - 1; pos >= 0; pos--) {
    const char = next[next.length - 1 - pos] ?? ""
    const before = old ? (old[old.length - 1 - pos] ?? "") : null
    cells.push({ pos, char, prev: before !== null && before !== char ? before : null, step: 0 })
  }

  const changed = cells.filter((c) => c.prev !== null)
  const spread = changed.length > 1 ? Math.min(1, MAX_STAGGER_STEPS / (changed.length - 1)) : 0
  changed.forEach((c, i) => {
    c.step = i * spread
  })

  return cells
}

const delayStyle = (step: number): React.CSSProperties => ({
  animationDelay: `calc(var(--number-roll-stagger) * ${step})`,
})

export interface AnimatedNumberProps extends React.ComponentProps<"span"> {
  value: React.ReactNode
}

export function AnimatedNumber({ value, className, ...props }: AnimatedNumberProps) {
  const { root, cell, reader, incoming, outgoing } = animatedNumberVariants()

  const [state, setState] = React.useState<{
    value: React.ReactNode
    prev: React.ReactNode | null
    seq: number
  }>(() => ({ value, prev: null, seq: 0 }))

  if (!Object.is(state.value, value)) {
    setState((s) => ({ value, prev: s.value, seq: s.seq + 1 }))
  }

  const clearPrev = () => setState((s) => ({ ...s, prev: null }))

  const cells = splitCells(state.value, state.prev)
  const last = cells?.filter((c) => c.prev !== null).at(-1)

  return (
    <span data-slot="animated-number" className={root({ className })} {...props}>
      {cells && <span className={reader()}>{String(state.value)}</span>}
      {cells
        ? cells.map((c) => (
            <span key={c.pos} aria-hidden data-digit={/\d/.test(c.char)} className={cell()}>
              <span
                key={c.prev !== null ? `in-${state.seq}` : "in"}
                className={incoming({ className: c.prev !== null ? "number-roll-in" : undefined })}
                style={c.prev !== null ? delayStyle(c.step) : undefined}
              >
                {c.char === "" ? NO_GLYPH : c.char}
              </span>
              {c.prev !== null && (
                <span
                  key={`out-${state.seq}`}
                  aria-hidden
                  className={outgoing()}
                  style={delayStyle(c.step)}
                  onAnimationEnd={c === last ? clearPrev : undefined}
                >
                  {c.prev}
                </span>
              )}
            </span>
          ))
        : [
            <span
              key={`in-${state.seq}`}
              className={incoming({
                className: state.seq > 0 ? "number-roll-in" : undefined,
              })}
            >
              {state.value}
            </span>,
            state.prev != null && (
              <span key={`out-${state.seq}`} aria-hidden className={outgoing()} onAnimationEnd={clearPrev}>
                {state.prev}
              </span>
            ),
          ]}
    </span>
  )
}
