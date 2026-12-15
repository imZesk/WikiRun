// Ranked arena endpoints (1v1 against a player or WikiBot). Moves go through the normal
// attempt endpoint with the player's duel attempt_id (api_client.submit_move).
import { query_string, request, segment } from './api_client';
import type {
  arena_history_response,
  arena_leaderboard_response,
  arena_match_state,
  arena_profile,
  arena_queue_state,
  arena_replay,
} from './arena_types';

const theme_body = (theme: string | null | undefined) => ({ theme: theme && theme !== 'any' ? theme : null });

export const arena_api = {
  join_queue: (theme?: string | null) => request<arena_queue_state>('POST', '/arena/queue', theme_body(theme), { auth: 'required' }),
  get_queue: () => request<arena_queue_state>('GET', '/arena/queue', undefined, { auth: 'required' }),
  leave_queue: () => request<null>('DELETE', '/arena/queue', undefined, { auth: 'required' }),
  /** Leaves the queue and starts a match against WikiBot (AI, half rating weight). */
  play_bot: (theme?: string | null) => request<arena_match_state>('POST', '/arena/queue/bot', theme_body(theme), { auth: 'required' }),

  /** Poll every second while live: it also counts as the heartbeat. */
  get_match: (match_id: string) => request<arena_match_state>('GET', `/arena/matches/${segment(match_id)}`, undefined, { auth: 'required' }),
  forfeit: (match_id: string) => request<arena_match_state>('POST', `/arena/matches/${segment(match_id)}/forfeit`, {}, { auth: 'required' }),
  get_replay: (match_id: string) => request<arena_replay>('GET', `/arena/matches/${segment(match_id)}/replay`, undefined, { auth: 'optional' }),

  get_me: () => request<arena_profile>('GET', '/arena/me', undefined, { auth: 'required' }),
  get_player: (nickname: string) => request<arena_profile>('GET', `/arena/players/${segment(nickname)}`),
  get_leaderboard: (limit = 50) => request<arena_leaderboard_response>('GET', `/arena/leaderboard${query_string({ limit })}`),
  get_history: (nickname?: string, limit = 20) =>
    request<arena_history_response>('GET', `/arena/history${query_string({ nickname, limit })}`, undefined, { auth: 'optional' }),
};
