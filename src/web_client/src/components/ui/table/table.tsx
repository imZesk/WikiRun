// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { createContext } from "@/lib/create-context"
import { useDensity } from "@/lib/density"
import { tv, type VariantProps } from "@/lib/tv"
import { cn } from "@/lib/utils"

const rowChips = [
  "[&_th]:border-b-0 [&_td]:border-b-0",
  "[&_tbody>tr]:bg-transparent! [&_tbody>tr>td]:transition-colors [&_tbody>tr>td]:duration-fast [&_tbody>tr>td]:ease-out",
  "[&_tbody>tr>td:first-child]:rounded-l-(--table-row-radius) [&_tbody>tr>td:last-child]:rounded-r-(--table-row-radius)",
  "[&_td.sticky]:bg-(--table-surface)",
  "[&_tbody>tr[data-state=selected]>td]:bg-[color-mix(in_oklab,var(--foreground)_5%,var(--table-surface))]",
  "[&_tbody>tr[aria-current=true]>td]:bg-[color-mix(in_oklab,var(--foreground)_5%,var(--table-surface))]",
]

const rowChipHover =
  "[&_tbody>tr:hover>td]:bg-[color-mix(in_oklab,var(--foreground)_4%,var(--table-surface))]"

const rowChipStripe =
  "[&_tbody>tr:nth-child(even):not(:hover):not([data-state=selected])>td]:bg-[color-mix(in_oklab,var(--foreground)_3%,var(--table-surface))]"

export const tableVariants = tv({
  slots: {
    root: "relative w-full overflow-auto",
    table: "w-full border-separate border-spacing-0 text-sm",
    header: "",
    body: [
      "[&>tr[aria-current=true]]:bg-[color-mix(in_oklab,var(--foreground)_5%,var(--table-surface))]",
      "dark:[&>tr[aria-current=true]]:bg-[color-mix(in_oklab,var(--foreground)_9%,var(--table-surface))]",
    ],
    footer: "[&>tr>td]:border-t [&>tr>td]:border-b-0 [&>tr>td]:border-border bg-[color-mix(in_oklab,var(--muted)_50%,var(--table-surface))] font-medium tabular-nums",
    row: "bg-[var(--table-surface)] transition-colors duration-fast ease-out data-[state=selected]:bg-muted",
    head: "px-3 text-left align-middle font-medium text-muted-foreground whitespace-nowrap border-b border-border transition-[height,padding] duration-base ease-out motion-reduce:transition-none",
    cell: [
      "px-3 align-middle whitespace-nowrap border-b border-border transition-[height,padding] duration-base ease-out motion-reduce:transition-none",
      "[tbody>tr:last-child>&]:border-b-0",
    ],
    caption: "mt-4 text-sm text-pretty text-muted-foreground",
  },
  variants: {
    variant: {
      minimal: {
        root: [
          "[--table-surface:var(--surface,var(--background))]",
          "[--table-bleed:max(4px,--spacing(1))]",
          "-m-(--table-bleed) w-[calc(100%+var(--table-bleed)*2)] p-(--table-bleed)",
          "scroll-p-(--table-bleed)",
          "scroll-fade-x has-[td.sticky]:[-webkit-mask-image:none] has-[td.sticky]:[mask-image:none]",
        ],
        table: [
          "[&_tr>*:first-child]:pl-0 [&_tr>*:last-child]:pr-0",
          "[&_tr>.sticky:first-child]:shadow-[calc(var(--table-bleed)*-1)_0_0_var(--table-surface)]",
          "[&_tr>.sticky:last-child]:shadow-[var(--table-bleed)_0_0_var(--table-surface)]",
        ],
      },
      container: {
        root: "rounded-xl text-card-foreground ring-1 ring-border [--table-surface:var(--surface,var(--background))]",
      },
      "full-bleed": {
        root: [
          "[--table-surface:var(--surface,var(--background))] [--table-edge:var(--card-inset,var(--page-inset,0px))] [--table-inset:var(--card-inset,var(--page-inset,calc(var(--spacing)*4)))]",
          "mx-[calc(var(--table-edge)*-1)] w-[calc(100%+var(--table-edge)*2)]",
          /* Last thing in a card: bleed through the card's bottom padding too, so the card ends on
             the last row (card padding-y equals --card-inset on both densities). */
          "[[data-slot=card-content]:last-child>&:last-child]:-mb-(--card-inset) [[data-slot=card-content]:last-child>&:last-child]:rounded-b-xl",
          "scroll-fade-x has-[td.sticky]:[-webkit-mask-image:none] has-[td.sticky]:[mask-image:none]",
        ],
        table: "[&_tr>*:first-child]:pl-(--table-inset) [&_tr>*:last-child]:pr-(--table-inset)",
      },
      rounded: {
        root: [
          "[--table-surface:var(--surface,var(--background))] [--table-row-radius:var(--radius-md)]",
          "[--table-bleed:calc(var(--spacing)*3)]",
          "-mx-(--table-bleed) -my-1 w-[calc(100%+var(--table-bleed)*2)] px-(--table-bleed) py-1",
          "scroll-fade-x has-[td.sticky]:[-webkit-mask-image:none] has-[td.sticky]:[mask-image:none]",
        ],
        table: rowChips,
      },
      inset: {
        root: [
          "rounded-xl bg-[var(--table-surface)] p-1.5 text-card-foreground ring-1 ring-border",
          "[--table-surface:var(--surface,var(--background))] [--table-row-radius:calc(var(--radius-xl)-var(--spacing)*1.5)]",
        ],
        table: rowChips,
      },
      separated: {
        root: [
          "[--table-surface:var(--surface,var(--background))] [--table-row-radius:var(--radius-lg)]",
          "-my-2 py-0.5",
        ],
        table: [
          "border-spacing-y-2",
          ...rowChips,
          "[&_tbody>tr>td]:bg-(--table-surface)",
          "[&_tbody>tr>td]:shadow-[inset_0_1px_0_0_var(--border),inset_0_-1px_0_0_var(--border)]",
          "[&_tbody>tr>td:first-child]:shadow-[inset_1px_0_0_0_var(--border),inset_0_1px_0_0_var(--border),inset_0_-1px_0_0_var(--border)]",
          "[&_tbody>tr>td:last-child]:shadow-[inset_-1px_0_0_0_var(--border),inset_0_1px_0_0_var(--border),inset_0_-1px_0_0_var(--border)]",
        ],
      },
    },
    density: {
      comfortable: { root: "[--table-head-h:--spacing(12)]", head: "h-12 px-4", cell: "h-12 px-4 py-3" },
      compact: { root: "[--table-head-h:--spacing(9)]", head: "h-9 px-3", cell: "h-9 px-3 py-1.5" },
    },
    striped: {
      true: { body: "[&>tr:nth-child(even):not(:hover):not([data-state=selected]):not([aria-current=true])]:bg-[color-mix(in_oklab,var(--muted)_40%,var(--table-surface))]" },
      false: {},
    },
    hoverable: {
      true: {
        body: [
          "[&>tr:hover]:bg-[color-mix(in_oklab,var(--muted)_50%,var(--table-surface))]",
          "[&>tr[aria-current=true]:hover]:bg-[color-mix(in_oklab,var(--foreground)_7%,var(--table-surface))]",
          "dark:[&>tr[aria-current=true]:hover]:bg-[color-mix(in_oklab,var(--foreground)_12%,var(--table-surface))]",
        ],
      },
      false: {},
    },
    stickyHeader: {
      true: {
        root: "scroll-pt-[calc(var(--table-head-h)+var(--table-bleed,4px))]",
        head: "sticky top-[calc(var(--table-bleed,0px)*-1)] z-20 bg-[var(--table-surface)]",
      },
      false: {},
    },
  },
  compoundVariants: [
    { variant: ["rounded", "inset", "separated"], hoverable: true, class: { table: rowChipHover } },
    { variant: ["rounded", "inset"], striped: true, class: { table: rowChipStripe } },
  ],
  defaultVariants: {
    variant: "minimal",
    density: "compact",
    striped: false,
    hoverable: true,
    stickyHeader: false,
  },
})

type TableSlots = ReturnType<typeof tableVariants>
const [TableProvider, useTableContext] = createContext<{ slots: TableSlots }>("Table")

const alignClass = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
} as const

type Align = keyof typeof alignClass

function stickyClass(sticky: "left" | "right" | undefined, surface: "head" | "cell") {
  if (!sticky) return undefined
  const z = surface === "head" ? "z-30 bg-[var(--table-surface)]" : "z-10 bg-inherit"
  return sticky === "left"
    ? cn("sticky left-0 border-r border-border", z)
    : cn("sticky right-0 border-l border-border", z)
}

export interface TableProps
  extends React.ComponentProps<"table">,
    VariantProps<typeof tableVariants> {
  variant?: "minimal" | "container" | "full-bleed" | "rounded" | "inset" | "separated"
  containerProps?: React.ComponentProps<"div">
}

export function Table({
  className,
  variant,
  density,
  striped,
  hoverable,
  stickyHeader,
  containerProps,
  ...props
}: TableProps) {
  const slots = tableVariants({
    variant,
    density: useDensity(density),
    striped,
    hoverable,
    stickyHeader,
  })
  const { className: containerClassName, ...restContainer } = containerProps ?? {}
  return (
    <TableProvider slots={slots}>
      <div
        data-slot="table-container"
        className={slots.root({ className: containerClassName })}
        {...restContainer}
      >
        <table data-slot="table" className={slots.table({ className })} {...props} />
      </div>
    </TableProvider>
  )
}

export function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  const { slots } = useTableContext("TableHeader")
  return <thead data-slot="table-header" className={slots.header({ className })} {...props} />
}

export function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  const { slots } = useTableContext("TableBody")
  return <tbody data-slot="table-body" className={slots.body({ className })} {...props} />
}

export function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  const { slots } = useTableContext("TableFooter")
  return <tfoot data-slot="table-footer" className={slots.footer({ className })} {...props} />
}

export type TableRowReveal = "enter" | "open" | "closed"

const RowRevealContext = React.createContext<TableRowReveal | undefined>(undefined)

export interface TableRowProps extends React.ComponentProps<"tr"> {
  selected?: boolean
  current?: boolean
  reveal?: TableRowReveal
}

export function TableRow({ className, selected, current, reveal, ...props }: TableRowProps) {
  const { slots } = useTableContext("TableRow")
  const row = (
    <tr
      data-slot="table-row"
      data-state={selected ? "selected" : undefined}
      data-reveal={reveal}
      aria-current={current ? "true" : undefined}
      inert={reveal === "closed" || undefined}
      className={slots.row({ className })}
      {...props}
    />
  )
  return reveal ? <RowRevealContext.Provider value={reveal}>{row}</RowRevealContext.Provider> : row
}

const revealCell = [
  "transition-[height,padding,border-width] duration-slow ease-drawer",
  "data-[reveal=closed]:h-0 data-[reveal=closed]:py-0 data-[reveal=closed]:border-b-0 data-[reveal=closed]:duration-base",
  "data-[reveal=enter]:starting:h-0 data-[reveal=enter]:starting:py-0 data-[reveal=enter]:starting:border-b-0",
  "motion-reduce:transition-none",
]

const revealBody = [
  "grid grid-rows-[1fr] opacity-100 transition-[grid-template-rows,opacity] duration-slow ease-drawer",
  "data-[reveal=closed]:grid-rows-[0fr] data-[reveal=closed]:opacity-0 data-[reveal=closed]:duration-base",
  "data-[reveal=enter]:starting:grid-rows-[0fr] data-[reveal=enter]:starting:opacity-0",
  "motion-reduce:transition-[opacity] motion-reduce:duration-fast motion-reduce:ease-linear",
]

export interface TableHeadProps extends React.ComponentProps<"th"> {
  align?: Align
  sticky?: "left" | "right"
}

export function TableHead({ className, align, sticky, ...props }: TableHeadProps) {
  const { slots } = useTableContext("TableHead")
  return (
    <th
      data-slot="table-head"
      className={slots.head({
        className: cn(align && alignClass[align], stickyClass(sticky, "head"), className),
      })}
      {...props}
    />
  )
}

export interface TableCellProps extends React.ComponentProps<"td"> {
  align?: Align
  numeric?: boolean
  sticky?: "left" | "right"
}

export function TableCell({ className, align, numeric, sticky, children, ...props }: TableCellProps) {
  const { slots } = useTableContext("TableCell")
  const reveal = React.useContext(RowRevealContext)
  return (
    <td
      data-slot="table-cell"
      data-reveal={reveal}
      className={slots.cell({
        className: cn(
          align && alignClass[align],
          numeric && "text-right tabular-nums",
          stickyClass(sticky, "cell"),
          reveal && revealCell,
          className,
        ),
      })}
      {...props}
    >
      {reveal ? (
        <div data-reveal={reveal} className={cn(revealBody)}>
          <div className="min-h-0 overflow-clip [overflow-clip-margin:4px]">{children}</div>
        </div>
      ) : (
        children
      )}
    </td>
  )
}

export function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  const { slots } = useTableContext("TableCaption")
  return <caption data-slot="table-caption" className={slots.caption({ className })} {...props} />
}

export function TableCellText({
  primary,
  secondary,
  className,
}: {
  primary: React.ReactNode
  secondary?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <span className="font-medium text-foreground">{primary}</span>
      {secondary != null && (
        <span className="text-xs text-muted-foreground">{secondary}</span>
      )}
    </div>
  )
}

export function TableEmpty({
  colSpan,
  children = "No results.",
  className,
}: {
  colSpan: number
  children?: React.ReactNode
  className?: string
}) {
  return (
    <TableRow>
      <TableCell
        colSpan={colSpan}
        className={cn("h-24 text-center text-muted-foreground", className)}
      >
        {children}
      </TableCell>
    </TableRow>
  )
}
