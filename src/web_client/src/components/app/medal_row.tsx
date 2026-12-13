import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { medal } from '../../api/social_types';

const flag_kinds = new Set(['country', 'region']);

interface medal_icon_props {
  medal: medal;
  /** Rendered size in px: 16, 20 or 32 (the pixel art is drawn on a 16 grid). */
  size?: 16 | 20 | 32;
  className?: string;
}

const fallback_icon = '/medals/achievement_locked.svg';

export function MedalIcon({ medal, size = 20, className }: medal_icon_props) {
  const is_flag = flag_kinds.has(medal.kind);
  return (
    <img
      src={medal.icon_url}
      onError={(event) => {
        // A missing asset shows a neutral medal instead of broken-image alt text.
        const image = event.currentTarget;
        if (!image.src.endsWith(fallback_icon)) image.src = fallback_icon;
        else image.style.visibility = 'hidden';
      }}
      alt={medal.label}
      width={is_flag ? Math.round((size * 4) / 3) : size}
      height={is_flag ? Math.round(size * 0.75) : size}
      draggable={false}
      data-medal_kind={medal.kind}
      className={cn(
        'block shrink-0 select-none overflow-hidden text-[0px]',
        is_flag ? 'rounded-[2px] object-cover ring-1 ring-inset ring-black/25' : '[image-rendering:pixelated]',
        className,
      )}
    />
  );
}

interface medal_row_props {
  medals: medal[];
  size?: 16 | 20 | 32;
  /** Show at most this many; the rest fold into a +N tile. */
  max?: number;
  className?: string;
  label?: string;
}

/** The MEDALS strip of a profile: flags first, then badges, each with its name on hover. */
export function MedalRow({ medals, size = 20, max = 14, className, label = 'Medals' }: medal_row_props) {
  const ordered = [...medals].sort((left, right) => kind_rank(left.kind) - kind_rank(right.kind));
  const shown = ordered.slice(0, max);
  const hidden = ordered.length - shown.length;
  return (
    <ul aria-label={label} className={cn('flex flex-wrap items-center gap-1.5', className)} data-slot="medal_row">
      {shown.map((item) => (
        <li key={item.medal_id}>
          <Tooltip content={item.label}>
            <span
              tabIndex={0}
              className="grid size-8 cursor-default place-items-center rounded-sm bg-muted/70 ring-1 ring-inset ring-border transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MedalIcon medal={item} size={size} />
            </span>
          </Tooltip>
        </li>
      ))}
      {hidden > 0 ? (
        <li>
          <span className="grid h-8 min-w-8 place-items-center rounded-sm bg-muted/70 px-1.5 text-xs font-medium tabular-nums text-muted-foreground ring-1 ring-inset ring-border">
            +{hidden}
          </span>
        </li>
      ) : null}
    </ul>
  );
}

function kind_rank(kind: string): number {
  const order = ['country', 'region', 'verified', 'level', 'streak', 'achievement'];
  const index = order.indexOf(kind);
  return index === -1 ? order.length : index;
}
