// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import {
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getGroupedRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type CellContext,
  type Column,
  type ColumnDef,
  type ColumnFiltersState,
  type GroupingState,
  type PaginationState,
  type Row,
  type RowData,
  type RowSelectionState,
  type SortingState,
  type Table as TanstackTable,
  type Updater,
  type VisibilityState,
} from "@tanstack/react-table"
import { CaretDown, CaretUpDown, CaretRight, Info } from "koala-icons"

import { useDensity, type Density } from "@/lib/density"
import { prefersReducedMotion } from "@/lib/motion"
import { Spinner } from "@/components/ui/spinner"
import { Stagger } from "@/lib/stagger"
import { cn } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Card,
  CardHeader,
  CardAction,
  CardContent,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
  type TableRowReveal,
} from "@/components/ui/table"
import { Pagination } from "@/components/ui/pagination"
import { TabsContent } from "@/components/ui/tabs"
import { Tooltip } from "@/components/ui/tooltip"
import { Toggletip } from "@/components/ui/toggletip"
import { hitBox } from "@/lib/hit-area"
import { DataTableEmpty } from "./data-table-empty"
import { useDataTableTabs } from "./data-table-tabs"
import {
  DataTableToolbar,
  DataTableToolbarSection,
  DataTableSearch,
} from "./data-table-toolbar"
import {
  DataTableViewOptions,
  columnLabel,
  type DataTableLayout,
} from "./data-table-view-options"
import {
  DataTableFacetedFilter,
  DataTableActiveFilters,
  type DataTableFilterField,
} from "./data-table-faceted-filter"
import { DataTableSelectionBar } from "./data-table-selection-bar"
import {
  DataTableGrip,
  moveItem,
  reorderShift,
  reorderTransition,
  useReorder,
} from "./data-table-reorder"

declare module "@tanstack/react-table" {
  interface ColumnMeta<TData extends RowData, TValue> {
    sticky?: "left" | "right"
    align?: "left" | "center" | "right"
    numeric?: boolean
    label?: string
    className?: string
    headerTooltip?: React.ReactNode
    cellTooltip?: (context: CellContext<TData, TValue>) => React.ReactNode
  }
}

export interface DataTableRowReorder<TData> {
  row: Row<TData>
  fromIndex: number
  toIndex: number
}

export interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  getRowId?: (row: TData, index: number) => string

  onRowClick?: (
    row: Row<TData>,
    event: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
  ) => void
  activeRowId?: string | null

  enableSorting?: boolean
  initialSorting?: SortingState
  sorting?: SortingState
  enableRowSelection?: boolean
  rowSelection?: RowSelectionState
  onRowSelectionChange?: (selection: RowSelectionState) => void
  enableGrouping?: boolean
  initialGrouping?: GroupingState

  onRowReorder?: (event: DataTableRowReorder<TData>) => void
  enableColumnOrdering?: boolean
  initialColumnOrder?: string[]
  onColumnOrderChange?: (order: string[]) => void
  enablePagination?: boolean
  pageSize?: number
  pageSizeOptions?: number[]

  toolbar?: boolean
  searchable?: boolean
  searchPlaceholder?: string
  globalFilter?: string
  toolbarActions?: React.ReactNode
  viewOptions?: boolean
  columnVisibility?: VisibilityState
  onColumnVisibilityChange?: (visibility: VisibilityState) => void
  filters?: DataTableFilterField[]

  enableCardLayout?: boolean
  layout?: DataTableLayout
  defaultLayout?: DataTableLayout
  onLayoutChange?: (layout: DataTableLayout) => void
  renderCard?: (row: Row<TData>) => React.ReactNode

  loading?: boolean
  loadingRows?: number

  onLoadMore?: () => void
  hasMore?: boolean
  loadingMore?: boolean

  renderSubRow?: (row: Row<TData>) => React.ReactNode
  getRowCanExpand?: (row: Row<TData>) => boolean

  renderSelectionActions?: (rows: Row<TData>[], table: TanstackTable<TData>) => React.ReactNode

  manualSorting?: boolean
  manualFiltering?: boolean
  manualPagination?: boolean
  pageCount?: number
  rowCount?: number
  onSortingChange?: (sorting: SortingState) => void
  onPaginationChange?: (pagination: PaginationState) => void
  onColumnFiltersChange?: (filters: ColumnFiltersState) => void
  onGlobalFilterChange?: (value: string) => void
  onDisplayedRowsChange?: (rows: Row<TData>[]) => void

  persistKey?: string

  variant?: "minimal" | "container" | "full-bleed" | "rounded" | "inset" | "separated"
  density?: Density
  striped?: boolean
  hoverable?: boolean
  stickyHeader?: boolean
  emptyState?: React.ReactNode
  className?: string
  containerClassName?: string
}

const SELECT_COLUMN_ID = "__select__"
const EXPAND_COLUMN_ID = "__expand__"
const REORDER_COLUMN_ID = "__reorder__"
const UTILITY_COLUMN_IDS = new Set<string>([SELECT_COLUMN_ID, EXPAND_COLUMN_ID, REORDER_COLUMN_ID])
const PERSIST_PREFIX = "koala-data-table:"

type DropEdge = "before" | "after"

const escapeId = (value: string) =>
  typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value

function useTableState<T>(
  controlled: T | undefined,
  initial: T | (() => T),
  onChange: ((value: T) => void) | undefined,
) {
  const [own, setOwn] = React.useState<T>(initial)
  const isControlled = controlled !== undefined
  const value = isControlled ? controlled : own

  const latestRef = React.useRef({ controlled, onChange })
  React.useLayoutEffect(() => {
    latestRef.current = { controlled, onChange }
  })

  const reportedRef = React.useRef(own)
  React.useEffect(() => {
    if (Object.is(reportedRef.current, own)) return
    reportedRef.current = own
    if (!isControlled) latestRef.current.onChange?.(own)
  }, [own, isControlled])

  const setValue = React.useCallback((updater: Updater<T>) => {
    const { controlled: current, onChange: notify } = latestRef.current
    if (current === undefined) {
      setOwn(updater)
      return
    }
    notify?.(typeof updater === "function" ? (updater as (old: T) => T)(current) : updater)
  }, [])

  return [value, setValue] as const
}

function keyed(node: React.ReactNode, key: string) {
  return React.isValidElement(node) && node.key == null ? React.cloneElement(node, { key }) : node
}

function defaultPageSizeOptions(pageSize: number) {
  const pages = [pageSize, pageSize * 2, pageSize * 3]
  return [...pages, ...[50, 100].filter((size) => size > pages[2]!)]
}

const ROW_CONTROL_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  "[contenteditable=true]",
  "[role=button]",
  "[role=link]",
  "[role=checkbox]",
  "[role=radio]",
  "[role=switch]",
  "[role=menuitem]",
  "[role=menuitemcheckbox]",
  "[role=menuitemradio]",
  "[role=option]",
  "[role=combobox]",
  "[role=slider]",
  "[role=tab]",
  "[role=textbox]",
].join(",")

export function DataTable<TData, TValue>({
  columns,
  data,
  getRowId,
  onRowClick,
  activeRowId,
  enableSorting = false,
  initialSorting = [],
  sorting: sortingProp,
  enableRowSelection = false,
  rowSelection: rowSelectionProp,
  onRowSelectionChange,
  enableGrouping = false,
  initialGrouping = [],
  onRowReorder,
  enableColumnOrdering = false,
  initialColumnOrder,
  onColumnOrderChange,
  enablePagination = false,
  pageSize = 8,
  pageSizeOptions,
  toolbar = false,
  searchable = false,
  searchPlaceholder = "Search for anything",
  globalFilter: globalFilterProp,
  toolbarActions,
  viewOptions = false,
  columnVisibility: columnVisibilityProp,
  onColumnVisibilityChange,
  filters,
  enableCardLayout = false,
  layout: layoutProp,
  defaultLayout = "rows",
  onLayoutChange,
  renderCard,
  renderSubRow,
  getRowCanExpand,
  renderSelectionActions,
  manualSorting = false,
  manualFiltering = false,
  manualPagination = false,
  pageCount,
  rowCount,
  onSortingChange,
  onPaginationChange,
  onColumnFiltersChange,
  onGlobalFilterChange,
  onDisplayedRowsChange,
  loading = false,
  loadingRows = 5,
  onLoadMore,
  hasMore = false,
  loadingMore = false,
  persistKey,
  variant,
  density,
  striped,
  hoverable,
  stickyHeader,
  emptyState,
  className,
  containerClassName,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useTableState<SortingState>(
    sortingProp,
    initialSorting,
    onSortingChange,
  )
  const [grouping, setGrouping] = React.useState<GroupingState>(initialGrouping)
  const [rowSelection, setRowSelection] = useTableState<RowSelectionState>(
    rowSelectionProp,
    {},
    onRowSelectionChange,
  )
  const [columnVisibility, setColumnVisibility] = useTableState<VisibilityState>(
    columnVisibilityProp,
    {},
    onColumnVisibilityChange,
  )
  const [pagination, setPagination] = useTableState<PaginationState>(
    undefined,
    () => ({ pageIndex: 0, pageSize }),
    onPaginationChange,
  )
  const [globalFilter, setGlobalFilter] = useTableState<string>(
    globalFilterProp,
    "",
    onGlobalFilterChange,
  )
  const [columnFilters, setColumnFilters] = useTableState<ColumnFiltersState>(
    undefined,
    [],
    onColumnFiltersChange,
  )
  const [columnOrder, setColumnOrder] = useTableState<string[]>(
    undefined,
    initialColumnOrder ?? [],
    onColumnOrderChange,
  )
  const [layout, setLayout] = useTableState<DataTableLayout>(
    layoutProp,
    defaultLayout,
    onLayoutChange,
  )
  const resolvedDensity = useDensity(density)

  const [persistHydrated, setPersistHydrated] = React.useState(false)
  React.useEffect(() => {
    if (!persistKey) return
    try {
      const raw = window.localStorage.getItem(`${PERSIST_PREFIX}${persistKey}`)
      if (raw) {
        const saved = JSON.parse(raw) as {
          columnVisibility?: VisibilityState
          columnOrder?: string[]
          sorting?: SortingState
          layout?: DataTableLayout
          pageSize?: number
        }
        if (saved.columnVisibility) setColumnVisibility(saved.columnVisibility)
        if (saved.columnOrder) setColumnOrder(saved.columnOrder)
        if (saved.sorting) setSorting(saved.sorting)
        if (saved.layout) setLayout(saved.layout)
        if (saved.pageSize) setPagination((prev) => ({ ...prev, pageSize: saved.pageSize! }))
      }
    } catch {
    }
    setPersistHydrated(true)
  }, [persistKey, setColumnVisibility, setColumnOrder, setSorting, setLayout, setPagination])

  React.useEffect(() => {
    if (!persistKey || !persistHydrated) return
    try {
      window.localStorage.setItem(
        `${PERSIST_PREFIX}${persistKey}`,
        JSON.stringify({
          columnVisibility,
          columnOrder,
          sorting,
          layout,
          pageSize: pagination.pageSize,
        }),
      )
    } catch {
    }
  }, [
    persistKey,
    persistHydrated,
    columnVisibility,
    columnOrder,
    sorting,
    layout,
    pagination.pageSize,
  ])

  const showExpander = renderSubRow != null && !enableGrouping
  const reorderRows = onRowReorder != null

  const tableColumns = React.useMemo<ColumnDef<TData, TValue>[]>(() => {
    const leading: ColumnDef<TData, TValue>[] = []

    if (reorderRows) {
      leading.push({
        id: REORDER_COLUMN_ID,
        enableSorting: false,
        enableHiding: false,
        enableGrouping: false,
        meta: { className: "w-0 pr-0" },
        header: () => <span className="sr-only">Reorder</span>,
        cell: () => null,
      })
    }

    if (showExpander) {
      leading.push({
        id: EXPAND_COLUMN_ID,
        enableSorting: false,
        enableHiding: false,
        enableGrouping: false,
        meta: { className: "w-0 pr-0" },
        header: () => <span className="sr-only">Expand</span>,
        cell: ({ row }) =>
          row.getCanExpand() ? (
            <button
              type="button"
              onClick={row.getToggleExpandedHandler()}
              aria-label={row.getIsExpanded() ? "Collapse row" : "Expand row"}
              aria-expanded={row.getIsExpanded()}
              className="-mx-1 inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-fast ease-out hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
            >
              <CaretRight
                weight="bold"
                className={cn(
                  "size-3.5 caret-turn",
                  row.getIsExpanded() && "rotate-90",
                )}
              />
            </button>
          ) : null,
      })
    }

    if (!enableRowSelection) return [...leading, ...columns]
    const selectionColumn: ColumnDef<TData, TValue> = {
      id: SELECT_COLUMN_ID,
      enableSorting: false,
      enableGrouping: false,
      meta: { align: "center", className: "w-0 pr-0" },
      header: ({ table }) => (
        <Checkbox
          size="sm"
          checked={
            table.getIsAllPageRowsSelected()
              ? true
              : table.getIsSomePageRowsSelected()
                ? "indeterminate"
                : false
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all rows"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          size="sm"
          checked={row.getIsSelected()}
          disabled={!row.getCanSelect()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select row"
        />
      ),
    }
    return [...leading, selectionColumn, ...columns]
  }, [columns, enableRowSelection, showExpander, reorderRows])

  const hasFilters = (filters?.length ?? 0) > 0
  const searching = searchable || globalFilterProp !== undefined
  const filteringEnabled = searching || hasFilters
  const showExpansion = enableGrouping || renderSubRow != null

  const table = useReactTable<TData>({
    data,
    columns: tableColumns,
    state: {
      sorting,
      grouping,
      rowSelection,
      columnVisibility,
      ...(enableColumnOrdering && { columnOrder }),
      ...(enablePagination && { pagination }),
      ...(searching && { globalFilter }),
      ...(filteringEnabled && { columnFilters }),
    },
    getRowId,
    enableSorting,
    enableRowSelection,
    enableGrouping,
    manualSorting,
    manualFiltering,
    manualPagination,
    autoResetPageIndex: false,
    ...(manualPagination && {
      pageCount:
        pageCount ?? (rowCount != null ? Math.ceil(rowCount / pagination.pageSize) : undefined),
    }),
    ...(renderSubRow && { getRowCanExpand: getRowCanExpand ?? (() => true) }),
    onGroupingChange: setGrouping,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: setColumnOrder,
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    ...(filteringEnabled && !manualFiltering && { getFilteredRowModel: getFilteredRowModel() }),
    ...(hasFilters && !manualFiltering && {
      getFacetedRowModel: getFacetedRowModel(),
      getFacetedUniqueValues: getFacetedUniqueValues(),
    }),
    ...(enableSorting && !manualSorting && { getSortedRowModel: getSortedRowModel() }),
    ...(enableGrouping && { getGroupedRowModel: getGroupedRowModel() }),
    ...(showExpansion && { getExpandedRowModel: getExpandedRowModel() }),
    ...(enablePagination && !manualPagination && { getPaginationRowModel: getPaginationRowModel() }),
  })

  const tabs = useDataTableTabs()
  const tabValue = tabs?.value

  const didMountRef = React.useRef(false)
  React.useLayoutEffect(() => {
    if (!enablePagination || manualPagination) return
    if (!didMountRef.current) {
      didMountRef.current = true
      return
    }
    if (table.getState().pagination.pageIndex !== 0) table.setPageIndex(0)
  }, [globalFilter, columnFilters, tabValue, enablePagination, manualPagination, table])

  const clientPaged = enablePagination && !manualPagination
  const clientPageCount = clientPaged ? table.getPageCount() : 0
  React.useLayoutEffect(() => {
    if (!clientPaged || loading) return
    const last = Math.max(0, clientPageCount - 1)
    if (pagination.pageIndex > last) table.setPageIndex((index) => Math.min(index, last))
  }, [clientPageCount, pagination.pageIndex, clientPaged, loading, table])

  const selectionControlled = rowSelectionProp !== undefined
  React.useEffect(() => {
    if (selectionControlled) return
    if (manualPagination || manualFiltering || loading || enableGrouping) return
    const { rowsById } = table.getCoreRowModel()
    const stale = Object.keys(rowSelection).filter((id) => !(id in rowsById))
    if (stale.length === 0) return
    setRowSelection((current) => {
      const next = { ...current }
      for (const id of stale) delete next[id]
      return next
    })
  }, [
    data,
    rowSelection,
    selectionControlled,
    manualPagination,
    manualFiltering,
    loading,
    enableGrouping,
    table,
    setRowSelection,
  ])

  const displayedModel = onDisplayedRowsChange ? table.getSortedRowModel() : null
  const onDisplayedRowsChangeRef = React.useRef(onDisplayedRowsChange)
  const reportedRowsRef = React.useRef<Row<TData>[] | null>(null)
  React.useEffect(() => {
    onDisplayedRowsChangeRef.current = onDisplayedRowsChange
  })
  React.useEffect(() => {
    if (!displayedModel) return
    const rows = displayedModel.flatRows.filter((row) => !row.getIsGrouped())
    const last = reportedRowsRef.current
    const same =
      last != null &&
      last.length === rows.length &&
      last.every((row, index) => row.id === rows[index]!.id && row.original === rows[index]!.original)
    if (same) return
    reportedRowsRef.current = rows
    onDisplayedRowsChangeRef.current?.(rows)
  }, [displayedModel])

  const containerRef = React.useRef<HTMLDivElement>(null)
  const [reorderMessage, setReorderMessage] = React.useState("")

  const rowReorderLock =
    sorting.length > 0
      ? "Clear the sort to reorder rows"
      : grouping.length > 0
        ? "Clear the grouping to reorder rows"
        : undefined

  const commitRowMove = (dragId: string, targetId: string, edge: DropEdge) => {
    if (!onRowReorder || rowReorderLock || dragId === targetId) return
    const { rowsById, rows } = table.getRowModel()
    const dragged = rowsById[dragId]
    const target = rowsById[targetId]
    if (!dragged || !target) return
    const fromIndex = dragged.index
    let toIndex = edge === "before" ? target.index : target.index + 1
    if (fromIndex < toIndex) toIndex -= 1
    if (toIndex === fromIndex) return
    onRowReorder({ row: dragged, fromIndex, toIndex })
    const order = rows.map((row) => row.id)
    let place = order.indexOf(targetId) + (edge === "before" ? 0 : 1)
    if (order.indexOf(dragId) < place) place -= 1
    setReorderMessage(`Row moved to position ${place + 1} of ${order.length}.`)
  }

  const nudgeRow = (rowId: string, direction: -1 | 1) => {
    const rows = table.getRowModel().rows
    const neighbour = rows[rows.findIndex((row) => row.id === rowId) + direction]
    if (!neighbour) return
    commitRowMove(rowId, neighbour.id, direction === -1 ? "before" : "after")
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          `[data-slot="data-table-row-grip"][data-id="${escapeId(rowId)}"]`,
        )
        ?.focus()
    })
  }

  const canOrderColumn = (column: Column<TData, unknown>) =>
    enableColumnOrdering &&
    !UTILITY_COLUMN_IDS.has(column.id) &&
    column.columnDef.meta?.sticky == null &&
    columnLabel(column) !== undefined

  const commitColumnMove = (dragId: string, targetId: string, edge: DropEdge) => {
    if (dragId === targetId) return
    const saved = table.getState().columnOrder
    const order = saved.length > 0 ? [...saved] : table.getAllLeafColumns().map((c) => c.id)
    const fromIndex = order.indexOf(dragId)
    const targetIndex = order.indexOf(targetId)
    if (fromIndex === -1 || targetIndex === -1) return
    let toIndex = edge === "before" ? targetIndex : targetIndex + 1
    if (fromIndex < toIndex) toIndex -= 1
    if (toIndex === fromIndex) return
    const next = moveItem(order, fromIndex, toIndex)
    table.setColumnOrder(next)
    const moved = table.getColumn(dragId)
    const visible = next.filter((id) => {
      const column = table.getColumn(id)
      return column != null && !UTILITY_COLUMN_IDS.has(id) && column.getIsVisible()
    })
    const label = (moved && columnLabel(moved)) || "Column"
    setReorderMessage(
      `${label} moved to position ${visible.indexOf(dragId) + 1} of ${visible.length}.`,
    )
  }

  const nudgeColumn = (id: string, direction: -1 | 1) => {
    const movable = table.getVisibleLeafColumns().filter(canOrderColumn)
    const neighbour = movable[movable.findIndex((column) => column.id === id) + direction]
    if (!neighbour) return
    commitColumnMove(id, neighbour.id, direction === -1 ? "before" : "after")
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          `[data-slot="data-table-column-grip"][data-id="${escapeId(id)}"]`,
        )
        ?.focus()
    })
  }

  const rowScrollContainer = () => {
    const el = containerRef.current
    if (!el) return null
    return el.scrollHeight > el.clientHeight ? el : getScrollParent(el)
  }

  const rowDrag = useReorder({
    axis: "y",
    offsetVar: "--row-drag",
    getRoot: () => containerRef.current,
    getScrollContainer: rowScrollContainer,
    getItems: () =>
      table.getRowModel().rows.map((row) => ({
        id: row.id,
        element:
          containerRef.current?.querySelector<HTMLElement>(
            `[data-slot="table-row"][data-row-id="${escapeId(row.id)}"]`,
          ) ?? null,
      })),
    onCommit: (fromIndex, toIndex) => {
      const rows = table.getRowModel().rows
      const dragged = rows[fromIndex]
      const target = rows[toIndex]
      if (!dragged || !target) return
      commitRowMove(dragged.id, target.id, toIndex > fromIndex ? "after" : "before")
    },
  })

  const columnDrag = useReorder({
    axis: "x",
    offsetVar: "--column-drag",
    getRoot: () => containerRef.current,
    getScrollContainer: () => containerRef.current,
    getItems: () =>
      table.getVisibleLeafColumns().map((column) => ({
        id: column.id,
        element:
          containerRef.current?.querySelector<HTMLElement>(
            `[data-slot="table-head"][data-column-id="${escapeId(column.id)}"]`,
          ) ?? null,
      })),
    getBounds: () => {
      const orderable = table
        .getVisibleLeafColumns()
        .map((column, index) => (canOrderColumn(column) ? index : -1))
        .filter((index) => index >= 0)
      return [orderable[0] ?? 0, orderable[orderable.length - 1] ?? 0]
    },
    onCommit: (fromIndex, toIndex) => {
      const columns = table.getVisibleLeafColumns()
      const dragged = columns[fromIndex]
      const target = columns[toIndex]
      if (!dragged || !target) return
      commitColumnMove(dragged.id, target.id, toIndex > fromIndex ? "after" : "before")
    },
  })

  const isDragging = rowDrag.state != null || columnDrag.state != null

  const dragStyle = (
    axis: "x" | "y",
    variable: string,
    lifted: boolean,
    shift: number | null,
    settling: boolean,
  ): React.CSSProperties | undefined => {
    const move = (value: string) =>
      axis === "y" ? `translate3d(0, ${value}, 0)` : `translate3d(${value}, 0, 0)`
    const still = prefersReducedMotion()
    if (lifted) {
      return {
        transform: move(`var(${variable}, 0px)`),
        transition: settling && !still ? reorderTransition : "none",
        willChange: "transform",
      }
    }
    if (shift == null) return undefined
    return { transform: move(`${shift}px`), transition: still ? "none" : reorderTransition }
  }

  const columnIndex = new Map(table.getVisibleLeafColumns().map((column, index) => [column.id, index]))
  const columnDragProps = (id: string) => {
    const state = columnDrag.state
    if (!state) return undefined
    const lifted = state.id === id
    return {
      style: dragStyle("x", "--column-drag", lifted, reorderShift(state, columnIndex.get(id) ?? -1), state.settling),
      lifted,
    }
  }
  const LIFTED_COLUMN_CELL =
    "relative z-20 bg-inherit shadow-[inset_1px_0_0_0_var(--border),inset_-1px_0_0_0_var(--border)]"

  const leafColumnCount = table.getVisibleLeafColumns().length

  const openRowOnClick = (row: Row<TData>, event: React.MouseEvent<HTMLElement>) => {
    if (!onRowClick) return
    const element = event.currentTarget
    const target = event.target as Element
    if (!element.contains(target)) return
    const control = target.closest(ROW_CONTROL_SELECTOR)
    if (control && control !== element && element.contains(control)) return
    const selection = typeof window !== "undefined" ? window.getSelection() : null
    if (selection && !selection.isCollapsed && element.contains(selection.anchorNode)) return
    onRowClick(row, event)
  }

  const openRowOnKey = (row: Row<TData>, event: React.KeyboardEvent<HTMLElement>) => {
    if (!onRowClick || event.key !== "Enter" || event.target !== event.currentTarget) return
    event.preventDefault()
    onRowClick(row, event)
  }

  const openableProps = (row: Row<TData>) =>
    onRowClick && !row.getIsGrouped()
      ? {
          tabIndex: 0,
          onClick: (event: React.MouseEvent<HTMLElement>) => openRowOnClick(row, event),
          onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => openRowOnKey(row, event),
        }
      : undefined

  const isActiveRow = (row: Row<TData>) => activeRowId != null && row.id === activeRowId

  const [groupMotion, setGroupMotion] = React.useState<Record<string, "open" | "closed">>({})
  const toggleGroup = (row: Row<TData>) => {
    setGroupMotion((motion) => ({ ...motion, [row.id]: row.getIsExpanded() ? "closed" : "open" }))
    row.toggleExpanded()
  }
  const settleGroup = (id: string) =>
    setGroupMotion((motion) => {
      if (motion[id] !== "closed") return motion
      const next = { ...motion }
      delete next[id]
      return next
    })

  const revealOf = (row: Row<TData>): { reveal: TableRowReveal; group?: string } | undefined => {
    if (!enableGrouping || row.depth === 0) return undefined
    let reveal: TableRowReveal = "open"
    let closing: string | undefined
    let parent = row.getParentRow()
    let direct = true
    while (parent) {
      const motion = groupMotion[parent.id]
      if (motion === "closed" && !parent.getIsExpanded()) closing = parent.id
      if (direct && motion === "open") reveal = "enter"
      direct = false
      parent = parent.getParentRow()
    }
    return closing ? { reveal: "closed", group: closing } : { reveal }
  }

  const modelRows = table.getRowModel().rows
  const bodyRows = enableGrouping
    ? modelRows.flatMap((row) => {
        if (!row.getIsGrouped() || row.getIsExpanded() || groupMotion[row.id] !== "closed") return [row]
        const out: Row<TData>[] = [row]
        const collect = (group: Row<TData>) => {
          for (const child of group.subRows) {
            out.push(child)
            if (child.getIsGrouped() && child.getIsExpanded()) collect(child)
          }
        }
        collect(row)
        return out
      })
    : modelRows

  const isFiltered =
    (searching && globalFilter.trim().length > 0) || columnFilters.length > 0
  const resolvedEmptyState =
    emptyState ?? <DataTableEmpty kind={isFiltered ? "search" : "empty"} />

  const showViewOptions = viewOptions || enableCardLayout
  const isCards = layout === "cards"

  const showToolbar =
    toolbar || searchable || hasFilters || toolbarActions != null || showViewOptions

  const tableElement = (
    <Table
      variant={variant}
      density={resolvedDensity}
      striped={striped}
      hoverable={hoverable}
      stickyHeader={stickyHeader}
      className={cn(isDragging && "pointer-events-none", className)}
      containerProps={{
        ref: containerRef,
        className: containerClassName,
        "aria-busy": loading || undefined,
      }}
    >
      <TableHeader>
        {table.getHeaderGroups().map((headerGroup) => (
          <TableRow key={headerGroup.id}>
            {headerGroup.headers.map((header) => {
              const meta = header.column.columnDef.meta
              const align = meta?.numeric ? "right" : meta?.align
              const canSort = enableSorting && header.column.getCanSort()
              const sorted = header.column.getIsSorted()
              const hasTooltip = meta?.headerTooltip != null && !header.isPlaceholder
              const headerText = header.isPlaceholder
                ? null
                : flexRender(header.column.columnDef.header, header.getContext())
              const tooltip = hasTooltip ? <HeaderTooltip content={meta?.headerTooltip} /> : null

              let content: React.ReactNode
              if (header.isPlaceholder) {
                content = null
              } else if (canSort && hasTooltip) {
                content = (
                  <span className="group/sort inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className={cn(
                        "-ml-1 inline-flex h-8 items-center rounded-md pl-1 font-medium",
                        "cursor-pointer outline-none transition-colors duration-fast ease-out",
                        "hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                      )}
                    >
                      {headerText}
                    </button>
                    {tooltip}
                    <SortIndicator state={sorted} />
                  </span>
                )
              } else if (canSort) {
                content = (
                  <button
                    type="button"
                    onClick={header.column.getToggleSortingHandler()}
                    className={cn(
                      "group/sort -mx-1 inline-flex h-8 items-center gap-1.5 rounded-md px-1 font-medium",
                      "cursor-pointer outline-none transition-colors duration-fast ease-out",
                      "hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                      align === "right" && "flex-row-reverse",
                    )}
                  >
                    {headerText}
                    <SortIndicator state={sorted} />
                  </button>
                )
              } else if (hasTooltip) {
                content = (
                  <span className="inline-flex items-center gap-1.5">
                    {headerText}
                    {tooltip}
                  </span>
                )
              } else {
                content = headerText
              }
              const canOrder = canOrderColumn(header.column)
              const headerDrag = columnDragProps(header.column.id)
              if (canOrder) {
                content = (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1",
                      align === "right" && "flex-row-reverse",
                    )}
                  >
                    {content}
                    <DataTableGrip
                      axis="columns"
                      data-slot="data-table-column-grip"
                      data-id={header.column.id}
                      label={`Reorder the ${columnLabel(header.column) ?? header.column.id} column`}
                      dragging={columnDrag.state?.id === header.column.id}
                      onGrab={(event) => columnDrag.start(event, header.column.id)}
                      onNudge={(direction) => nudgeColumn(header.column.id, direction)}
                      className={cn(
                        "opacity-0 group-hover/head:opacity-100 group-focus-within/head:opacity-100",
                        "pointer-coarse:opacity-100 data-[dragging=true]:opacity-100",
                        align === "right" ? "-ml-1" : "-mr-1",
                      )}
                    />
                  </span>
                )
              }
              return (
                <TableHead
                  key={header.id}
                  align={align}
                  sticky={meta?.sticky}
                  data-column-id={enableColumnOrdering ? header.column.id : undefined}
                  style={headerDrag?.style}
                  className={cn(
                    canOrder && "group/head",
                    headerDrag?.lifted && [LIFTED_COLUMN_CELL, "bg-[var(--table-surface)]"],
                    meta?.className,
                  )}
                >
                  {content}
                </TableHead>
              )
            })}
          </TableRow>
        ))}
      </TableHeader>

      <TableBody>
        {loading ? (
          Array.from({ length: loadingRows }).map((_, rowIndex) => (
            <TableRow key={`skeleton-${rowIndex}`}>
              {table.getVisibleLeafColumns().map((column, colIndex) => {
                const meta = column.columnDef.meta
                const align = meta?.numeric ? "right" : meta?.align
                const drag = columnDragProps(column.id)
                return (
                  <TableCell
                    key={column.id}
                    align={align}
                    sticky={meta?.sticky}
                    style={drag?.style}
                    className={cn(drag?.lifted && LIFTED_COLUMN_CELL, meta?.className)}
                  >
                    <SkeletonCell column={column} index={colIndex} />
                  </TableCell>
                )
              })}
            </TableRow>
          ))
        ) : table.getRowModel().rows.length === 0 ? (
          <TableEmpty colSpan={leafColumnCount} className="h-auto p-0">
            {resolvedEmptyState}
          </TableEmpty>
        ) : (
          bodyRows.map((row, rowIndex) => {
            const rowReveal = revealOf(row)
            return (
            <React.Fragment key={row.id}>
            <TableRow
              selected={row.getIsSelected()}
              current={isActiveRow(row)}
              {...openableProps(row)}
              data-row-id={reorderRows ? row.id : undefined}
              reveal={rowReveal?.reveal}
              onTransitionEnd={
                rowReveal?.group
                  ? (event) => {
                      const target = event.target as HTMLElement
                      if (event.propertyName === "opacity" && target.dataset.reveal === "closed") settleGroup(rowReveal.group!)
                    }
                  : undefined
              }
              style={
                rowDrag.state
                  ? dragStyle(
                      "y",
                      "--row-drag",
                      rowDrag.state.id === row.id,
                      reorderShift(rowDrag.state, rowIndex),
                      rowDrag.state.settling,
                    )
                  : undefined
              }
              className={cn(
                row.depth > 0 && !enableGrouping && "animate-stagger-in",
                reorderRows && "group/row",
                onRowClick != null && !row.getIsGrouped() && [
                  "cursor-pointer outline-none",
                  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus",
                ],
                rowDrag.state?.id === row.id && [
                  "relative z-20",
                  "[&>td]:bg-[color-mix(in_oklab,var(--muted)_60%,var(--table-surface))]",
                  "[&>td]:shadow-[inset_0_1px_0_0_var(--border)]",
                ],
              )}
            >
              {row.getVisibleCells().map((cell) => {
                const meta = cell.column.columnDef.meta
                const align = meta?.numeric ? "right" : meta?.align
                const numeric = meta?.numeric
                const drag = columnDragProps(cell.column.id)

                if (cell.column.id === REORDER_COLUMN_ID) {
                  return (
                    <TableCell key={cell.id} className={meta?.className}>
                      <DataTableGrip
                        axis="rows"
                        data-slot="data-table-row-grip"
                        data-id={row.id}
                        label="Reorder row"
                        locked={rowReorderLock}
                        dragging={rowDrag.state?.id === row.id}
                        onGrab={(event) => rowDrag.start(event, row.id)}
                        onNudge={(direction) => nudgeRow(row.id, direction)}
                        className={cn(
                          "-mx-1 opacity-0",
                          "group-hover/row:opacity-100 group-focus-within/row:opacity-100",
                          "pointer-coarse:opacity-100 data-[dragging=true]:opacity-100",
                        )}
                      />
                    </TableCell>
                  )
                }

                if (cell.getIsGrouped()) {
                  return (
                    <TableCell
                      key={cell.id}
                      align={align}
                      sticky={meta?.sticky}
                      style={drag?.style}
                      className={cn("font-medium", drag?.lifted && LIFTED_COLUMN_CELL, meta?.className)}
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroup(row)}
                        aria-label={row.getIsExpanded() ? "Collapse group" : "Expand group"}
                        aria-expanded={row.getIsExpanded()}
                        className="-mx-1 inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1 outline-none transition-colors duration-fast ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                      >
                        <CaretRight
                          weight="bold"
                          className={cn(
                            "size-3.5 text-muted-foreground caret-turn",
                            row.getIsExpanded() && "rotate-90",
                          )}
                        />
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        <span className="text-muted-foreground tabular-nums">
                          ({row.subRows.length})
                        </span>
                      </button>
                    </TableCell>
                  )
                }

                if (cell.getIsAggregated()) {
                  return (
                    <TableCell
                      key={cell.id}
                      align={align}
                      numeric={numeric}
                      sticky={meta?.sticky}
                      style={drag?.style}
                      className={cn("text-muted-foreground", drag?.lifted && LIFTED_COLUMN_CELL, meta?.className)}
                    >
                      {flexRender(
                        cell.column.columnDef.aggregatedCell ?? cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  )
                }
                if (cell.getIsPlaceholder()) {
                  return (
                    <TableCell
                      key={cell.id}
                      align={align}
                      sticky={meta?.sticky}
                      style={drag?.style}
                      className={cn(drag?.lifted && LIFTED_COLUMN_CELL, meta?.className)}
                    />
                  )
                }

                const cellContent = flexRender(cell.column.columnDef.cell, cell.getContext())
                const tooltip = meta?.cellTooltip?.(cell.getContext())
                return (
                  <TableCell
                    key={cell.id}
                    align={align}
                    numeric={numeric}
                    sticky={meta?.sticky}
                    style={drag?.style}
                    className={cn(drag?.lifted && LIFTED_COLUMN_CELL, meta?.className)}
                  >
                    {tooltip != null ? (
                      <CellTooltip content={tooltip}>{cellContent}</CellTooltip>
                    ) : (
                      cellContent
                    )}
                  </TableCell>
                )
              })}
            </TableRow>
            {showExpander && row.getCanExpand() && (
              <SubRowReveal open={row.getIsExpanded()} selected={row.getIsSelected()} colSpan={leafColumnCount}>
                {() => renderSubRow!(row)}
              </SubRowReveal>
            )}
            </React.Fragment>
            )
          })
        )}
      </TableBody>
    </Table>
  )

  const rows = table.getRowModel().rows
  const cardGridClass = "grid grid-cols-[repeat(auto-fill,minmax(max(min(100%,--spacing(53)),calc((100%_-_--spacing(6))/3)),1fr))] gap-3"
  const cardsElement = loading ? (
    <div data-slot="data-table-cards" aria-busy className={cardGridClass}>
      {Array.from({ length: loadingRows }).map((_, index) => (
        <SkeletonCard key={`skeleton-card-${index}`} />
      ))}
    </div>
  ) : rows.length === 0 ? (
    <div data-slot="data-table-cards" className={cardGridClass}>
      <div className="col-span-full">{resolvedEmptyState}</div>
    </div>
  ) : (
    <Stagger data-slot="data-table-cards" className={cardGridClass}>
      {rows.map((row) =>
        renderCard ? (
          keyed(renderCard(row), row.id)
        ) : (
          <DataTableCard
            key={row.id}
            row={row}
            current={isActiveRow(row)}
            openable={openableProps(row)}
          />
        ),
      )}
    </Stagger>
  )

  const contentElement = isCards ? cardsElement : tableElement

  const infiniteScroll = onLoadMore != null
  const showPagination = enablePagination && !infiniteScroll

  const selectedRows = enableRowSelection ? table.getSelectedRowModel().rows : []
  const hasSelectionBar = renderSelectionActions != null
  const showSelectionBar = hasSelectionBar && selectedRows.length > 0

  const announceReorder = reorderRows || enableColumnOrdering

  const inTabPanel = (node: React.ReactElement) =>
    tabValue != null ? (
      <TabsContent value={tabValue} className="min-w-0">
        {node}
      </TabsContent>
    ) : (
      node
    )

  if (!showToolbar && !showPagination && !infiniteScroll && !hasSelectionBar && !announceReorder)
    return inTabPanel(contentElement)

  const toolbarSize = resolvedDensity === "compact" ? "sm" : "md"

  const pageSizeChoices = [
    ...new Set([...(pageSizeOptions ?? defaultPageSizeOptions(pageSize)), pagination.pageSize]),
  ].sort((a, b) => a - b)

  return inTabPanel(
    <div className="flex flex-col gap-4">
      {announceReorder && (
        <span aria-live="polite" className="sr-only">
          {reorderMessage}
        </span>
      )}
      {showToolbar && (
        <DataTableToolbar size={toolbarSize}>
          <DataTableToolbarSection className="flex-wrap">
            {searchable && (
              <DataTableSearch
                placeholder={searchPlaceholder}
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
                disabled={loading}
              />
            )}
            {filters?.map((field) => (
              <DataTableFacetedFilter
                key={field.columnId}
                column={table.getColumn(field.columnId)}
                title={field.title}
                options={field.options}
              />
            ))}
          </DataTableToolbarSection>
          <DataTableToolbarSection>
            {showViewOptions && (
              <DataTableViewOptions
                table={table}
                layout={layout}
                onLayoutChange={setLayout}
                enableLayout={enableCardLayout}
              />
            )}
            {toolbarActions}
          </DataTableToolbarSection>
        </DataTableToolbar>
      )}
      {hasFilters && <DataTableActiveFilters table={table} filters={filters!} />}
      {hasSelectionBar ? (
        <div className="relative">
          {contentElement}
          {showSelectionBar && (
            <DataTableSelectionBar
              count={selectedRows.length}
              onClear={() => table.resetRowSelection()}
            >
              {renderSelectionActions!(selectedRows, table)}
            </DataTableSelectionBar>
          )}
        </div>
      ) : (
        contentElement
      )}
      {infiniteScroll && (
        <LoadMoreSentinel
          onLoadMore={onLoadMore}
          hasMore={hasMore}
          loadingMore={loadingMore}
        />
      )}
      {showPagination && (
        <Pagination
          page={table.getState().pagination.pageIndex + 1}
          pageCount={table.getPageCount()}
          onPageChange={(p) => table.setPageIndex(p - 1)}
          rowsPerPage={table.getState().pagination.pageSize}
          onRowsPerPageChange={(rows) => table.setPageSize(rows)}
          rowsPerPageOptions={pageSizeChoices}
          disabled={loading}
          density={resolvedDensity}
          showRowsPerPage
        />
      )}
    </div>,
  )
}

const SKELETON_WIDTHS = ["w-28", "w-20", "w-32", "w-24"] as const

function SubRowReveal({
  open,
  selected,
  colSpan,
  children,
}: {
  open: boolean
  selected: boolean
  colSpan: number
  children: () => React.ReactNode
}) {
  const [present, setPresent] = React.useState(open)
  if (open && !present) setPresent(true)
  if (!present) return null

  return (
    <TableRow selected={selected} data-slot="data-table-sub-row" className="[&>td]:border-b-0">
      <TableCell colSpan={colSpan} className="h-auto p-0">
        <div
          data-state={open ? "open" : "closed"}
          inert={!open}
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget && !open) setPresent(false)
          }}
          className={cn(
            "grid grid-rows-[1fr] opacity-100 starting:grid-rows-[0fr] starting:opacity-0",
            "transition-[grid-template-rows,opacity] duration-slow ease-drawer",
            "data-[state=closed]:grid-rows-[0fr] data-[state=closed]:opacity-0 data-[state=closed]:duration-base",
            "motion-reduce:transition-[opacity] motion-reduce:duration-fast motion-reduce:ease-linear",
          )}
        >
          <div className="overflow-hidden">
            <div className="px-3 py-3">{children()}</div>
          </div>
        </div>
      </TableCell>
    </TableRow>
  )
}

function SkeletonCell<TData>({ column, index }: { column: Column<TData>; index: number }) {
  const meta = column.columnDef.meta
  if (column.id === REORDER_COLUMN_ID || column.id === EXPAND_COLUMN_ID) return null
  if (column.id === SELECT_COLUMN_ID) {
    return <Skeleton className="size-4 rounded-[0.3rem]" />
  }
  if (meta?.numeric) {
    return <Skeleton variant="text" className="ml-auto w-12" />
  }
  return <Skeleton variant="text" className={SKELETON_WIDTHS[index % SKELETON_WIDTHS.length]} />
}

function DataTableCard<TData>({
  row,
  current = false,
  openable,
  className,
  style,
}: {
  row: Row<TData>
  current?: boolean
  openable?: Pick<React.ComponentProps<"div">, "tabIndex" | "onClick" | "onKeyDown">
  className?: string
  style?: React.CSSProperties
}) {
  const cells = row.getVisibleCells()
  const selectCell = cells.find((cell) => cell.column.id === SELECT_COLUMN_ID)
  const dataCells = cells.filter((cell) => !UTILITY_COLUMN_IDS.has(cell.column.id))
  const [primaryCell, ...restCells] = dataCells
  const fieldCells = restCells.filter((cell) => columnLabel(cell.column) !== undefined)
  const actionCells = restCells.filter((cell) => columnLabel(cell.column) === undefined)

  return (
    <Card
      data-state={row.getIsSelected() ? "selected" : undefined}
      aria-current={current ? "true" : undefined}
      {...openable}
      style={style}
      className={cn(
        "transition-shadow duration-fast ease-out data-[state=selected]:ring-2 data-[state=selected]:ring-primary",
        "aria-[current=true]:bg-[color-mix(in_oklab,var(--foreground)_8%,var(--surface,var(--background)))]",
        openable && [
          "cursor-pointer outline-none",
          "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus",
        ],
        className,
      )}
    >
      <CardHeader>
        <div className="flex min-w-0 items-center gap-3">
          {selectCell && flexRender(selectCell.column.columnDef.cell, selectCell.getContext())}
          {primaryCell && (
            <div className="min-w-0">
              {flexRender(primaryCell.column.columnDef.cell, primaryCell.getContext())}
            </div>
          )}
        </div>
        {actionCells.length > 0 && (
          <CardAction>
            {actionCells.map((cell) => (
              <React.Fragment key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </React.Fragment>
            ))}
          </CardAction>
        )}
      </CardHeader>
      {fieldCells.length > 0 && (
        <CardContent className="flex flex-col gap-2 text-sm">
          {fieldCells.map((cell) => (
            <div key={cell.id} className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">{columnLabel(cell.column)}</span>
              <span
                className={cn(
                  "text-right",
                  cell.column.columnDef.meta?.numeric && "tabular-nums",
                )}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </span>
            </div>
          ))}
        </CardContent>
      )}
    </Card>
  )
}

function SkeletonCard() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Skeleton variant="circle" className="size-9" />
          <div className="flex flex-col gap-1.5">
            <Skeleton variant="text" className="w-24" />
            <Skeleton variant="text" className="w-32" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="flex items-center justify-between">
            <Skeleton variant="text" className="w-16" />
            <Skeleton variant="text" className="w-20" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function getScrollParent(node: HTMLElement | null): HTMLElement | null {
  let el = node?.parentElement ?? null
  while (el) {
    const overflowY = getComputedStyle(el).overflowY
    if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight) {
      return el
    }
    el = el.parentElement
  }
  return null
}

function LoadMoreSentinel({
  onLoadMore,
  hasMore,
  loadingMore,
}: {
  onLoadMore: () => void
  hasMore: boolean
  loadingMore: boolean
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const stateRef = React.useRef({ onLoadMore, hasMore, loadingMore })
  React.useEffect(() => {
    stateRef.current = { onLoadMore, hasMore, loadingMore }
  })

  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        const state = stateRef.current
        if (entries[0]?.isIntersecting && state.hasMore && !state.loadingMore) {
          state.onLoadMore()
        }
      },
      { root: getScrollParent(el), rootMargin: "0px 0px 200px 0px" },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      aria-live="polite"
      className="flex min-h-2 items-center justify-center py-2 text-sm text-muted-foreground"
    >
      {loadingMore && (
        <span className="inline-flex items-center gap-2">
          <Spinner aria-hidden size="md" />
          Loading more…
        </span>
      )}
    </div>
  )
}

function HeaderTooltip({ content }: { content: React.ReactNode }) {
  return (
    <Toggletip content={content}>
      <button
        type="button"
        aria-label="More information"
        className={cn("inline-flex size-5 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground/70 outline-none transition-colors duration-fast ease-out hover:text-foreground data-[state=open]:text-foreground focus-visible:ring-2 focus-visible:ring-focus", hitBox)}
      >
        <Info weight="bold" className="size-3.5" />
      </button>
    </Toggletip>
  )
}

function CellTooltip({
  content,
  children,
}: {
  content: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Tooltip content={content}>
      <span
        tabIndex={0}
        data-slot="data-table-cell-tooltip"
        className="block cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {children}
      </span>
    </Tooltip>
  )
}

const SORT_GLYPH = "col-start-1 row-start-1 size-3.5 blur-[0px] duration-fast ease-out"
const SORT_GLYPH_HIDDEN = "opacity-0 motion-safe:scale-[0.25] motion-safe:blur-[4px]"

function SortIndicator({ state }: { state: false | "asc" | "desc" }) {
  return (
    <span
      data-slot="data-table-sort-indicator"
      data-state={state || "none"}
      aria-hidden
      className="grid size-3.5 shrink-0 place-items-center"
    >
      <CaretUpDown
        weight="bold"
        className={cn(
          SORT_GLYPH,
          "text-muted-foreground/60 group-hover/sort:text-muted-foreground",
          "transition-[color,opacity,scale,filter] motion-reduce:transition-[color,opacity]",
          state && SORT_GLYPH_HIDDEN,
        )}
      />
      <CaretDown
        weight="bold"
        className={cn(
          SORT_GLYPH,
          "transition-[opacity,scale,filter,rotate] motion-reduce:transition-opacity",
          state === "asc" && "rotate-180",
          !state && SORT_GLYPH_HIDDEN,
        )}
      />
    </span>
  )
}

export type {
  ColumnDef,
  ColumnFiltersState,
  PaginationState,
  Row,
  RowSelectionState,
  SortingState,
  GroupingState,
  TanstackTable,
  VisibilityState,
}
