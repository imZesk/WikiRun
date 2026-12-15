// Server-time offset for arena matches: both players' clocks start at the same server
// timestamp, so the local clock is corrected with server_now from every poll (NTP-style:
// the server answered roughly half-way through the round trip; low-latency samples win).

export interface clock_sample {
  /** server time minus local time, in ms. */
  offset_ms: number;
  rtt_ms: number;
  /** Local time the sample was taken. */
  at: number;
}

/** One sample from a request sent at `sent_at` and answered at `received_at` (local ms). */
export function sample_offset(server_now_iso: string, sent_at: number, received_at: number): clock_sample | null {
  const server_ms = Date.parse(server_now_iso);
  if (!Number.isFinite(server_ms) || received_at < sent_at) return null;
  const rtt_ms = received_at - sent_at;
  return { offset_ms: Math.round(server_ms - (sent_at + rtt_ms / 2)), rtt_ms, at: received_at };
}

/** How long a fast sample keeps beating slower ones before a fresh one replaces it. */
const sample_ttl_ms = 30_000;

/** Keep the most trustworthy sample: the lowest round trip, unless it has gone stale. */
export function merge_sample(previous: clock_sample | null, next: clock_sample | null): clock_sample | null {
  if (!next) return previous;
  if (!previous) return next;
  if (next.at - previous.at > sample_ttl_ms) return next;
  return next.rtt_ms <= previous.rtt_ms ? next : previous;
}

export function server_now_ms(sample: clock_sample | null, local_now: number = Date.now()): number {
  return local_now + (sample?.offset_ms ?? 0);
}

/** Milliseconds until an ISO server instant, as seen through the corrected clock (>= 0). */
export function ms_until(iso: string, sample: clock_sample | null, local_now: number = Date.now()): number {
  const target = Date.parse(iso);
  if (!Number.isFinite(target)) return 0;
  return Math.max(0, target - server_now_ms(sample, local_now));
}
