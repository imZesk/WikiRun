"use client"

import * as React from "react"

export interface UseControllableStateOptions<T> {
  /** The controlled value. `undefined` means uncontrolled, until a value has been passed once. */
  value: T | undefined
  defaultValue: T
  onChange?: (next: T) => void
}

export interface SetControllableOptions {
  /** `false` updates the value without calling `onChange`: for resets the parent did not cause. */
  notify?: boolean
}

export type SetControllableState<T> = (next: T | ((previous: T) => T), options?: SetControllableOptions) => void

/**
 * One value that a parent may own (controlled) or leave to the component (uncontrolled).
 *
 * - Controlled is sticky: once a value has been passed, a later `undefined` is that value, not a
 *   switch back to uncontrolled. A picker whose cleared state is `undefined` stays cleared instead
 *   of showing the last internal value.
 * - `onChange` fires only when the value actually changes.
 * - The setter is stable, so effects and handlers can depend on it without re-running.
 */
export function useControllableState<T>({
  value,
  defaultValue,
  onChange,
}: UseControllableStateOptions<T>): [T, SetControllableState<T>] {
  const [internal, setInternal] = React.useState(defaultValue)
  const [controlled, setControlled] = React.useState(value !== undefined)
  if (!controlled && value !== undefined) setControlled(true)

  const isControlled = controlled || value !== undefined
  const current = isControlled ? (value as T) : internal

  const latest = React.useRef({ current, isControlled, onChange })
  React.useLayoutEffect(() => {
    latest.current = { current, isControlled, onChange }
  })

  const set = React.useCallback<SetControllableState<T>>((next, options) => {
    const state = latest.current
    const resolved = typeof next === "function" ? (next as (previous: T) => T)(state.current) : next
    if (Object.is(resolved, state.current)) return
    if (!state.isControlled) {
      // Two updates in one event read each other, as with a state updater.
      state.current = resolved
      setInternal(resolved)
    }
    if (options?.notify !== false) state.onChange?.(resolved)
  }, [])

  return [current, set]
}
