// Typed snake_case contracts of the ranked arena API (gateway, base /api/arena).
import type { article_summary } from './api_types';
import type { arena_rank_id } from '../shared/arena_ranks';

export type arena_kind = 'human' | 'bot';
export type arena_proximity = 'far' | 'two_clicks' | 'one_click' | 'arrived';
export type arena_result = 'win' | 'loss' | 'draw';
/** 'cancelled' = no contest: a forfeit during the countdown or before anybody clicked (a draw, not rated). */
export type arena_result_reason = 'arrived' | 'time' | 'forfeit' | 'draw' | 'cancelled';
export type arena_match_status = 'countdown' | 'live' | 'finished';

export interface arena_rank_view {
  rank_id: arena_rank_id;
  label: string;
  display_rating: number;
  placement_left: number;
  featured_position: number | null;
}

export interface arena_queue_state {
  status: 'idle' | 'searching' | 'matched';
  joined_at?: string;
  waited_s?: number;
  bot_offer: boolean;
  players_searching: number;
  match_id?: string;
}

export interface arena_player_view {
  slot: 0 | 1;
  kind: arena_kind;
  nickname: string;
  display_name: string;
  avatar_url: string | null;
  accent: string | null;
  country: string | null;
  rank: arena_rank_view;
  clicks: number;
  proximity: arena_proximity;
  arrived_at: string | null;
  is_me: boolean;
}

export interface arena_route {
  slot: 0 | 1;
  titles: string[];
}

export interface arena_match_result {
  winner_slot: 0 | 1 | null;
  reason: arena_result_reason;
  my_result: arena_result;
  my_delta: number;
  /** False for a no contest and for WikiBot matches over the daily cap: no rating change (older servers omit it). */
  rated?: boolean;
  my_rank_before: arena_rank_view;
  my_rank_after: arena_rank_view;
  routes: arena_route[];
}

export interface arena_match_state {
  id: string;
  kind: arena_kind;
  status: arena_match_status;
  theme: string | null;
  server_now: string;
  /** False when the match was created unrated (WikiBot over the daily cap) or became a no contest. */
  rated?: boolean;
  starts_at: string;
  ends_at: string;
  start: article_summary;
  target: article_summary;
  shortest_hops: number | null;
  my_attempt_id: string | null;
  players: arena_player_view[];
  result: arena_match_result | null;
}

export interface arena_profile {
  nickname: string;
  rank: arena_rank_view;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
  best_display_rating: number;
  recent: arena_result[];
}

export interface arena_leaderboard_row {
  position: number;
  nickname: string;
  display_name: string;
  avatar_url: string | null;
  accent: string | null;
  country: string | null;
  rank: arena_rank_view;
  games: number;
  wins: number;
}

export interface arena_leaderboard_response {
  items: arena_leaderboard_row[];
}

export interface arena_history_row {
  match_id: string;
  finished_at: string;
  kind: arena_kind;
  opponent: { nickname: string; display_name: string; avatar_url: string | null; kind: arena_kind };
  result: arena_result;
  delta: number;
  /** One of the five placement matches: the rating swing is not shown */
  placement?: boolean;
  /** False for a no contest or a WikiBot match past the daily cap (no rating change). */
  rated?: boolean;
  reason?: arena_result_reason | null;
  clicks: number;
  opponent_clicks: number;
  start_title: string;
  target_title: string;
}

export interface arena_history_response {
  items: arena_history_row[];
}

export interface arena_replay_move {
  seq: number;
  from_title: string;
  to_title: string;
  offset_ms: number;
  reason?: string;
}

export interface arena_replay_player {
  slot: 0 | 1;
  kind: arena_kind;
  nickname: string;
  display_name: string;
  avatar_url: string | null;
  result: arena_result | null;
  moves: arena_replay_move[];
}

export interface arena_replay {
  match_id: string;
  kind: arena_kind;
  start: article_summary;
  target: article_summary;
  starts_at: string;
  players: arena_replay_player[];
}
