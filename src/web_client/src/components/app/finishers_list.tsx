import { Fire } from 'koala-icons';
import { AvatarGroup } from '@/components/ui/avatar-group';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { today_finisher } from '../../api/social_types';
import { accent_palette, format_duration_ms } from '../../shared/social_format';
import { CountryFlag, RegionFlag } from './country_flag';
import { PlayerAvatar } from './player_avatar';
import { PlayerName } from './player_name';
import { ReplayButton } from './replay_button';

/** Everyone who completed today's daily, in finishing order, with their streak. */
export function FinishersList({ items, limit, className }: { items: today_finisher[]; limit?: number; className?: string }) {
  const shown = limit ? items.slice(0, limit) : items;
  return (
    <ol className={cn('flex flex-col', className)}>
      {shown.map((item, index) => (
        <li key={item.user_id} className="flex items-center gap-3 rounded-sm px-2 py-2 transition-colors hover:bg-muted/60">
          <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{item.rank ?? index + 1}</span>
          <PlayerAvatar size="sm" nickname={item.nickname} display_name={item.display_name} avatar_url={item.avatar_url} accent_color={item.accent_color} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-sm">
              <PlayerName nickname={item.nickname} display_name={item.display_name} is_verified={item.is_verified} />
              {item.region ? <RegionFlag code={item.region.code} label={item.region.name} size={11} /> : item.country ? <CountryFlag code={item.country.code} label={item.country.name} size={11} /> : null}
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {item.status === 'won' ? `${item.score ?? 0} pts · ${item.hops} clicks · ${format_duration_ms(item.elapsed_ms)}` : `finished · ${item.hops} clicks`}
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-foreground" title={`${item.current_daily_streak}-day streak`}>
            <Fire className="size-4 text-muted-foreground" />
            {item.current_daily_streak}
          </span>
          {item.attempt_id ? <ReplayButton attempt_id={item.attempt_id} label={`Watch ${item.display_name || item.nickname}’s replay`} className="-me-1" /> : null}
        </li>
      ))}
    </ol>
  );
}

/** Overlapping circles of today's finishers, in finishing order, with a "+N" chip and a count line. */
export function FinishersStack({ items, max = 6, size = 'md', className }: { items: today_finisher[]; max?: number; size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }) {
  if (items.length === 0) {
    return <p className={cn('text-sm text-muted-foreground', className)}>Nobody has finished today’s daily yet. Be the first.</p>;
  }
  // faces first so the stack reads as people; initials get distinct tints instead of a row of default blue
  const faces = [...items].sort((a, b) => Number(Boolean(b.avatar_url)) - Number(Boolean(a.avatar_url)));
  return (
    <div className={cn('flex items-center', size === 'xs' ? 'gap-2' : 'gap-3', className)}>
      <AvatarGroup size={size} max={max} total={items.length}>
        {faces.slice(0, max).map((item, index) => (
          <Tooltip key={item.user_id} content={`${item.display_name || item.nickname} · ${item.current_daily_streak}-day streak`}>
            <PlayerAvatar shape="circle" size={size} nickname={item.nickname} display_name={item.display_name} avatar_url={item.avatar_url} accent_color={stack_tint(item.accent_color, index)} />
          </Tooltip>
        ))}
      </AvatarGroup>
      <span className={cn('text-muted-foreground', size === 'xs' ? 'text-xs' : 'text-sm')}>
        <span className="font-semibold tabular-nums text-foreground">{items.length}</span> {items.length === 1 ? 'runner has' : 'runners have'} finished today
      </span>
    </div>
  );
}

/** Keep a chosen accent; replace the default blue with a palette hue strided by position so neighbours differ. */
function stack_tint(accent: string | null | undefined, index: number): string {
  if (accent && accent !== 'blue') return accent;
  return accent_palette[(index * 3) % accent_palette.length].key;
}
