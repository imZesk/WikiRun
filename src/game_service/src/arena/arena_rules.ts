// Arena rules (pure, unit-tested): ranks, rating updates, WikiBot strength, time-end tiebreak and matchmaking.
import { weighted_update, type glicko_rating } from './glicko2.js';

export const START_RATING: glicko_rating = { rating: 1200, rd: 350, vol: 0.06 };
export const PLACEMENT_MATCHES = 5;
export const MATCH_DURATION_S = 300;
export const COUNTDOWN_S = 5;
export const FORFEIT_AFTER_S = 30;
export const BOT_OFFER_AFTER_S = 20;
export const BOT_RD = 60;
export const BOT_WEIGHT = 0.5;
export const FEATURED_TOP = 100;
/** Queue entries that stopped polling for this long are dropped (the player left the page). */
export const QUEUE_STALE_S = 15;
/** Rated WikiBot matches per user and UTC day; later bot matches are still played but unrated. */
export const BOT_RATED_PER_DAY = 20;
/** Once placed, a win against WikiBot never lifts the display rating into Good article (1600) or above. */
export const BOT_WIN_DISPLAY_CAP = 1599;

export type rank_id = 'unranked' | 'stub' | 'start' | 'c_class' | 'b_class' | 'good' | 'a_class' | 'featured';
export type proximity = 'far' | 'two_clicks' | 'one_click' | 'arrived';
export type match_result = 'win' | 'loss' | 'draw';
/** 'cancelled' = no contest: forfeit during the countdown or before anybody moved (unrated). */
export type result_reason = 'arrived' | 'time' | 'forfeit' | 'draw' | 'cancelled';

// Wikipedia article quality classes (mirrored in web_client shared/arena_ranks).
export const RANKS: ReadonlyArray<{ rank_id: Exclude<rank_id, 'unranked'>; label: string; min: number }> = [
  { rank_id: 'stub', label: 'Stub', min: 0 },
  { rank_id: 'start', label: 'Start', min: 400 },
  { rank_id: 'c_class', label: 'C-class', min: 800 },
  { rank_id: 'b_class', label: 'B-class', min: 1200 },
  { rank_id: 'good', label: 'Good article', min: 1600 },
  { rank_id: 'a_class', label: 'A-class', min: 2000 },
  { rank_id: 'featured', label: 'Featured', min: 2400 },
];

export interface arena_rank_view {
  rank_id: rank_id;
  label: string;
  display_rating: number;
  placement_left: number;
  featured_position: number | null;
}

export function display_rating(rating: number, rd: number): number {
  return Math.max(0, Math.round(rating - 2 * rd));
}

export function rank_class(display: number): { rank_id: Exclude<rank_id, 'unranked'>; label: string } {
  let found = RANKS[0];
  for (const rank of RANKS) if (display >= rank.min) found = rank;
  return { rank_id: found.rank_id, label: found.label };
}

export function rank_view(display: number, placement_left: number, featured_position: number | null = null): arena_rank_view {
  if (placement_left > 0) {
    return {
      rank_id: 'unranked',
      label: `Placement ${PLACEMENT_MATCHES - placement_left}/${PLACEMENT_MATCHES}`,
      display_rating: display,
      placement_left,
      featured_position: null,
    };
  }
  const rank = rank_class(display);
  return {
    rank_id: rank.rank_id,
    label: rank.label,
    display_rating: display,
    placement_left: 0,
    featured_position: rank.rank_id === 'featured' ? featured_position : null,
  };
}

export function score_of(result: match_result): number {
  return result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
}

// ---------------------------------------------------------------- WikiBot

export function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** skill = clamp((player.rating - 600) / 1800, 0.15, 0.95) */
export function bot_skill(player_rating: number): number {
  return clamp((player_rating - 600) / 1800, 0.15, 0.95);
}

/** bot_offset = round((skill - 0.5) * 200) */
export function bot_offset(skill: number): number {
  return Math.round((skill - 0.5) * 200);
}

export function bot_rating(player_rating: number, offset: number): glicko_rating {
  return { rating: player_rating + offset, rd: BOT_RD, vol: 0.06 };
}

/** Think time before a WikiBot click: 5-14 s scaled by skill (better bots are faster) + jitter, times `scale`. */
export function bot_think_ms(skill: number, random: () => number = Math.random, scale = 1): number {
  const base_s = 14 - 9 * clamp(skill, 0, 1);
  const jitter_s = (random() - 0.5) * 3;
  return Math.max(250, Math.round(clamp(base_s + jitter_s, 4, 15) * 1000 * scale));
}

// ---------------------------------------------------------------- ratings

export interface rating_outcome {
  before: glicko_rating;
  after: glicko_rating;
  display_before: number;
  display_after: number;
  delta: number;
}

/**
 * Rating change of one human player. Bot opponents count at half weight, and once placed a WikiBot win cannot lift
 * the display rating above BOT_WIN_DISPLAY_CAP (Good article and up must be earned against people).
 */
export function rate_player(
  player: glicko_rating,
  opponent: glicko_rating,
  result: match_result,
  vs_bot: boolean,
  shown_before: number | null = null,
  placed = false,
): rating_outcome {
  const after = weighted_update(player, opponent, score_of(result), vs_bot ? BOT_WEIGHT : 1);
  const display_before = shown_before ?? display_rating(player.rating, player.rd);
  const raw_after = display_rating(after.rating, after.rd);
  // rating - 2*rd rises as rd shrinks, so a loss could show "+N". Once placed, the visible number only moves the way the result says.
  let display_after = !placed
    ? raw_after
    : result === 'win'
      ? Math.max(display_before, raw_after)
      : result === 'loss'
        ? Math.min(display_before, raw_after)
        : raw_after;
  if (placed && vs_bot && display_after > display_before) display_after = Math.min(display_after, Math.max(display_before, BOT_WIN_DISPLAY_CAP));
  return { before: player, after, display_before, display_after, delta: display_after - display_before };
}

// ---------------------------------------------------------------- match result

const PROXIMITY_ORDER: Record<proximity, number> = { far: 0, two_clicks: 1, one_click: 2, arrived: 3 };

export interface time_end_player {
  proximity: proximity;
  clicks: number;
}

/**
 * Clock ran out: better proximity wins. Both still far: a draw, unless exactly one of them never clicked (that one
 * loses). Equal and closer than far: fewer clicks wins, else draw. Returns the winning slot or null.
 */
export function time_end_winner(players: [time_end_player, time_end_player]): 0 | 1 | null {
  const [a, b] = players;
  const pa = PROXIMITY_ORDER[a.proximity] ?? 0;
  const pb = PROXIMITY_ORDER[b.proximity] ?? 0;
  if (pa !== pb) return pa > pb ? 0 : 1;
  if (pa === 0) {
    if ((a.clicks === 0) !== (b.clicks === 0)) return a.clicks === 0 ? 1 : 0;
    return null;
  }
  if (a.clicks !== b.clicks) return a.clicks < b.clicks ? 0 : 1;
  return null;
}

export function result_for_slot(slot: number, winner_slot: number | null): match_result {
  if (winner_slot === null) return 'draw';
  return slot === winner_slot ? 'win' : 'loss';
}

// ---------------------------------------------------------------- matchmaking

export interface queue_candidate {
  user_id: string;
  theme: string | null;
  rating: number;
  joined_at: Date;
}

/** Rating window of a waiting player: 150 + 25 * seconds waited. */
export function rating_window(joined_at: Date, now: Date): number {
  return 150 + 25 * Math.max(0, (now.getTime() - joined_at.getTime()) / 1000);
}

export function themes_compatible(a: string | null, b: string | null): boolean {
  return a === null || b === null || a === b;
}

/** Greedy pairing, oldest first: each player takes the oldest compatible opponent within the wider of both windows. */
export function find_pairs(entries: queue_candidate[], now: Date): Array<[queue_candidate, queue_candidate]> {
  const waiting = [...entries].sort((a, b) => a.joined_at.getTime() - b.joined_at.getTime() || a.user_id.localeCompare(b.user_id));
  const taken = new Set<string>();
  const pairs: Array<[queue_candidate, queue_candidate]> = [];
  for (const entry of waiting) {
    if (taken.has(entry.user_id)) continue;
    for (const other of waiting) {
      if (other.user_id === entry.user_id || taken.has(other.user_id)) continue;
      if (!themes_compatible(entry.theme, other.theme)) continue;
      const window = Math.max(rating_window(entry.joined_at, now), rating_window(other.joined_at, now));
      if (Math.abs(entry.rating - other.rating) > window) continue;
      taken.add(entry.user_id);
      taken.add(other.user_id);
      pairs.push([entry, other]);
      break;
    }
  }
  return pairs;
}

/** Theme of a paired match: the specific one if any player chose one, else any (null). */
export function match_theme(a: string | null, b: string | null): string | null {
  return a ?? b ?? null;
}
