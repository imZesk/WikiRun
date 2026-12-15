import { Robot } from 'koala-icons';
import { Badge } from '@/components/ui/badge';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { arena_rank_view } from '../../api/arena_types';
import { rank_caption, rank_icon_url, rank_label } from '../../shared/arena_ranks';

/** The pixel-art medal of an arena class (16 grid, shown at whole multiples). */
export function RankMedal({ rank_id, size = 32, className }: { rank_id: string; size?: 16 | 20 | 24 | 32 | 48 | 64; className?: string }) {
  return (
    <img
      src={rank_icon_url(rank_id)}
      alt={rank_label(rank_id)}
      width={size}
      height={size}
      draggable={false}
      className={cn('block shrink-0 select-none [image-rendering:pixelated]', className)}
    />
  );
}

/** Squared badge: medal + class ("B-class", "Featured #4", "Placement 2/5"). */
export function RankBadge({ rank, size = 'md', show_rating = false, className }: { rank: arena_rank_view; size?: 'sm' | 'md' | 'lg'; show_rating?: boolean; className?: string }) {
  const medal_size = size === 'lg' ? 20 : 16;
  return (
    <Badge variant="default" appearance="modern" size={size} className={cn('gap-1.5', className)}>
      <RankMedal rank_id={rank.rank_id} size={medal_size} />
      <span>{rank_caption(rank)}</span>
      {show_rating && rank.placement_left === 0 ? <span className="tabular-nums text-muted-foreground">{rank.display_rating}</span> : null}
    </Badge>
  );
}

/** A medal tile that matches the profile medal strip, with the rank on hover. */
export function RankMedalTile({ rank }: { rank: arena_rank_view }) {
  const tip = rank.placement_left > 0 ? `Ranked: ${rank_caption(rank)}` : `Ranked: ${rank_caption(rank)} · ${rank.display_rating}`;
  return (
    <Tooltip content={tip}>
      <span
        tabIndex={0}
        className="grid size-8 cursor-default place-items-center rounded-sm bg-muted/70 ring-1 ring-inset ring-border transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="rank_medal_tile"
      >
        <RankMedal rank_id={rank.rank_id} size={20} />
      </span>
    </Tooltip>
  );
}

/** WikiBot is always labelled as an AI. */
export function AiTag({ size = 'sm', className }: { size?: 'sm' | 'md'; className?: string }) {
  return (
    <Badge variant="purple" appearance="modern" size={size} className={className} title="WikiBot is an AI opponent">
      <Robot /> AI
    </Badge>
  );
}
