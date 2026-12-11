// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
import { SidebarCollapse, SidebarExpand, type IconProps } from "koala-icons"
import { cn } from "@/lib/utils"

export interface SidebarToggleIconProps extends IconProps {
  /** Whether the sidebar it toggles is open: open shows collapse (‹), collapsed shows expand (›). */
  open: boolean
}

// The toggle's glyph names the action a click takes: SidebarCollapse while the sidebar is open,
// SidebarExpand once it is collapsed. Rests in the muted ink of the sidebar's other icons and takes
// full ink on hover (needs a `group/sidebar-toggle` ancestor). Flip with `-scale-x-100` for a right panel.
export function SidebarToggleIcon({ open, className, ...props }: SidebarToggleIconProps) {
  const Icon = open ? SidebarCollapse : SidebarExpand
  return (
    <Icon
      data-state={open ? "open" : "closed"}
      className={cn(
        "text-muted-foreground transition-colors duration-fast ease-out motion-reduce:transition-none",
        "group-hover/sidebar-toggle:text-foreground group-focus-visible/sidebar-toggle:text-foreground",
        className,
      )}
      {...props}
    />
  )
}
