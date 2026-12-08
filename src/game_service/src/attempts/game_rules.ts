// Pure game rules (rules_version 2): no I/O, fully unit-tested.
import type { attempt_status } from './attempt_entity.js';

export const RULES_VERSION = 2;
export const DURATION_S = 300;
export const MIN_CHALLENGE_HOPS = 2;
export const MAX_CHALLENGE_HOPS = 4;
export const POINTS_PER_HOP = 50;

// Score on win: max(0, 1000 - 50*hops - floor(elapsed_seconds)). Anything else: 0.
export function compute_score(status: attempt_status, hops: number, elapsed_ms: number): number {
  if (status !== 'won') return 0;
  return Math.max(0, 1000 - POINTS_PER_HOP * hops - Math.floor(Math.max(0, elapsed_ms) / 1000));
}

export function deadline_ms(started_at: Date, duration_s: number): number {
  return started_at.getTime() + duration_s * 1000;
}

export function is_expired(started_at: Date, duration_s: number, now: Date): boolean {
  return now.getTime() > deadline_ms(started_at, duration_s);
}

export function remaining_ms(status: attempt_status, started_at: Date, duration_s: number, now: Date): number {
  if (status !== 'active') return 0;
  return Math.max(0, deadline_ms(started_at, duration_s) - now.getTime());
}

export function elapsed_ms_between(started_at: Date, now: Date, duration_s: number): number {
  return Math.min(Math.max(0, now.getTime() - started_at.getTime()), duration_s * 1000);
}

export function utc_date_of(now: Date): string {
  return now.toISOString().slice(0, 10);
}

// Every article is pinned to one revision per UTC date. The pin date of an
// attempt is the daily challenge's date, or the practice attempt's start date.
export function pin_date_for(challenge_utc_date: string | null, attempt_started_at: Date): string {
  return challenge_utc_date ?? utc_date_of(attempt_started_at);
}
