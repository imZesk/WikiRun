"use client"

import * as React from "react"

import { tv, type VariantProps } from "@/lib/tv"

/**
 * The typed part of a match.
 * - `fill` (default): a faint ink layer behind the match, never brand. Translucent, so it stays
 *   one step off whatever is under it, the active row's wash included, and keeps its rounding
 *   across a line break. The weight never changes, so nothing reflows as you type.
 * - `weight`: semibold full ink with no layer, for surfaces that can't take another fill.
 */
export const highlightMatchVariants = tv({
  variants: {
    variant: {
      // Full ink, so a match in a muted row (a sidebar, a secondary line) still lifts out.
      fill: "-mx-px rounded-sm bg-foreground/12 px-px text-foreground box-decoration-clone",
      weight: "bg-transparent font-semibold text-foreground",
    },
  },
  defaultVariants: { variant: "fill" },
})

/** A character folded the way the filters fold it: no accents, no case. */
function foldChar(char: string) {
  return char.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
}

/**
 * Where each word of `query` appears in `text`, as merged `[start, end)` ranges into the
 * original string. Accents and case are ignored, so "camion" finds "Camión".
 */
export function matchRanges(text: string, query: string): Array<[number, number]> {
  const terms = query.trim().split(/\s+/).map((term) => [...term].map(foldChar).join("")).filter(Boolean)
  if (!terms.length || !text) return []

  // Fold char by char so every folded index maps back to the character it came from.
  let folded = ""
  const origin: number[] = []
  let index = 0
  for (const char of text) {
    const f = foldChar(char)
    for (let i = 0; i < f.length; i++) origin.push(index)
    folded += f
    index += char.length
  }
  origin.push(index)

  const ranges: Array<[number, number]> = []
  for (const term of terms) {
    let from = folded.indexOf(term)
    while (from !== -1) {
      const lastChar = origin[from + term.length - 1]
      ranges.push([origin[from], lastChar + (text.codePointAt(lastChar)! > 0xffff ? 2 : 1)])
      from = folded.indexOf(term, from + term.length)
    }
  }
  ranges.sort((a, b) => a[0] - b[0])

  const merged: Array<[number, number]> = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([...range])
  }
  return merged
}

const HighlightQueryContext = React.createContext("")

/** Hands the live query to every `HighlightMatch` below it. Search lists mount this for you. */
export function HighlightQueryProvider({ query, children }: { query: string; children?: React.ReactNode }) {
  return <HighlightQueryContext.Provider value={query}>{children}</HighlightQueryContext.Provider>
}

export interface HighlightMatchProps
  extends Omit<React.ComponentProps<"mark">, "children">,
    VariantProps<typeof highlightMatchVariants> {
  /** The text to search in. Anything that is not a string or number renders untouched. */
  children?: React.ReactNode
  /** What was typed. Defaults to the query of the search list around it. */
  query?: string
}

export function HighlightMatch({ children, query, variant, className, ...props }: HighlightMatchProps) {
  const contextQuery = React.useContext(HighlightQueryContext)
  if (typeof children !== "string" && typeof children !== "number") return children
  const text = String(children)
  const ranges = matchRanges(text, query ?? contextQuery)
  // One inline box, matched or not: inside a flex row the bare text and each mark would be
  // separate flex items, and the row's gap would split the word.
  if (!ranges.length) return <span data-slot="highlight-match-text">{text}</span>

  const parts: React.ReactNode[] = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (start > cursor) parts.push(text.slice(cursor, start))
    parts.push(
      <mark key={start} data-slot="highlight-match" className={highlightMatchVariants({ variant, className })} {...props}>
        {text.slice(start, end)}
      </mark>,
    )
    cursor = end
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return <span data-slot="highlight-match-text">{parts}</span>
}

/**
 * Wraps the top-level text of a row in `HighlightMatch`. Elements pass through untouched: a row
 * that nests its label marks it itself with a bare `<HighlightMatch>`.
 */
export function highlightChildren(children: React.ReactNode): React.ReactNode {
  if (typeof children === "string" || typeof children === "number") return <HighlightMatch>{children}</HighlightMatch>
  if (!Array.isArray(children)) return children
  return React.Children.map(children, (child) =>
    typeof child === "string" || typeof child === "number" ? <HighlightMatch>{child}</HighlightMatch> : child,
  )
}
