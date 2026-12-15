// Typed snake_case contracts of the public WikiRun REST API (gateway, base /api): game part.

/** 'duel' attempts belong to a ranked arena match (created by the server, never by POST /attempts). */
export type attempt_mode = 'daily' | 'practice' | 'duel';
export type attempt_status = 'active' | 'won' | 'lost' | 'expired' | 'abandoned';
export type hint_source = 'llm' | 'heuristic';

export interface user_public {
  user_id: string;
  nickname: string;
}

export interface auth_request {
  nickname: string;
  password: string;
}

export interface register_request extends auth_request {
  /** ISO 3166-1 alpha-2, upper case. */
  country_code: string;
  /** ISO 3166-2:ES code, required iff country_code is "ES", null otherwise. */
  region_code: string | null;
}

export interface auth_response {
  access_token: string;
  token_type: string;
  user: user_public;
}

export interface me_response {
  user_id: string;
  nickname: string;
  created_at: string;
  country_code?: string | null;
  region_code?: string | null;
}

/** Short card of an article (used for start/target boxes and the target tab). */
export interface article_summary {
  title: string;
  display_title: string;
  description: string | null;
  extract: string | null;
  thumbnail_url: string | null;
}

export interface title_ref {
  title: string;
  display_title: string;
}

/** A themed daily ("general", "video_games", ...). Kept as a string: the server may add themes. */
export type theme_key = string;

export interface theme_item {
  theme: theme_key;
  label: string;
  description: string;
}

export interface themes_response {
  items: theme_item[];
}

export interface today_challenge {
  challenge_id: string;
  utc_date: string;
  /** Older servers omit it: the single daily is the General one. */
  theme?: theme_key;
  theme_label?: string;
  start: article_summary;
  target: article_summary;
  duration_s: number;
  rules_version: number;
  shortest_hops?: number | null;
  already_played: boolean;
  attempt_id?: string | null;
}

/** One of today's themed dailies with the viewer's own state (anonymous: nulls). */
export interface today_all_item extends today_challenge {
  theme: theme_key;
  theme_label: string;
  my_status: attempt_status | null;
  my_attempt_id: string | null;
  finishers_count: number;
}

export interface today_all_response {
  utc_date: string;
  items: today_all_item[];
}

export interface attempt_challenge {
  challenge_id: string;
  start: title_ref;
  target: article_summary;
  duration_s: number;
}

export interface current_article_ref {
  title: string;
  display_title: string;
  revision_id: number;
}

export interface attempt_state {
  attempt_id: string;
  mode: attempt_mode;
  theme?: theme_key;
  theme_label?: string;
  status: attempt_status;
  version: number;
  hops: number;
  started_at: string;
  remaining_ms: number;
  score: number | null;
  challenge: attempt_challenge;
  current: current_article_ref;
  route: title_ref[];
}

export interface article_license {
  name?: string;
  url?: string;
}

export interface article_page {
  title: string;
  display_title: string;
  revision_id: number;
  html: string;
  source_url: string;
  /** Either a plain string ("CC BY-SA 4.0") or an object with name/url. */
  license: string | article_license;
}

export interface move_request {
  to_title: string;
  request_id: string;
  expected_version: number;
}

export interface attempt_result {
  attempt_id: string;
  status: attempt_status;
  score: number;
  hops: number;
  elapsed_ms: number;
  route: title_ref[];
  shortest_route: title_ref[];
  shortest_hops: number | null;
  /** Optional extras some backends send; the UI copes without them. */
  mode?: attempt_mode;
  utc_date?: string | null;
  theme?: theme_key;
  theme_label?: string;
}

export interface replay_step {
  sequence: number;
  from_title: string;
  to_title: string;
  /** May carry <i>/<b> markup from Wikipedia: render as text (see plain_title). */
  display_title: string;
  /** Milliseconds from the start of the race to this click. */
  offset_ms: number;
}

export interface replay {
  attempt_id: string;
  mode: attempt_mode;
  theme?: theme_key;
  theme_label?: string;
  status: Exclude<attempt_status, 'active'>;
  score: number;
  hops: number;
  elapsed_ms: number;
  utc_date: string;
  started_at: string;
  finished_at: string | null;
  player: { user_id: string; nickname: string };
  challenge: { challenge_id: string; start: title_ref; target: title_ref };
  steps: replay_step[];
  shortest_route: title_ref[];
  shortest_hops: number;
}

export interface hint_response {
  hint_text: string;
  source: hint_source;
}

export interface leaderboard_item {
  rank: number;
  /** Opens /replay/:attempt_id (older servers may not send it). */
  attempt_id?: string;
  nickname: string;
  score: number;
  hops: number;
  elapsed_ms: number;
}

export interface leaderboard_response {
  challenge_id: string;
  utc_date?: string;
  theme?: theme_key;
  theme_label?: string;
  items: leaderboard_item[];
}

export interface history_item {
  attempt_id: string;
  mode: attempt_mode;
  theme?: theme_key;
  theme_label?: string;
  status: attempt_status;
  score: number | null;
  hops: number;
  utc_date: string | null;
  start_title: string;
  target_title: string;
  started_at: string;
}

export interface history_response {
  items: history_item[];
}

export interface health_response {
  status: string;
  [key: string]: unknown;
}

export interface api_error_body {
  status_code: number;
  error: string;
  message: string | string[];
}
