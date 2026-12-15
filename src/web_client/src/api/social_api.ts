// Social endpoints (profiles, follows, missions, achievements, leaderboards, geo).
import { query_string, request, segment } from './api_client';
import type { attempt_rewards } from '../shared/reward_diff';
import type {
  achievement,
  activity_item,
  claim_response,
  country_option,
  heatmap_response,
  medal_catalog_item,
  missions_response,
  my_profile,
  paged,
  player_card,
  player_sort,
  profile_patch,
  public_attempt,
  public_profile,
  region_option,
  streak_leader,
  today_finisher,
  today_finishers_response,
  wins_leader,
  xp_leader,
} from './social_types';

/** Accepts a bare array, {items}, or a named list key, and always returns {items}. */
export function normalise_list<item_type>(raw: unknown, ...keys: string[]): paged<item_type> {
  if (Array.isArray(raw)) return { items: raw as item_type[] };
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    for (const key of ['items', ...keys]) {
      if (Array.isArray(record[key])) return { ...(record as object), items: record[key] as item_type[] } as paged<item_type>;
    }
  }
  return { items: [] };
}

/**
 * social_service nests the player card in leaderboard rows ({rank|position, player: {...}, streak|value, ...});
 * the UI works with flat rows. Flattens `player` and maps `position` -> rank, `streak` -> current_daily_streak,
 * and the board's generic `value` onto the named field (xp or wins). Already-flat rows pass through.
 */
export function flatten_board_row<row_type>(raw: unknown, value_field?: 'xp' | 'wins'): row_type {
  if (!raw || typeof raw !== 'object') return raw as row_type;
  const { player, position, streak, value, ...rest } = raw as Record<string, unknown>;
  const row: Record<string, unknown> = { ...(player && typeof player === 'object' ? (player as object) : {}), ...rest };
  if (row['rank'] === undefined && typeof position === 'number') row['rank'] = position;
  if (typeof streak === 'number') row['current_daily_streak'] = streak;
  if (typeof value === 'number' && value_field && row[value_field] === undefined) row[value_field] = value;
  if (typeof value === 'number' && value_field === 'xp') row['xp'] = value;
  return row as row_type;
}

function flat_list<row_type>(raw: unknown, value_field?: 'xp' | 'wins'): paged<row_type> {
  const list = normalise_list<unknown>(raw);
  return { ...list, items: list.items.map((item) => flatten_board_row<row_type>(item, value_field)) };
}

function normalise_achievement(raw: Record<string, unknown>): achievement {
  const medal_id = String(raw['medal_id'] ?? raw['icon_medal_id'] ?? raw['icon'] ?? raw['achievement_id'] ?? raw['id'] ?? '');
  return {
    ...(raw as unknown as achievement),
    achievement_id: String(raw['achievement_id'] ?? raw['id'] ?? ''),
    medal_id,
  };
}

function normalise_missions(raw: unknown): missions_response {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const record = raw as Record<string, unknown>;
    if (Array.isArray(record['items'])) return record as unknown as missions_response;
    const daily = Array.isArray(record['daily']) ? (record['daily'] as missions_response['items']) : [];
    const weekly_raw = record['weekly'];
    const weekly = Array.isArray(weekly_raw) ? weekly_raw : weekly_raw ? [weekly_raw] : [];
    return {
      ...(record as object),
      items: [
        ...daily.map((item) => ({ ...item, period: item.period ?? 'daily' })),
        ...(weekly as missions_response['items']).map((item) => ({ ...item, period: item.period ?? 'weekly' })),
      ],
    };
  }
  return { items: normalise_list<missions_response['items'][number]>(raw).items };
}

export const social_api = {
  get_profile: (nickname: string) =>
    request<public_profile>('GET', `/profiles/${segment(nickname)}`, undefined, { auth: 'optional' }),
  get_profile_achievements: async (nickname: string) =>
    normalise_list<Record<string, unknown>>(await request('GET', `/profiles/${segment(nickname)}/achievements`, undefined, { auth: 'optional' }), 'achievements').items.map(normalise_achievement),
  get_profile_activity: async (nickname: string) =>
    normalise_list<activity_item>(await request('GET', `/profiles/${segment(nickname)}/activity`, undefined, { auth: 'optional' })),
  get_profile_heatmap: (nickname: string) =>
    request<heatmap_response>('GET', `/profiles/${segment(nickname)}/heatmap`, undefined, { auth: 'optional' }),
  get_followers: async (nickname: string) =>
    normalise_list<player_card>(await request('GET', `/profiles/${segment(nickname)}/followers`, undefined, { auth: 'optional' })),
  get_following: async (nickname: string) =>
    normalise_list<player_card>(await request('GET', `/profiles/${segment(nickname)}/following`, undefined, { auth: 'optional' })),
  get_profile_attempts: async (nickname: string) =>
    normalise_list<public_attempt>(await request('GET', `/profiles/${segment(nickname)}/attempts`, undefined, { auth: 'optional' })),

  get_my_profile: () => request<my_profile>('GET', '/me/profile', undefined, { auth: 'required' }),
  patch_my_profile: (patch: profile_patch) => request<my_profile>('PATCH', '/me/profile', patch, { auth: 'required' }),
  upload_image: (kind: 'avatar' | 'banner', file: Blob, file_name = 'upload') => {
    const form = new FormData();
    form.append('file', file, file_name);
    return request<my_profile>('POST', `/me/${kind}`, form, { auth: 'required' });
  },
  delete_image: (kind: 'avatar' | 'banner') => request<my_profile>('DELETE', `/me/${kind}`, undefined, { auth: 'required' }),

  get_attempt_rewards: (attempt_id: string) => request<attempt_rewards>('GET', `/me/rewards/${segment(attempt_id)}`, undefined, { auth: 'required' }),
  get_my_missions: async () => normalise_missions(await request('GET', '/me/missions', undefined, { auth: 'required' })),
  claim_mission: (mission_id: string) =>
    request<claim_response>('POST', `/me/missions/${segment(mission_id)}/claim`, {}, { auth: 'required' }),

  get_achievement_catalog: async () =>
    normalise_list<Record<string, unknown>>(await request('GET', '/achievements'), 'achievements').items.map(normalise_achievement),
  get_medal_catalog: async () => normalise_list<medal_catalog_item>(await request('GET', '/medals/catalog'), 'medals').items,

  follow: (nickname: string) => request<unknown>('POST', `/follows/${segment(nickname)}`, {}, { auth: 'required' }),
  unfollow: (nickname: string) => request<unknown>('DELETE', `/follows/${segment(nickname)}`, undefined, { auth: 'required' }),

  get_feed: async () => normalise_list<activity_item>(await request('GET', '/feed', undefined, { auth: 'required' })),
  get_players: async (params: { query?: string; country_code?: string; sort?: player_sort; page?: number; page_size?: number }) =>
    normalise_list<player_card>(await request('GET', `/players${query_string(params)}`, undefined, { auth: 'optional' }), 'players'),

  get_streak_leaders: async () => flat_list<streak_leader>(await request('GET', '/leaderboards/streaks')),
  get_xp_leaders: async () => flat_list<xp_leader>(await request('GET', '/leaderboards/xp'), 'xp'),
  get_wins_leaders: async () => flat_list<wins_leader>(await request('GET', '/leaderboards/wins'), 'wins'),
  get_today_finishers: async (theme?: string): Promise<today_finishers_response> =>
    flat_list<today_finisher>(await request('GET', `/leaderboards/today_finishers${query_string({ theme })}`)),

  get_countries: async () => normalise_list<country_option>(await request('GET', '/geo/countries'), 'countries').items,
  get_regions: async (country_code = 'ES') =>
    normalise_list<region_option>(await request('GET', `/geo/regions${query_string({ country_code })}`), 'regions').items,
};
