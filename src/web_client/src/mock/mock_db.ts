// Shared in-browser state of mock mode. It lives in localStorage and is re-read on
// every request, because the React site and the game iframe each run their own copy
// of the mock (two JS realms, one origin).
import type { attempt_mode, attempt_status } from '../api/api_types';

export interface mock_user {
  user_id: string;
  nickname: string;
  password: string;
  created_at: string;
  country_code: string;
  region_code: string | null;
}

export interface mock_challenge {
  challenge_id: string;
  utc_date: string | null;
  mode: attempt_mode;
  /** Themed daily ("general", "video_games", ...); older mock data has none (= general). */
  theme?: string;
  start_title: string;
  target_title: string;
  duration_s: number;
  shortest_path: string[];
}

export interface mock_move {
  request_id: string;
  from_title: string;
  to_title: string;
  /** ISO time the click was accepted (replays); older mock data may lack it. */
  accepted_at?: string;
}

export interface mock_attempt {
  attempt_id: string;
  user_id: string;
  challenge_id: string;
  mode: attempt_mode;
  current_title: string;
  status: attempt_status;
  started_at: string;
  finished_at: string | null;
  elapsed_ms: number | null;
  hops: number;
  score: number | null;
  version: number;
  hints_used: number;
  moves: mock_move[];
}

export interface mock_profile_row {
  user_id: string;
  nickname: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  accent_color: string;
  country_code: string;
  region_code: string | null;
  favorite_article: string | null;
  showcase_medals: string[];
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface mock_follow {
  follower_id: string;
  followee_id: string;
  created_at: string;
}

export interface mock_db {
  version: 3;
  users: mock_user[];
  tokens: Record<string, string>;
  challenges: mock_challenge[];
  attempts: mock_attempt[];
  profiles: Record<string, mock_profile_row>;
  follows: mock_follow[];
  /** user_id -> ["mission_id@period_key", ...] */
  claimed: Record<string, string[]>;
}

const storage_key = 'wikirun_mock_db_v3';

function empty_db(): mock_db {
  return { version: 3, users: [], tokens: {}, challenges: [], attempts: [], profiles: {}, follows: [], claimed: {} };
}

export function load_db(): mock_db {
  try {
    const raw = window.localStorage.getItem(storage_key);
    if (raw) {
      const parsed = JSON.parse(raw) as mock_db;
      if (parsed.version === 3) return parsed;
    }
  } catch {
    /* fresh db */
  }
  return empty_db();
}

export function save_db(db: mock_db): void {
  try {
    window.localStorage.setItem(storage_key, JSON.stringify(db));
  } catch {
    /* in-memory only */
  }
}

export function random_id(): string {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export function today_utc(): string {
  return new Date().toISOString().slice(0, 10);
}
