import { useSyncExternalStore, type ReactNode } from 'react';
import { Check, Shuffle } from 'koala-icons';
import { Tabs, TabsList, TabsTrigger, TabsTriggerLabel } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { is_theme_id, theme_list, type theme_id } from '../../shared/themes';

/**
 * The five themed dailies as a line of tabs: one glyph and label each, the accent only on the
 * selected one. `done` marks the themes the viewer already finished today with a quiet check.
 * Children are the TabsContent panels (one per theme, or a single one for the active value).
 */
export function ThemeTabs({
  value,
  on_change,
  done,
  any_label,
  compact = false,
  children,
  label = 'Theme',
  className,
}: {
  value: theme_id | 'any';
  on_change: (theme: theme_id | 'any') => void;
  /** Adds a leading "Any" tab (value "any"), for practice races. */
  any_label?: string;
  /** Narrow spaces: one-word labels (on phones every row collapses to glyphs, the selected one opens its label). */
  compact?: boolean;
  done?: ReadonlySet<string>;
  children?: ReactNode;
  label?: string;
  className?: string;
}) {
  const narrow = use_narrow_screen();
  // phones collapse to glyphs; a compact row on a wide screen keeps every label, one word each
  const collapsed = narrow;
  const short = compact && !narrow;
  return (
    <Tabs value={value} onValueChange={(next) => (is_theme_id(next) || next === 'any' ? on_change(next) : undefined)} variant={collapsed ? 'segmented' : 'line'} collapse={collapsed} className={cn('min-w-0', className)}>
      <TabsList
        aria-label={label}
        className={collapsed ? undefined : 'w-full gap-0 [&_[data-slot=tabs-indicator]]:bg-brand'}
      >
        {any_label ? (
          <TabsTrigger value="any" className="px-2">
            <Shuffle aria-hidden="true" />
            {collapsed ? <TabsTriggerLabel>{any_label}</TabsTriggerLabel> : any_label}
          </TabsTrigger>
        ) : null}
        {theme_list.map((theme) => {
          const Icon = theme.icon;
          const finished = done?.has(theme.id) ?? false;
          return (
            <TabsTrigger
              key={theme.id}
              value={theme.id}
              title={theme.description}
              className="px-2"
            >
              <Icon aria-hidden="true" />
              {collapsed ? <TabsTriggerLabel>{theme.label}</TabsTriggerLabel> : short ? theme.short_label : theme.label}
              {finished ? (
                <>
                  <Check className={cn('size-3.5 text-muted-foreground', collapsed && 'ms-0.5')} aria-hidden="true" />
                  <span className="sr-only">(finished today)</span>
                </>
              ) : null}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {children}
    </Tabs>
  );
}

const narrow_query = '(max-width: 639px)';

/** Phone widths, where five labelled tabs cannot fit on one line. */
function use_narrow_screen(): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
      const media = window.matchMedia(narrow_query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(narrow_query).matches : false),
    () => false,
  );
}
