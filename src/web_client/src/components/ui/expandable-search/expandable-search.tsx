// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { MagnifyingGlass } from "koala-icons"

import { tv } from "@/lib/tv"
import { useControlSize, type ControlSize } from "@/lib/density"
import { hitBox } from "@/lib/hit-area"
import {
  InputRoot,
  InputField,
  type InputRootProps,
  type InputFieldProps,
} from "@/components/ui/input"

export const expandableSearchVariants = tv({
  slots: {
    root: [
      "group/search w-64 gap-0 px-0",
      "overflow-visible",
      "data-[state=closed]:border-transparent data-[state=closed]:bg-transparent",
      "data-[state=closed]:hover:bg-accent",
      "transition-[width,border-color,background-color,box-shadow] duration-base ease-out",
      "motion-reduce:transition-none",
    ],
    trigger: [
      "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[inherit] outline-none",
      "text-foreground transition-colors duration-fast ease-out",
      "group-data-[state=open]/search:cursor-text group-data-[state=open]/search:text-muted-foreground",
      "disabled:cursor-not-allowed",
      "[&_svg]:pointer-events-none [&_svg]:shrink-0",
      hitBox,
    ],
    body: [
      "flex min-w-0 flex-1 items-center gap-2 overflow-hidden",
      "transition-opacity duration-base ease-out motion-reduce:transition-none",
      "group-data-[state=closed]/search:opacity-0",
    ],
  },
  variants: {
    size: {
      sm: {
        root: "data-[state=closed]:w-8 data-[state=open]:pr-2.5",
        trigger: "size-8 [&_svg]:size-[15px]",
        body: "gap-1.5",
      },
      md: {
        root: "data-[state=closed]:w-9 data-[state=open]:pr-3",
        trigger: "size-9 [&_svg]:size-4",
      },
      lg: {
        root: "data-[state=closed]:w-10 data-[state=open]:pr-3.5",
        trigger: "size-10 [&_svg]:size-[18px]",
      },
    },
  },
  defaultVariants: {
    size: "md",
  },
})

export interface ExpandableSearchProps extends Omit<InputRootProps, "children" | "size"> {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  size?: ControlSize
  placeholder?: string
  label?: string
  inputProps?: InputFieldProps
  children?: React.ReactNode
}

function clearField(input: HTMLInputElement) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "")
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") return ref(node)
  if (ref) (ref as React.RefObject<T | null>).current = node
}

export function ExpandableSearch({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  size,
  density,
  disabled,
  placeholder = "Search",
  label,
  inputProps,
  className,
  children,
  onBlur,
  ...props
}: ExpandableSearchProps) {
  const resolvedSize = useControlSize(size, density)
  const slots = expandableSearchVariants({ size: resolvedSize })
  const name = label ?? placeholder

  const [openState, setOpenState] = React.useState(defaultOpen)
  const open = openProp ?? openState
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOpenState(next)
      onOpenChange?.(next)
    },
    [openProp, onOpenChange],
  )

  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const { ref: inputPropsRef, id: inputPropsId, onKeyDown, ...fieldProps } = inputProps ?? {}
  const generatedId = React.useId()
  const inputId = inputPropsId ?? generatedId

  const setInputRef = React.useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node
      assignRef(inputPropsRef, node)
    },
    [inputPropsRef],
  )

  const pendingFocus = React.useRef<"field" | "trigger" | null>(null)
  React.useEffect(() => {
    const target = pendingFocus.current
    pendingFocus.current = null
    if (target === "field" && open) inputRef.current?.focus()
    if (target === "trigger" && !open) triggerRef.current?.focus()
  }, [open])

  return (
    <InputRoot
      {...props}
      data-slot="expandable-search"
      data-state={open ? "open" : "closed"}
      size={resolvedSize}
      disabled={disabled}
      className={slots.root({ className })}
      onBlur={(event) => {
        onBlur?.(event)
        if (!open || event.currentTarget.contains(event.relatedTarget as Node | null)) return
        if (inputRef.current?.value) return
        setOpen(false)
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        data-slot="expandable-search-trigger"
        aria-label={name}
        aria-expanded={open}
        aria-controls={inputId}
        disabled={disabled}
        tabIndex={open ? -1 : undefined}
        aria-hidden={open || undefined}
        onMouseDown={(event) => {
          if (open) event.preventDefault()
        }}
        onClick={() => {
          if (open) {
            inputRef.current?.focus()
            return
          }
          pendingFocus.current = "field"
          setOpen(true)
        }}
        className={slots.trigger()}
      >
        <MagnifyingGlass weight="bold" />
      </button>
      <span data-slot="expandable-search-body" inert={!open} className={slots.body()}>
        <InputField
          {...fieldProps}
          ref={setInputRef}
          id={inputId}
          type="search"
          placeholder={placeholder}
          aria-label={name}
          onKeyDown={(event) => {
            onKeyDown?.(event)
            if (event.defaultPrevented || event.key !== "Escape") return
            event.preventDefault()
            if (event.currentTarget.value) {
              clearField(event.currentTarget)
              return
            }
            pendingFocus.current = "trigger"
            setOpen(false)
          }}
        />
        {children}
      </span>
    </InputRoot>
  )
}
