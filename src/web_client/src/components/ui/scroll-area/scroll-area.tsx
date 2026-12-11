"use client"

import * as React from "react"
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui"

import "@/lib/scroll-fade"
import { useDragScroll, type DragScrollOrientation } from "@/lib/drag-scroll"
import { cn } from "@/lib/utils"
import { tv } from "@/lib/tv"

export const scrollAreaVariants = tv({
  slots: {
    root: "relative overflow-hidden",
    viewport: [
      "size-full rounded-[inherit]",
      "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      "transition-shadow duration-fast ease-out",
      "scroll-p-2",
    ],
    scrollbar: [
      "flex touch-none select-none p-0.5",
      "transition-[width,height] motion-reduce:transition-none",
      "data-[state=visible]:animate-in data-[state=visible]:fade-in-0",
      "data-[state=hidden]:animate-out data-[state=hidden]:fade-out-0",
      "duration-fast ease-out",
    ],
    thumb: [
      "relative flex-1 cursor-default rounded-full bg-foreground/20",
      "transition-colors duration-fast ease-out hover:bg-foreground/35 active:bg-foreground/45",
    ],
    corner: "bg-transparent",
  },
  variants: {
    orientation: {
      vertical: { scrollbar: "h-full w-2.5 hover:w-3" },
      horizontal: { scrollbar: "h-2.5 flex-col hover:h-3" },
    },
    draggable: {
      true: {
        viewport: [
          "select-none data-[overflowing]:cursor-grab",
          "data-[dragging]:cursor-grabbing [&[data-dragging]_*]:cursor-grabbing",
        ],
      },
    },
  },
})

type Orientation = DragScrollOrientation

const FADE: Record<Orientation, string> = {
  vertical: "scroll-fade",
  horizontal: "scroll-fade-x",
  both: "scroll-fade",
}

export interface ScrollAreaProps extends React.ComponentProps<typeof ScrollAreaPrimitive.Root> {
  orientation?: Orientation
  fade?: boolean
  draggable?: boolean
  viewportRef?: React.Ref<HTMLDivElement>
}

export function ScrollArea({
  className,
  orientation = "vertical",
  fade = false,
  draggable = false,
  viewportRef,
  children,
  ...props
}: ScrollAreaProps) {
  const slots = scrollAreaVariants({ draggable })
  const vertical = orientation !== "horizontal"
  const horizontal = orientation !== "vertical"
  const { attach, viewportProps } = useDragScroll(draggable, orientation, viewportRef)
  return (
    <ScrollAreaPrimitive.Root data-slot="scroll-area" className={slots.root({ className })} {...props}>
      <ScrollAreaPrimitive.Viewport
        ref={attach}
        data-slot="scroll-area-viewport"
        {...viewportProps}
        className={slots.viewport({
          className: cn(
            fade && FADE[orientation],
            !horizontal && "[&>div]:!block",
          ),
        })}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      {vertical && <ScrollAreaScrollbar orientation="vertical" />}
      {horizontal && <ScrollAreaScrollbar orientation="horizontal" />}
      {vertical && horizontal && <ScrollAreaPrimitive.Corner data-slot="scroll-area-corner" className={slots.corner()} />}
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollAreaScrollbar({
  orientation,
}: {
  orientation: "vertical" | "horizontal"
}) {
  const slots = scrollAreaVariants({ orientation })
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      className={slots.scrollbar()}
    >
      <ScrollAreaPrimitive.Thumb data-slot="scroll-area-thumb" className={slots.thumb()} />
    </ScrollAreaPrimitive.Scrollbar>
  )
}
