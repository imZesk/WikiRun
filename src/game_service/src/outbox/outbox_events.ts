import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { attempt_entity } from '../attempts/attempt_entity.js';
import { pin_date_for } from '../attempts/game_rules.js';
import type { challenge_entity } from '../challenges/challenge_entity.js';
import { theme_label, theme_label_sql, theme_or_default } from '../themes/themes.js';
import type { app_user_entity } from '../users/app_user_entity.js';
import { outbox_event_entity } from './outbox_event_entity.js';

// Domain events game_service -> social_service (POST /internal/events).

export type outbox_event_type = 'user_registered' | 'attempt_finished' | 'arena_match_finished';

export interface user_registered_payload {
  user_id: string;
  nickname: string;
  country_code: string | null;
  region_code: string | null;
  registered_at: string;
}

export interface attempt_finished_payload {
  attempt_id: string;
  user_id: string;
  nickname: string;
  mode: string;
  status: string;
  score: number;
  hops: number;
  elapsed_ms: number;
  hints_used: number;
  utc_date: string;
  start_title: string;
  target_title: string;
  route_titles: string[];
  finished_at: string;
  // extension (not in the minimal contract): lets social_service grant one_shot
  shortest_hops: number | null;
  // themed dailies (absent in events written before themes existed = general)
  theme: string;
  theme_label: string;
}

/** One per human player of a finished arena match (src/arena). */
export interface arena_match_finished_payload {
  match_id: string;
  user_id: string;
  nickname: string;
  opponent_kind: 'human' | 'bot';
  opponent_user_id: string | null;
  opponent_nickname: string;
  result: 'win' | 'loss' | 'draw';
  reason: 'arrived' | 'time' | 'forfeit' | 'draw';
  /** false: WikiBot match over the daily cap (delta 0, ratings untouched). No-contest matches write no event. */
  rated: boolean;
  delta: number;
  display_before: number;
  display_after: number;
  /** rank after the match ('unranked' while placement matches are left) */
  rank_id: string;
  rank_before_id: string;
  placement_left: number;
  clicks: number;
  finished_at: string;
}

export interface new_outbox_event {
  event_id: string;
  event_type: outbox_event_type;
  occurred_at: Date;
  payload: user_registered_payload | attempt_finished_payload | arena_match_finished_payload;
}

export function build_user_registered_event(user: app_user_entity, registered_at: Date): new_outbox_event {
  return {
    event_id: randomUUID(),
    event_type: 'user_registered',
    occurred_at: registered_at,
    payload: {
      user_id: user.user_id,
      nickname: user.nickname,
      country_code: user.country_code ?? null,
      region_code: user.region_code ?? null,
      registered_at: registered_at.toISOString(),
    },
  };
}

/** Event for an attempt that just left the active state (won, abandoned, expired, lost). */
export function build_attempt_finished_event(
  attempt: attempt_entity,
  challenge: challenge_entity,
  route_titles: string[],
  nickname: string,
): new_outbox_event {
  const finished_at = attempt.finished_at ?? new Date();
  return {
    event_id: randomUUID(),
    event_type: 'attempt_finished',
    occurred_at: finished_at,
    payload: {
      attempt_id: attempt.attempt_id,
      user_id: attempt.user_id,
      nickname,
      mode: attempt.mode,
      status: attempt.status,
      score: attempt.score ?? 0,
      hops: attempt.hops,
      elapsed_ms: attempt.elapsed_ms ?? 0,
      hints_used: attempt.hints_used ?? 0,
      utc_date: pin_date_for(challenge.utc_date, attempt.started_at),
      start_title: challenge.start_title,
      target_title: challenge.target_title,
      route_titles,
      finished_at: finished_at.toISOString(),
      shortest_hops: typeof challenge.shortest_hops === 'number' ? challenge.shortest_hops : null,
      theme: theme_or_default(challenge.theme),
      theme_label: theme_label(challenge.theme),
    },
  };
}

/** Inserts an outbox row with the given transaction's entity manager. */
export async function insert_outbox_event(manager: EntityManager, event: new_outbox_event): Promise<void> {
  await manager.getRepository(outbox_event_entity).insert({
    event_id: event.event_id,
    event_type: event.event_type,
    payload: event.payload as any,
    occurred_at: event.occurred_at,
  });
}

/**
 * SQL that builds the attempt_finished payload for rows of an `expired` CTE
 * (aliased e, with columns from attempt + c_utc_date, start_title, target_title, shortest_hops, c_theme)
 * joined with app_user u. Must stay in sync with build_attempt_finished_event.
 */
export const ATTEMPT_FINISHED_PAYLOAD_SQL = `jsonb_build_object(
  'attempt_id', e.attempt_id,
  'user_id', e.user_id,
  'nickname', u.nickname,
  'mode', e.mode,
  'status', e.status,
  'score', COALESCE(e.score, 0),
  'hops', e.hops,
  'elapsed_ms', COALESCE(e.elapsed_ms, 0),
  'hints_used', e.hints_used,
  'utc_date', to_char(COALESCE(e.c_utc_date, (e.started_at AT TIME ZONE 'UTC')::date), 'YYYY-MM-DD'),
  'start_title', e.start_title,
  'target_title', e.target_title,
  'route_titles', jsonb_build_array(e.start_title) || COALESCE(
      (SELECT jsonb_agg(m.to_title ORDER BY m.sequence) FROM move m WHERE m.attempt_id = e.attempt_id), '[]'::jsonb),
  'finished_at', to_char(e.finished_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'shortest_hops', e.shortest_hops,
  'theme', COALESCE(e.c_theme, 'general'),
  'theme_label', ${theme_label_sql('e.c_theme')}
)`;
