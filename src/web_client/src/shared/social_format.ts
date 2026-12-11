// Display helpers for the social site (pure functions, unit tested).

/** level = floor(sqrt(xp / 100)) + 1, the SPEC rule. */
export function level_for_xp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
}

/** XP at which a level starts: inverse of level_for_xp. */
export function xp_at_level(level: number): number {
  return 100 * (level - 1) ** 2;
}

export interface level_progress {
  level: number;
  xp_into_level: number;
  xp_for_next_level: number;
  percent: number;
}

export function level_progress(xp: number, given?: { level?: number; xp_into_level?: number; xp_for_next_level?: number }): level_progress {
  const level = given?.level ?? level_for_xp(xp);
  const span = xp_at_level(level + 1) - xp_at_level(level);
  const into = given?.xp_into_level ?? Math.max(0, xp - xp_at_level(level));
  const needed = given?.xp_for_next_level ?? span;
  const percent = needed > 0 ? Math.min(100, Math.round((into / needed) * 100)) : 100;
  return { level, xp_into_level: into, xp_for_next_level: needed, percent };
}

export type streak_tier = 0 | 3 | 7 | 30 | 100;

/** Highest flame tier reached by a streak length. */
export function streak_tier(days: number): streak_tier {
  if (days >= 100) return 100;
  if (days >= 30) return 30;
  if (days >= 7) return 7;
  if (days >= 3) return 3;
  return 0;
}

const day_ms = 86400000;

export function utc_today(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * The current streak as it should be shown today: a streak whose last finished
 * daily is older than yesterday (UTC) is broken, whatever the stored number says.
 */
export function live_streak(current: number, last_daily_date: string | null | undefined, now: Date = new Date()): number {
  if (!last_daily_date || current <= 0) return 0;
  const today = Date.parse(`${utc_today(now)}T00:00:00Z`);
  const last = Date.parse(`${last_daily_date}T00:00:00Z`);
  if (Number.isNaN(last)) return current;
  const gap_days = Math.round((today - last) / day_ms);
  return gap_days <= 1 ? current : 0;
}

/** Whether today's daily is still to be played to keep the streak alive. */
export function streak_at_risk(current: number, last_daily_date: string | null | undefined, now: Date = new Date()): boolean {
  return live_streak(current, last_daily_date, now) > 0 && last_daily_date !== utc_today(now);
}

export function streak_label(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

export function format_duration_ms(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '-';
  const total_s = Math.floor(ms / 1000);
  if (total_s < 60) return `${total_s} s`;
  const minutes = Math.floor(total_s / 60);
  const seconds = total_s % 60;
  if (minutes < 60) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export function format_number(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '-';
  return value.toLocaleString('en-US');
}

export function format_percent(rate: number | null | undefined): string {
  if (rate === null || rate === undefined) return '-';
  const value = rate <= 1 ? rate * 100 : rate;
  return `${Math.round(value)}%`;
}

export function relative_time(iso: string, now: Date = new Date()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const seconds = Math.round((now.getTime() - then) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(then).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function initials_of(name: string): string {
  const parts = name.replace(/_/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0] ?? '?').slice(0, 2).toUpperCase();
  return `${(parts[0] ?? '')[0] ?? ''}${(parts[1] ?? '')[0] ?? ''}`.toUpperCase();
}

/** The fixed accent palette a profile can pick (same keys as social_service's medals.json). */
export const accent_palette: readonly { key: string; label: string; hex: string }[] = [
  { key: 'teal', label: 'Teal', hex: '#14b8a6' },
  { key: 'sky', label: 'Sky', hex: '#0ea5e9' },
  { key: 'blue', label: 'Blue', hex: '#3b82f6' },
  { key: 'indigo', label: 'Indigo', hex: '#6366f1' },
  { key: 'violet', label: 'Violet', hex: '#8b5cf6' },
  { key: 'pink', label: 'Pink', hex: '#ec4899' },
  { key: 'rose', label: 'Rose', hex: '#f43f5e' },
  { key: 'red', label: 'Red', hex: '#ef4444' },
  { key: 'orange', label: 'Orange', hex: '#f97316' },
  { key: 'amber', label: 'Amber', hex: '#f59e0b' },
  { key: 'lime', label: 'Lime', hex: '#84cc16' },
  { key: 'green', label: 'Green', hex: '#22c55e' },
  { key: 'slate', label: 'Slate', hex: '#64748b' },
];

export function accent_hex(key: string | null | undefined): string {
  if (key && /^#[0-9a-f]{6}$/i.test(key)) return key;
  return accent_palette.find((item) => item.key === key)?.hex ?? accent_palette[0]!.hex;
}

/** "1 day", "3 days"; pass the plural when it is irregular ("dailies"). */
export function plural(count: number | null | undefined, singular: string, plural_form = `${singular}s`): string {
  const value = count ?? 0;
  return `${format_number(value)} ${value === 1 ? singular : plural_form}`;
}
