"use client"

import * as React from "react"

import { tv } from "@/lib/tv"
import { useFieldContext } from "@/lib/field-context"
import { useFieldGroupContext } from "@/lib/field-group-context"
import { Toggletip } from "@/components/ui/toggletip"

const labelVariants = tv({
  slots: {
    root: "flex items-center gap-1 text-sm font-normal text-muted-foreground select-none transition-opacity duration-fast ease-out",
    requiredMark: "text-destructive",
    // The info button: a notch smaller than the text, only as loud as the label until hovered.
    // Its look comes from Toggletip; it dims with a disabled label from outside the <label>.
    info: "",
    hint: "text-xs text-pretty text-muted-foreground transition-colors duration-fast ease-out",
  },
  variants: {
    disabled: {
      true: { root: "opacity-50", info: "opacity-50" },
    },
    hasError: {
      true: { hint: "text-destructive" },
    },
  },
})

export interface LabelProps extends React.ComponentPropsWithoutRef<"label"> {
  required?: boolean
  disabled?: boolean
  /**
   * Help that would otherwise sit in a hint under the control: behind an info button after the
   * label (hover shows it, a click or a tap pins it), and still read as the control's description.
   */
  info?: React.ReactNode
}

/**
 * The info button after a label's text: hover shows the help, a click or a tap pins it. It sits
 * outside the `<label>` (a button inside one would join its name and steal its click); the same text
 * still describes the control through `LabelInfoText`.
 */
function LabelInfoIcon({ info, disabled }: { info: React.ReactNode; disabled?: boolean }) {
  return (
    <Toggletip content={info} size="sm" triggerClassName={labelVariants({ disabled }).info()} />
  )
}

/**
 * The info text for screen readers. It sits outside the label so it never joins the accessible
 * name, and registers with the field so the control is described by it.
 */
function LabelInfoText({
  owner,
  children,
}: {
  owner: { infoId: string; registerInfo: () => () => void } | null | undefined
  children: React.ReactNode
}) {
  React.useEffect(() => owner?.registerInfo?.(), [owner])
  return (
    <span data-slot="label-info-text" id={owner?.infoId} className="sr-only">
      {children}
    </span>
  )
}

function Label({
  className,
  children,
  required,
  disabled,
  htmlFor,
  id,
  info,
  ...props
}: LabelProps) {
  const field = useFieldContext()
  const resolvedRequired = required ?? field?.required ?? false
  const resolvedDisabled = disabled ?? field?.disabled ?? false
  const { root, requiredMark } = labelVariants({ disabled: resolvedDisabled })
  React.useEffect(() => field?.registerLabel?.(), [field])
  const hasInfo = info != null && info !== false

  const label = (
    <label
      data-slot="label"
      id={id ?? field?.labelId}
      htmlFor={htmlFor ?? field?.id}
      className={root({ className })}
      {...props}
    >
      {children}
      {resolvedRequired ? (
        <>
          <span aria-hidden="true" className={requiredMark()}>
            *
          </span>
          <span className="sr-only">(required)</span>
        </>
      ) : null}
    </label>
  )

  if (!hasInfo) return label

  return (
    <>
      <span data-slot="label-row" className="flex items-center gap-1">
        {label}
        <LabelInfoIcon info={info} disabled={resolvedDisabled} />
      </span>
      <LabelInfoText owner={field}>{info}</LabelInfoText>
    </>
  )
}

export interface HintProps extends React.ComponentPropsWithoutRef<"p"> {
  hasError?: boolean
}

function Hint({ className, hasError, id, ...props }: HintProps) {
  const field = useFieldContext()
  const group = useFieldGroupContext()
  const owner = field ?? group
  const resolvedError = hasError ?? owner?.hasError ?? false
  React.useEffect(() => owner?.registerHint?.(), [owner])

  return (
    <p
      data-slot="hint"
      id={id ?? owner?.hintId}
      className={labelVariants({ hasError: resolvedError }).hint({ className })}
      {...props}
    />
  )
}

export { Label, Hint, LabelInfoIcon, LabelInfoText, labelVariants }
