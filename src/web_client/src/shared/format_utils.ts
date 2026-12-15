import type { attempt_mode, attempt_status, title_ref } from '../api/api_types';

/** mm:ss for a countdown; never negative. */
export function format_countdown(remaining_ms: number): string {
  const total_s = Math.max(0, Math.ceil(remaining_ms / 1000));
  const minutes = Math.floor(total_s / 60);
  const seconds = total_s % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** m:ss of a running clock (floored), e.g. a replay position. */
export function format_clock(ms: number): string {
  const total_s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total_s / 60)}:${String(total_s % 60).padStart(2, '0')}`;
}

/** A display title as plain text: Wikipedia display titles may carry <i>/<b>/<span> markup and entities. */
export function plain_title(display_title: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
  return display_title
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_match, name: string) => entities[name] ?? '')
    .trim();
}

/** Whole seconds, floored, matching the server scoring rule. */
export function elapsed_seconds(elapsed_ms: number): number {
  return Math.max(0, Math.floor(elapsed_ms / 1000));
}

export function format_elapsed(elapsed_ms: number): string {
  return `${elapsed_seconds(elapsed_ms)} s`;
}

/** Client-side mirror of the v2 scoring rule (display only; the server is the authority). */
export function compute_score(status: attempt_status, hops: number, elapsed_ms: number): number {
  if (status !== 'won') return 0;
  return Math.max(0, 1000 - 50 * hops - elapsed_seconds(elapsed_ms));
}

export function status_label(status: attempt_status): string {
  switch (status) {
    case 'active':
      return 'In progress';
    case 'won':
      return 'Reached';
    case 'lost':
      return 'Lost';
    case 'expired':
      return 'Out of time';
    case 'abandoned':
      return 'Gave up';
    default:
      return String(status);
  }
}

const status_words: Record<attempt_status, string> = {
  won: 'won',
  lost: 'lost',
  expired: 'out of time',
  abandoned: 'gave up',
  active: 'in progress',
};

/**
 * Spoiler-free share text: no article titles, only outcome numbers, plain words (no emoji).
 * e.g. "WikiRun 2026-12-02 · won · 5 clicks · 94 s · 656 pts"
 */
export function build_share_text(input: {
  label: string;
  status: attempt_status;
  hops: number;
  elapsed_ms: number;
  score: number;
}): string {
  const word = status_words[input.status] ?? String(input.status);
  const click_word = input.hops === 1 ? 'click' : 'clicks';
  return `WikiRun ${input.label} · ${word} · ${input.hops} ${click_word} · ${elapsed_seconds(input.elapsed_ms)} s · ${input.score} pts`;
}

/**
 * Subtitle of a race result, true for that mode and status: only a finished daily (won, lost or expired) counts for
 * the daily streak; practice never does; a practice race you give up does not count as played for missions.
 */
export function result_subtitle(mode: attempt_mode | null | undefined, status: attempt_status): string {
  const daily = (mode ?? 'daily') === 'daily';
  if (status === 'won') {
    return daily
      ? 'Fewer clicks beat speed. This daily counts for your streak'
      : 'Fewer clicks beat speed. See how your route compares with the short one';
  }
  if (status === 'abandoned') {
    return daily
      ? 'A daily you give up does not count for the streak. Your clicks still count for missions'
      : 'A practice race you give up does not count as played. Practice never affects the daily streak';
  }
  if (!daily) return 'Practice races count for missions, never for the daily streak';
  return status === 'expired' ? 'Out of time, but a finished daily still counts for your streak' : 'A finished daily still counts for your streak';
}

/** UTC date (YYYY-MM-DD) of an ISO timestamp. */
export function utc_date_of(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}

export function format_date_time(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  // Old-wiki style: "14:05, 1 December 2026" (UTC)
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const hh = String(parsed.getUTCHours()).padStart(2, '0');
  const mm = String(parsed.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}, ${parsed.getUTCDate()} ${months[parsed.getUTCMonth()] ?? ''} ${parsed.getUTCFullYear()}`;
}

export function format_long_date(utc_date: string): string {
  const parsed = new Date(`${utc_date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return utc_date;
  return parsed.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
}

export function route_to_plain_text(route: title_ref[]): string {
  return route.map((step) => step.display_title || step.title).join(' → ');
}

/** "Mojang Studios" -> "Mojang_Studios" (wiki URL form). */
export function title_to_path(title: string): string {
  return title.trim().replace(/ /g, '_');
}

/** "mojang_Studios" -> "Mojang Studios" (MediaWiki main-namespace normalisation). */
export function normalise_title(raw: string): string {
  const spaced = raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function wikipedia_url(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title_to_path(title))}`;
}

export function wikipedia_history_url(title: string): string {
  return `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(title_to_path(title))}&action=history`;
}

export function wikipedia_permanent_url(title: string, revision_id: number): string {
  return `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(title_to_path(title))}&oldid=${revision_id}`;
}

/** RFC 4122 v4 id; falls back to getRandomValues where randomUUID is unavailable (non-secure origins). */
export function new_request_id(): string {
  const crypto_ref: Crypto | undefined = globalThis.crypto;
  if (crypto_ref && typeof crypto_ref.randomUUID === 'function') {
    return crypto_ref.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (crypto_ref) {
    crypto_ref.getRandomValues(bytes);
  } else {
    for (let index = 0; index < 16; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const nickname_pattern = /^[a-z0-9_]{3,20}$/;
export const min_password_length = 8;
