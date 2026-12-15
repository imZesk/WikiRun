// Typed snake_case contracts of the v3 social API (gateway /api -> social_service).
// The client is tolerant: optional fields may be missing and lists may come as
// a bare array or as {items}; see normalise_* helpers in social_api.ts.

export type medal_kind = 'country' | 'region' | 'verified' | 'level' | 'achievement' | 'streak' | string;
export type achievement_tier = 'bronze' | 'silver' | 'gold';
export type accent_color = string;
export type player_sort = 'xp' | 'streak' | 'recent';

export interface medal {
  medal_id: string;
  kind: medal_kind;
  label: string;
  icon_url: string;
}

export interface place_ref {
  code: string;
  name: string;
  flag_url: string;
}

export interface user_stats {
  races_total: number;
  daily_played: number;
  daily_won: number;
  practice_played: number;
  practice_won: number;
  win_rate: number;
  best_score: number | null;
  fastest_win_ms: number | null;
  fewest_hops_win: number | null;
  avg_hops_won: number | null;
  total_clicks: number;
  total_time_ms: number;
  hints_used_total: number;
  xp: number;
  level: number;
  xp_into_level?: number;
  xp_for_next_level?: number;
  current_daily_streak: number;
  longest_daily_streak: number;
  last_daily_date: string | null;
}

export interface player_card {
  user_id: string;
  nickname: string;
  display_name: string | null;
  avatar_url: string | null;
  accent_color?: accent_color | null;
  country?: place_ref | null;
  region?: place_ref | null;
  is_verified?: boolean;
  level?: number;
  xp?: number;
  current_daily_streak?: number;
  longest_daily_streak?: number;
  is_following?: boolean;
}

export interface public_profile {
  user_id: string;
  nickname: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  accent_color: accent_color | null;
  country: place_ref | null;
  region: place_ref | null;
  favorite_article?: string | null;
  is_verified: boolean;
  created_at: string;
  level: number;
  xp: number;
  xp_into_level?: number;
  xp_for_next_level?: number;
  stats: user_stats;
  medals: medal[];
  showcase_medals: medal[];
  achievements_unlocked_count: number;
  followers_count: number;
  following_count: number;
  is_following?: boolean;
  is_friend?: boolean;
}

/** GET /api/me/profile: the public profile plus the raw editable fields. */
export interface my_profile extends public_profile {
  country_code: string | null;
  region_code: string | null;
  showcase_medal_ids?: string[];
}

export interface profile_patch {
  display_name?: string | null;
  bio?: string | null;
  accent_color?: accent_color | null;
  country_code?: string;
  region_code?: string | null;
  favorite_article?: string | null;
  showcase_medals?: string[];
}

export interface achievement {
  achievement_id: string;
  name: string;
  description: string;
  tier: achievement_tier;
  medal_id: string;
  icon_url?: string;
  xp: number;
  unlocked_at?: string | null;
  progress?: number | null;
  target?: number | null;
}

export interface mission {
  mission_id: string;
  title: string;
  description?: string;
  period: 'daily' | 'weekly' | string;
  period_key: string;
  progress: number;
  target: number;
  xp: number;
  completed_at: string | null;
  claimed_at: string | null;
}

export interface missions_response {
  utc_date?: string;
  week_key?: string;
  items: mission[];
}

export interface claim_response {
  mission?: mission;
  xp_awarded?: number;
  xp?: number;
  level?: number;
}

export type activity_kind = 'won_daily' | 'new_streak_record' | 'achievement_unlocked' | 'level_up' | 'followed' | string;

export interface activity_item {
  activity_id: string;
  kind: activity_kind;
  created_at: string;
  actor: player_card;
  payload: Record<string, unknown>;
}

export interface heatmap_day {
  date: string;
  /** 0 = no daily, 1 = finished (lost), 2 = won */
  value: number;
  score?: number | null;
  /** How many themed dailies were finished that day. */
  themes_completed?: number;
}

export interface heatmap_response {
  from?: string;
  to?: string;
  days: heatmap_day[];
  current_daily_streak?: number;
  longest_daily_streak?: number;
}

export interface public_attempt {
  attempt_id: string;
  mode: 'daily' | 'practice' | 'duel';
  theme?: string;
  theme_label?: string;
  status: string;
  score: number | null;
  hops: number;
  elapsed_ms: number | null;
  utc_date: string | null;
  start_title: string;
  target_title: string;
  route_titles?: string[] | null;
  finished_at: string;
}

export interface paged<item_type> {
  items: item_type[];
  total?: number;
  page?: number;
  page_size?: number;
}

export interface streak_leader extends player_card {
  rank: number;
  current_daily_streak: number;
  longest_daily_streak: number;
}

export interface xp_leader extends player_card {
  rank: number;
  xp: number;
  level: number;
}

export interface wins_leader extends player_card {
  rank: number;
  wins?: number;
  daily_won?: number;
  races_total?: number;
}

export interface today_finisher extends player_card {
  rank?: number;
  /** Opens /replay/:attempt_id (spoiler-guarded by the server). */
  attempt_id?: string;
  theme?: string;
  status: string;
  score: number | null;
  hops: number;
  elapsed_ms: number | null;
  finished_at: string;
  current_daily_streak: number;
}

export interface country_option {
  code: string;
  name_en: string;
  name_es: string;
  flag_url: string;
}

export interface region_option {
  code: string;
  name: string;
  flag_url: string;
}

export interface medal_catalog_item {
  medal_id: string;
  kind: medal_kind;
  label?: string;
  label_en?: string;
  label_es?: string;
  icon_url?: string;
  file?: string;
}

export interface today_finishers_response extends paged<today_finisher> {
  utc_date?: string;
  theme?: string;
  theme_label?: string;
}
