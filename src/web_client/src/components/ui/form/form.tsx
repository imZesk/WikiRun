// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Slot } from "radix-ui"

import { tv } from "@/lib/tv"
import {
  ControlSizeProvider,
  DensityProvider,
  useDensity,
  useDomain,
  type ControlSize,
  type Density,
} from "@/lib/density"
import {
  FormContextProvider,
  inDocumentOrder,
  readFormData,
  toErrorList,
  type FormContextValue,
  type FormErrors,
  type FormFieldHandle,
  type FormValues,
  type ValidationMode,
} from "@/lib/form-context"

export type { FormErrors, FormValues, ValidationMode } from "@/lib/form-context"

type SubmitEventOf<K extends "onSubmit" | "onReset"> = Parameters<
  NonNullable<React.ComponentProps<"form">[K]>
>[0]

export const formVariants = tv({
  slots: {
    root: "flex w-full flex-col",
    section: "w-full min-w-0",
    sectionBody: "flex min-w-0 flex-col",
    sectionHeader: "flex flex-col gap-1",
    sectionTitle: "font-sans text-sm font-semibold text-foreground text-balance",
    sectionDescription: "text-sm text-pretty text-muted-foreground",
    actions: "flex flex-wrap items-center gap-3",
  },
  variants: {
    density: {
      compact: {
        root: "gap-4 [&>[data-slot=form-section]+*]:mt-4",
        section: "gap-4",
        sectionBody: "gap-4",
      },
      comfortable: {
        root: "gap-5 [&>[data-slot=form-section]+*]:mt-5",
        section: "gap-5",
        sectionBody: "gap-5",
      },
    },
    sectionLayout: {
      stack: { section: "flex flex-col" },
      split: {
        section: [
          "flex flex-wrap gap-x-8",
          "*:data-[slot=form-section-header]:flex-[1_1_14rem]",
          "*:data-[slot=form-section-body]:flex-[2_1_20rem]",
        ],
      },
    },
    layout: {
      stack: {},
      row: { root: "gap-2 sm:flex-row sm:items-center" },
      plain: { root: "gap-0 [&>[data-slot=form-section]+*]:mt-0" },
    },
    align: {
      start: { actions: "justify-start" },
      end: { actions: "justify-end" },
      between: { actions: "justify-between" },
      stack: { actions: "flex-col items-stretch" },
    },
    bordered: {
      true: { actions: "border-t border-border pt-4" },
    },
  },
  defaultVariants: {
    density: "compact",
    layout: "stack",
    sectionLayout: "stack",
    align: "end",
    bordered: false,
  },
})

export interface FormProps extends React.ComponentPropsWithoutRef<"form"> {
  density?: Density
  size?: ControlSize
  layout?: "stack" | "row" | "plain"
  validationMode?: ValidationMode
  validationDebounceTime?: number
  errors?: FormErrors
  onFormSubmit?: (values: FormValues, event: SubmitEventOf<"onSubmit">) => void
}

export function Form({
  density,
  size: sizeProp,
  layout,
  validationMode = "onSubmit",
  validationDebounceTime = 0,
  errors: errorsProp,
  onFormSubmit,
  noValidate,
  onSubmit,
  onReset,
  className,
  children,
  ...props
}: FormProps) {
  const domain = useDomain()
  const size = sizeProp ?? (domain === "marketing" ? "md" : "sm")
  const resolvedDensity = useDensity(density)
  const { root } = formVariants({ density: resolvedDensity, layout })
  const formRef = React.useRef<HTMLFormElement>(null)
  const fields = React.useRef(new Set<FormFieldHandle>())
  const bypass = React.useRef(false)
  const [submitAttempted, setSubmitAttempted] = React.useState(false)

  const [prevErrorsProp, setPrevErrorsProp] = React.useState(errorsProp)
  const [errors, setErrors] = React.useState<FormErrors>(errorsProp ?? {})
  if (prevErrorsProp !== errorsProp) {
    setPrevErrorsProp(errorsProp)
    setErrors(errorsProp ?? {})
  }

  React.useEffect(() => {
    if (formRef.current) formRef.current.noValidate = true
  }, [])

  const register = React.useCallback((field: FormFieldHandle) => {
    fields.current.add(field)
    return () => {
      fields.current.delete(field)
    }
  }, [])

  const clearError = React.useCallback((name: string) => {
    setErrors((current) => {
      if (current[name] == null) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }, [])

  const getValues = React.useCallback((): FormValues => {
    const values = readFormData(formRef.current)
    for (const field of fields.current) {
      const name = field.getName()
      if (name) values[name] = field.getValue()
    }
    return values
  }, [])

  React.useEffect(() => {
    if (!errorsProp) return
    const named = inDocumentOrder([...fields.current]).filter((field) => {
      const name = field.getName()
      return name !== undefined && toErrorList(errorsProp[name]).length > 0
    })
    named.forEach((field) => field.shake())
    named[0]?.focus()
  }, [errorsProp])

  const reject = (invalid: FormFieldHandle[], stray: HTMLElement | null) => {
    invalid.forEach((field) => field.shake())
    const first = invalid[0]?.getRoot()
    if (stray && (!first || stray.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      stray.focus()
      ;(stray as HTMLInputElement).reportValidity?.()
      return
    }
    invalid[0]?.focus()
  }

  const accept = (event: SubmitEventOf<"onSubmit">) => {
    onSubmit?.(event)
    if (onFormSubmit) {
      event.preventDefault()
      onFormSubmit(getValues(), event)
    }
  }

  const handleSubmit = (event: SubmitEventOf<"onSubmit">) => {
    if (bypass.current) {
      bypass.current = false
      accept(event)
      return
    }
    setSubmitAttempted(true)
    const form = event.currentTarget
    const ordered = inDocumentOrder([...fields.current])
    const results = ordered.map((field) => field.validate())

    const owned = (el: Element) => ordered.some((field) => field.getRoot()?.contains(el))
    const stray = noValidate
      ? null
      : ((Array.from(form.elements).find(
          (el) =>
            (el instanceof HTMLInputElement ||
              el instanceof HTMLSelectElement ||
              el instanceof HTMLTextAreaElement) &&
            el.willValidate &&
            !el.validity.valid &&
            !owned(el),
        ) as HTMLElement | undefined) ?? null)

    const pending = results.some((r) => typeof r !== "boolean")
    if (!pending) {
      const invalid = ordered.filter((_, i) => results[i] === false)
      if (invalid.length || stray) {
        event.preventDefault()
        reject(invalid, stray)
        return
      }
      accept(event)
      return
    }

    event.preventDefault()
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    void Promise.all(results).then((settled) => {
      const invalid = ordered.filter((_, i) => settled[i] === false)
      if (invalid.length || stray) {
        reject(invalid, stray)
        return
      }
      bypass.current = true
      form.requestSubmit(submitter instanceof HTMLElement ? submitter : undefined)
    })
  }

  const handleReset = (event: SubmitEventOf<"onReset">) => {
    onReset?.(event)
    setSubmitAttempted(false)
    fields.current.forEach((field) => field.reset())
  }

  const context = React.useMemo<FormContextValue>(
    () => ({
      validationMode,
      validationDebounceTime,
      nativeValidation: !noValidate,
      submitAttempted,
      errors,
      clearError,
      register,
      getValues,
    }),
    [validationMode, validationDebounceTime, noValidate, submitAttempted, errors, clearError, register, getValues],
  )

  const form = (
    <ControlSizeProvider size={size}>
      <FormContextProvider value={context}>
        <form
          ref={formRef}
          data-slot="form"
          data-control-size={size}
          noValidate={noValidate}
          className={root({ className })}
          onSubmit={handleSubmit}
          onReset={handleReset}
          {...props}
        >
          {children}
        </form>
      </FormContextProvider>
    </ControlSizeProvider>
  )

  return density ? <DensityProvider density={density}>{form}</DensityProvider> : form
}

export interface FormSectionProps extends React.ComponentPropsWithoutRef<"section"> {
  density?: Density
  size?: ControlSize
  layout?: "stack" | "split"
}

export function FormSection({ density, size, layout, className, ...props }: FormSectionProps) {
  const resolvedDensity = useDensity(density)
  const { section } = formVariants({ density: resolvedDensity, sectionLayout: layout })
  const node = (
    <section
      data-slot="form-section"
      data-control-size={size}
      className={section({ className })}
      {...props}
    />
  )

  return size ? <ControlSizeProvider size={size}>{node}</ControlSizeProvider> : node
}

export function FormSectionHeader({ className, ...props }: React.ComponentProps<"div">) {
  const { sectionHeader } = formVariants()
  return (
    <div data-slot="form-section-header" className={sectionHeader({ className })} {...props} />
  )
}

export interface FormSectionBodyProps extends React.ComponentProps<"div"> {
  density?: Density
}

export function FormSectionBody({ density, className, ...props }: FormSectionBodyProps) {
  const resolvedDensity = useDensity(density)
  const { sectionBody } = formVariants({ density: resolvedDensity, sectionLayout: "split" })
  return <div data-slot="form-section-body" className={sectionBody({ className })} {...props} />
}

export interface FormSectionTitleProps extends React.ComponentProps<"h3"> {
  asChild?: boolean
}

export function FormSectionTitle({ asChild = false, className, ...props }: FormSectionTitleProps) {
  const Comp = asChild ? Slot.Root : "h3"
  const { sectionTitle } = formVariants()
  return <Comp data-slot="form-section-title" className={sectionTitle({ className })} {...props} />
}

export function FormSectionDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { sectionDescription } = formVariants()
  return (
    <p
      data-slot="form-section-description"
      className={sectionDescription({ className })}
      {...props}
    />
  )
}

export interface FormActionsProps extends React.ComponentPropsWithoutRef<"div"> {
  align?: "start" | "end" | "between" | "stack"
  bordered?: boolean
}

export function FormActions({ align, bordered, className, ...props }: FormActionsProps) {
  const { actions } = formVariants({ align, bordered })
  return <div data-slot="form-actions" className={actions({ className })} {...props} />
}
