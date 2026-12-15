// Pure view logic of the arena screens (kept out of the components so it can be tested).
import type { arena_match_result, arena_match_state, arena_player_view, arena_proximity, arena_queue_state, arena_result, arena_result_reason } from '../api/arena_types';
import { ms_until, type clock_sample } from './arena_clock';

export const bot_offer_after_s = 20;
/** Rated WikiBot matches per player and UTC day (game_service BOT_RATED_PER_DAY); later ones are played unrated. */
export const bot_rated_per_day = 20;

export type match_phase = 'countdown' | 'live' | 'finished';

/** The screen to show: the server status, moved on to "live" once starts_at has passed locally. */
export function match_phase(state: Pick<arena_match_state, 'status' | 'starts_at'>, sample: clock_sample | null, local_now: number = Date.now()): match_phase {
  if (state.status === 'finished') return 'finished';
  if (state.status === 'countdown' && ms_until(state.starts_at, sample, local_now) > 0) return 'countdown';
  return 'live';
}

/** Whole seconds shown on the versus screen (5, 4 … 1), never below 0. */
export function countdown_seconds(starts_at: string, sample: clock_sample | null, local_now: number = Date.now()): number {
  return Math.ceil(ms_until(starts_at, sample, local_now) / 1000);
}

export function me_and_opponent(players: arena_player_view[]): { me: arena_player_view | null; opponent: arena_player_view | null } {
  const me = players.find((player) => player.is_me) ?? null;
  const opponent = players.find((player) => !player.is_me) ?? null;
  return { me, opponent };
}

/** Filled segments of the 3-step proximity meter. */
export function proximity_steps(proximity: arena_proximity): 1 | 2 | 3 {
  if (proximity === 'one_click' || proximity === 'arrived') return 3;
  if (proximity === 'two_clicks') return 2;
  return 1;
}

export function proximity_label(proximity: arena_proximity): string {
  switch (proximity) {
    case 'arrived':
      return 'Reached the target';
    case 'one_click':
      return '1 click away';
    case 'two_clicks':
      return '2 clicks away';
    default:
      return 'Far';
  }
}

/** Seconds spent searching: the server's count when it sends one, else since joined_at. */
export function waited_seconds(queue: arena_queue_state | null | undefined, local_now: number = Date.now()): number {
  if (!queue || queue.status !== 'searching') return 0;
  if (queue.joined_at) {
    const joined = Date.parse(queue.joined_at);
    if (Number.isFinite(joined)) return Math.max(0, Math.floor((local_now - joined) / 1000), queue.waited_s ?? 0);
  }
  return Math.max(0, Math.floor(queue.waited_s ?? 0));
}

/** The WikiBot card appears after 20 s, or as soon as the server offers it. */
export function shows_bot_offer(queue: arena_queue_state | null | undefined, waited_s: number): boolean {
  if (!queue || queue.status !== 'searching') return false;
  return queue.bot_offer || waited_s >= bot_offer_after_s;
}

export function result_title(result: arena_result, reason: arena_result_reason, opponent_is_bot: boolean): string {
  if (reason === 'cancelled') return 'No contest';
  if (result === 'draw') return 'Draw';
  if (result === 'win') {
    if (reason === 'forfeit') return opponent_is_bot ? 'WikiBot forfeited' : 'Your opponent forfeited';
    return opponent_is_bot ? 'You beat WikiBot' : 'You won';
  }
  if (reason === 'forfeit') return 'You forfeited';
  return opponent_is_bot ? 'WikiBot won this one' : 'You lost';
}

export function result_reason_text(reason: arena_result_reason, result: arena_result): string {
  switch (reason) {
    case 'arrived':
      return result === 'win' ? 'First to reach the target' : 'They reached the target first';
    case 'time':
      return 'Time ran out: closer to the target, then fewer clicks, decides it';
    case 'forfeit':
      return result === 'win' ? 'The other player left the match' : 'Forfeits count as a loss';
    case 'cancelled':
      return 'The match ended before anybody clicked, so it does not count'
    default:
      return 'Same distance and the same number of clicks when the clock ran out';
  }
}

/**
 * Why a finished match left the rating alone, or null when it was rated (older servers send no `rated`: rated).
 * A no contest is not rated; WikiBot matches past the daily cap are played for the result only.
 */
export function unrated_note(result: Pick<arena_match_result, 'rated' | 'reason'>, against_bot: boolean): string | null {
  if (result.rated !== false) return null;
  if (result.reason === 'cancelled') return 'No contest, nothing changes';
  if (against_bot) return `Past today’s ${bot_rated_per_day} rated WikiBot matches`;
  return 'This match was not rated';
}

export function result_short(result: arena_result): string {
  return result === 'win' ? 'Win' : result === 'loss' ? 'Loss' : 'Draw';
}

/** Polling interval for a match: every second while it matters, slower once finished. */
export function match_poll_ms(status: arena_match_state['status'] | undefined): number | false {
  if (!status) return 1000;
  return status === 'finished' ? false : 1000;
}

/** A replay lane's position at a clock offset: index of the article on screen (0 = start). */
export function lane_index_at(offsets_ms: number[], position_ms: number): number {
  let index = 0;
  for (const offset of offsets_ms) {
    if (offset <= position_ms) index += 1;
    else break;
  }
  return index;
}
