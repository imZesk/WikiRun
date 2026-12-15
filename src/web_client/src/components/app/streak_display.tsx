import { Fire } from 'koala-icons';
import { cn } from '@/lib/utils';
import { live_streak, streak_at_risk, streak_label, streak_tier, utc_today } from '../../shared/social_format';

interface streak_display_props {
  current: number;
  last_daily_date?: string | null;
  longest?: number;
  size?: 'sm' | 'md' | 'lg';
  /** Injectable clock for tests. */
  now?: Date;
  className?: string;
}

export type streak_state = 'none' | 'done_today' | 'at_risk';

export function streak_state_of(current: number, last_daily_date: string | null | undefined, now: Date = new Date()): streak_state {
  const live = live_streak(current, last_daily_date, now);
  if (live === 0) return 'none';
  if (last_daily_date === utc_today(now)) return 'done_today';
  return streak_at_risk(current, last_daily_date, now) ? 'at_risk' : 'done_today';
}

/** A flame with the live streak. Grey when broken, amber when today's daily is still to do. */
export function StreakDisplay({ current, last_daily_date, longest, size = 'md', now, className }: streak_display_props) {
  const live = live_streak(current, last_daily_date, now);
  const state = streak_state_of(current, last_daily_date, now);
  const tier = streak_tier(live);
  const text_size = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-sm' : 'text-lg';
  const icon_size = size === 'lg' ? 'size-8' : size === 'sm' ? 'size-4' : 'size-5';
  const title =
    state === 'none'
      ? 'No active streak. Finish any of today’s dailies to start one.'
      : state === 'at_risk'
        ? `${streak_label(live)} streak. Finish any of today’s dailies (UTC) to keep it.`
        : `${streak_label(live)} streak. Safe for today.`;
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 font-semibold tabular-nums', text_size, className)}
      data-streak_state={state}
      data-streak_tier={tier}
      title={title}
      aria-label={title}
    >
      <Fire
        className={cn(
          icon_size,
          state === 'none' && 'text-muted-foreground',
          state === 'at_risk' && 'text-warning',
          state === 'done_today' && 'text-foreground',
        )}
      />
      <span>{live}</span>
      {longest !== undefined && size !== 'sm' ? <span className="text-xs font-normal text-muted-foreground">best {longest}</span> : null}
    </span>
  );
}
