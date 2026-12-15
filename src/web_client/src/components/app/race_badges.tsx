import { Calendar, CheckCircle, Clock, ShieldStar, Shuffle, SignOut, XCircle } from 'koala-icons';
import { Badge } from '@/components/ui/badge';
import type { attempt_status } from '../../api/api_types';
import { status_label } from '../../shared/format_utils';
import { theme_label_of, theme_of } from '../../shared/themes';

type badge_size = 'sm' | 'md' | 'lg';

/** Race outcome as a squared "modern" badge: neutral surface, the icon carries the tone. */
export function StatusBadge({ status, size = 'md' }: { status: attempt_status; size?: badge_size }) {
  const tone = status === 'won' ? 'success' : status === 'abandoned' ? 'default' : status === 'active' ? 'info' : 'warning';
  const Icon = status === 'won' ? CheckCircle : status === 'abandoned' ? SignOut : status === 'lost' ? XCircle : Clock;
  return <Badge variant={tone} appearance="modern" size={size}><Icon /> {status_label(status)}</Badge>;
}

/** Daily (ranked) or practice, same squared look. Arena duels read "Ranked match". */
export function ModeBadge({ mode, size = 'md' }: { mode: string; size?: badge_size }) {
  if (mode === 'duel') {
    return (
      <Badge variant="info" appearance="modern" size={size}>
        <ShieldStar /> Ranked match
      </Badge>
    );
  }
  const daily = mode === 'daily';
  return (
    <Badge variant={daily ? 'teal' : 'default'} appearance="modern" size={size}>
      {daily ? <Calendar /> : <Shuffle />} {daily ? 'Daily' : 'Practice'}
    </Badge>
  );
}

/** The themed daily a race belongs to: its one glyph and label, same squared neutral look (no per-theme colour). */
export function ThemeBadge({ theme, label, size = 'md' }: { theme: string | null | undefined; label?: string | null; size?: badge_size }) {
  const Icon = theme_of(theme).icon;
  return (
    <Badge variant="default" appearance="modern" size={size}>
      <Icon /> {theme_label_of(theme, label)}
    </Badge>
  );
}
