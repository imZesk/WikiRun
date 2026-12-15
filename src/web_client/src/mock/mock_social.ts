// Mock of the v3 social API (social_service through the gateway). Seeded demo
// players have synthetic histories; real mock users get stats from their attempts.
import type { transport_request, transport_response } from '../api/api_client';
import type {
  achievement,
  activity_item,
  country_option,
  heatmap_day,
  medal,
  mission,
  my_profile,
  place_ref,
  player_card,
  public_attempt,
  public_profile,
  today_finisher,
  user_stats,
} from '../api/social_types';
import { country_flag_url, medal_icon_url, region_flag_url, region_name, region_required, spain_regions } from '../shared/geo_data';
import { accent_palette, level_for_xp, level_progress } from '../shared/social_format';
import { today_utc, type mock_db, type mock_profile_row, type mock_user } from './mock_db';
import { theme_label_of } from '../shared/themes';
import { challenge_of, expire_if_needed, fail, reply, user_for, type mock_handler } from './mock_server';

// ---------------------------------------------------------------- catalogs

interface catalog_achievement {
  id: string;
  name: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold';
  icon: string;
  xp: number;
  metric: (stats: derived_stats) => number;
  target: number;
}

const tier_xp = { bronze: 50, silver: 150, gold: 400 };

const achievement_catalog: catalog_achievement[] = [
  { id: 'first_daily', name: 'First daily', description: 'Finish your first daily race.', tier: 'bronze', icon: 'medal_bronze', xp: 50, metric: (s) => s.daily_played, target: 1 },
  { id: 'first_win', name: 'First win', description: 'Reach the target article for the first time.', tier: 'bronze', icon: 'medal_bronze', xp: 50, metric: (s) => s.daily_won + s.practice_won, target: 1 },
  { id: 'streak_3', name: 'On fire', description: 'Complete the daily 3 UTC days in a row.', tier: 'bronze', icon: 'flame_3', xp: 50, metric: (s) => s.longest_daily_streak, target: 3 },
  { id: 'streak_7', name: 'Weekly ritual', description: 'Complete the daily 7 days in a row.', tier: 'silver', icon: 'flame_7', xp: 150, metric: (s) => s.longest_daily_streak, target: 7 },
  { id: 'streak_30', name: 'Monthly devotion', description: 'Complete the daily 30 days in a row.', tier: 'gold', icon: 'flame_30', xp: 400, metric: (s) => s.longest_daily_streak, target: 30 },
  { id: 'streak_100', name: 'Centurion', description: 'Complete the daily 100 days in a row.', tier: 'gold', icon: 'flame_100', xp: 1000, metric: (s) => s.longest_daily_streak, target: 100 },
  { id: 'speedrunner_60', name: 'Speedrunner', description: 'Win a race in under 60 seconds.', tier: 'bronze', icon: 'speed', xp: 50, metric: (s) => (s.fastest_win_ms !== null && s.fastest_win_ms < 60000 ? 1 : 0), target: 1 },
  { id: 'speedrunner_30', name: 'Blink', description: 'Win a race in under 30 seconds.', tier: 'silver', icon: 'speed', xp: 150, metric: (s) => (s.fastest_win_ms !== null && s.fastest_win_ms < 30000 ? 1 : 0), target: 1 },
  { id: 'three_clicks', name: 'Three clicks', description: 'Win a race in 3 clicks or fewer.', tier: 'silver', icon: 'three_clicks', xp: 150, metric: (s) => (s.fewest_hops_win !== null && s.fewest_hops_win <= 3 ? 1 : 0), target: 1 },
  { id: 'one_shot', name: 'One shot', description: 'Win using exactly the shortest known route.', tier: 'gold', icon: 'medal_gold', xp: 400, metric: (s) => (s.fewest_hops_win !== null && s.fewest_hops_win <= 2 ? 1 : 0), target: 1 },
  { id: 'no_hints_10', name: 'Unassisted', description: 'Win 10 races without using a hint.', tier: 'silver', icon: 'medal_silver', xp: 150, metric: (s) => s.daily_won + s.practice_won, target: 10 },
  { id: 'practice_25', name: 'Regular', description: 'Play 25 practice races.', tier: 'bronze', icon: 'medal_bronze', xp: 50, metric: (s) => s.practice_played, target: 25 },
  { id: 'practice_100', name: 'Gym rat', description: 'Play 100 practice races.', tier: 'silver', icon: 'medal_silver', xp: 150, metric: (s) => s.practice_played, target: 100 },
  { id: 'daily_wins_10', name: 'Daily winner', description: 'Win 10 daily races.', tier: 'silver', icon: 'medal_silver', xp: 150, metric: (s) => s.daily_won, target: 10 },
  { id: 'marathon', name: 'Marathon', description: 'Visit 500 articles in total.', tier: 'silver', icon: 'medal_silver', xp: 150, metric: (s) => s.total_clicks, target: 500 },
  { id: 'globetrotter', name: 'Globetrotter', description: 'Race to a country article 10 times.', tier: 'silver', icon: 'globetrotter', xp: 150, metric: (s) => Math.floor(s.daily_played / 6), target: 10 },
  { id: 'early_bird', name: 'Early bird', description: 'Be among the first 10 to finish the daily.', tier: 'silver', icon: 'early_bird', xp: 150, metric: (s) => (s.daily_played > 20 ? 1 : 0), target: 1 },
  { id: 'top_3_daily', name: 'Podium', description: 'Finish a daily in the top 3.', tier: 'gold', icon: 'medal_gold', xp: 400, metric: (s) => (s.best_score !== null && s.best_score > 880 ? 1 : 0), target: 1 },
  { id: 'social_butterfly', name: 'Social butterfly', description: 'Follow 5 players.', tier: 'bronze', icon: 'social', xp: 50, metric: (s) => s.following_count, target: 5 },
  { id: 'popular', name: 'Popular', description: 'Have 5 followers.', tier: 'silver', icon: 'social', xp: 150, metric: (s) => s.followers_count, target: 5 },
  { id: 'customiser', name: 'Customiser', description: 'Set an avatar, a banner and a bio.', tier: 'bronze', icon: 'medal_bronze', xp: 50, metric: (s) => s.customised, target: 1 },
  // Ranked arena (progress lives in game_service; the mock only lists them)
  { id: 'arena_opening_move', name: 'Opening move', description: 'Win a ranked match.', tier: 'bronze', icon: 'arena_opening_move', xp: 50, metric: () => 0, target: 1 },
  { id: 'arena_beat_the_machine', name: 'Beat the machine', description: 'Beat WikiBot in a ranked match.', tier: 'bronze', icon: 'arena_beat_the_machine', xp: 50, metric: () => 0, target: 1 },
  { id: 'arena_good_article', name: 'Good article', description: 'Reach the Good article rank.', tier: 'silver', icon: 'arena_good_article', xp: 150, metric: () => 0, target: 1 },
  { id: 'arena_featured', name: 'Featured', description: 'Reach the Featured rank.', tier: 'gold', icon: 'arena_featured', xp: 400, metric: () => 0, target: 1 },
];

interface catalog_mission {
  id: string;
  title: string;
  description: string;
  target: number;
  xp: number;
  period: 'daily' | 'weekly';
  metric: (input: mission_input) => number;
}

interface mission_input {
  today_attempts: { mode: string; status: string; hops: number; elapsed_ms: number | null; hints_used: number }[];
  week_attempts: { mode: string; status: string; utc_date: string | null }[];
  follows_today: number;
  follows_week: number;
}

const daily_mission_pool: catalog_mission[] = [
  { id: 'finish_daily', title: 'Finish today’s daily', description: 'Complete today’s daily race, win or lose.', target: 1, xp: 40, period: 'daily', metric: (m) => m.today_attempts.filter((a) => a.mode === 'daily' && (a.status === 'won' || a.status === 'lost')).length },
  { id: 'win_daily', title: 'Win today’s daily', description: 'Reach the target of today’s daily race.', target: 1, xp: 60, period: 'daily', metric: (m) => m.today_attempts.filter((a) => a.mode === 'daily' && a.status === 'won').length },
  { id: 'practice_win_5_clicks', title: 'Efficient practice', description: 'Win a practice race in 5 clicks or fewer.', target: 1, xp: 50, period: 'daily', metric: (m) => m.today_attempts.filter((a) => a.mode === 'practice' && a.status === 'won' && a.hops <= 5).length },
  { id: 'win_no_hints', title: 'No help needed', description: 'Win a race without using a hint.', target: 1, xp: 40, period: 'daily', metric: (m) => m.today_attempts.filter((a) => a.status === 'won' && a.hints_used === 0).length },
  { id: 'win_under_90s', title: 'Against the clock', description: 'Reach the target in under 90 seconds.', target: 1, xp: 50, period: 'daily', metric: (m) => m.today_attempts.filter((a) => a.status === 'won' && (a.elapsed_ms ?? 1e9) < 90000).length },
  { id: 'play_3_practice', title: 'Warm-up laps', description: 'Play 3 practice races.', target: 3, xp: 40, period: 'daily', metric: (m) => m.today_attempts.filter((a) => a.mode === 'practice' && a.status !== 'active').length },
  { id: 'follow_player', title: 'Make a friend', description: 'Follow a new player.', target: 1, xp: 30, period: 'daily', metric: (m) => m.follows_today },
  { id: 'clicks_25', title: 'Link hopper', description: 'Click 25 links in races today.', target: 25, xp: 40, period: 'daily', metric: (m) => m.today_attempts.reduce((sum, a) => sum + a.hops, 0) },
];

const weekly_mission_pool: catalog_mission[] = [
  { id: 'weekly_daily_5', title: 'Five-day week', description: 'Complete the daily on 5 different days this week.', target: 5, xp: 200, period: 'weekly', metric: (m) => new Set(m.week_attempts.filter((a) => a.mode === 'daily' && (a.status === 'won' || a.status === 'lost')).map((a) => a.utc_date)).size },
  { id: 'weekly_win_7', title: 'Seven wins', description: 'Win 7 races (daily or practice) this week.', target: 7, xp: 200, period: 'weekly', metric: (m) => m.week_attempts.filter((a) => a.status === 'won').length },
  { id: 'weekly_practice_10', title: 'Training block', description: 'Play 10 practice races this week.', target: 10, xp: 150, period: 'weekly', metric: (m) => m.week_attempts.filter((a) => a.mode === 'practice').length },
  { id: 'weekly_follow_3', title: 'Networking', description: 'Follow 3 new players this week.', target: 3, xp: 120, period: 'weekly', metric: (m) => m.follows_week },
  { id: 'weekly_arena_5', title: 'Ranked regular', description: 'Play 5 ranked matches this week.', target: 5, xp: 150, period: 'weekly', metric: (m) => m.week_attempts.filter((a) => a.mode === 'duel' && a.status !== 'active').length },
];

// ---------------------------------------------------------------- deterministic randomness

function hash_text(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function date_minus(days: number, from = today_utc()): string {
  const base = Date.parse(`${from}T00:00:00Z`);
  return new Date(base - days * 86400000).toISOString().slice(0, 10);
}

function week_key(date = today_utc()): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  const day = (parsed.getUTCDay() + 6) % 7;
  return date_minus(day, date);
}

// ---------------------------------------------------------------- seeded players

interface seed_player {
  nickname: string;
  display_name: string;
  country_code: string;
  region_code: string | null;
  accent: string;
  bio: string;
  favorite_article: string;
  /** chance to play the daily on a given day, and to win it */
  play_rate: number;
  win_rate: number;
  /** length of the current run of consecutive dailies ending today (0 = did not play today) */
  current_run: number;
  practice: number;
  verified?: boolean;
  /** has not played today yet (the streak is alive but at risk) */
  skip_today?: boolean;
  avatar?: boolean;
  banner?: boolean;
}

const seed_players: seed_player[] = [
  { nickname: 'marco', display_name: 'Marco', country_code: 'ES', region_code: 'ES-CE', accent: 'teal', bio: 'Made WikiRun. Ceuta → anywhere in five clicks or less. Ask me about the Pac-Man route.', favorite_article: 'Strait of Gibraltar', play_rate: 0.92, win_rate: 0.8, current_run: 43, practice: 160, verified: true, skip_today: true, avatar: true, banner: true },
  { nickname: 'ada_lovelace', display_name: 'Ada Lovelace', country_code: 'GB', region_code: null, accent: 'violet', bio: 'Analytical engine enthusiast. I always go through Mathematics.', favorite_article: 'Analytical engine', play_rate: 0.88, win_rate: 0.85, current_run: 61, practice: 120, avatar: true, banner: true },
  { nickname: 'lucia_sevilla', display_name: 'Lucía Romero', country_code: 'ES', region_code: 'ES-AN', accent: 'orange', bio: 'Historiadora del arte. Si hay un cuadro en el artículo, lo encuentro.', favorite_article: 'Diego Velázquez', play_rate: 0.8, win_rate: 0.7, current_run: 12, practice: 40, avatar: true, banner: true },
  { nickname: 'grace_hopper', display_name: 'Grace Hopper', country_code: 'US', region_code: null, accent: 'blue', bio: 'Found the first bug. Now finding the shortest route.', favorite_article: 'COBOL', play_rate: 0.75, win_rate: 0.75, current_run: 8, practice: 66, avatar: true },
  { nickname: 'jordi_bcn', display_name: 'Jordi Puig', country_code: 'ES', region_code: 'ES-CT', accent: 'amber', bio: 'Sempre per la Sagrada Família.', favorite_article: 'Sagrada Família', play_rate: 0.7, win_rate: 0.6, current_run: 5, practice: 22, banner: true },
  { nickname: 'yuki_t', display_name: 'Yuki Tanaka', country_code: 'JP', region_code: null, accent: 'rose', bio: 'Speedrunner. Sub-30 or nothing.', favorite_article: 'Super Mario Bros.', play_rate: 0.85, win_rate: 0.9, current_run: 27, practice: 210, avatar: true, banner: true },
  { nickname: 'alan_turing', display_name: 'Alan Turing', country_code: 'GB', region_code: null, accent: 'green', bio: 'Is this race decidable?', favorite_article: 'Halting problem', play_rate: 0.6, win_rate: 0.8, current_run: 0, practice: 30 },
  { nickname: 'ane_bilbao', display_name: 'Ane Etxeberria', country_code: 'ES', region_code: 'ES-PV', accent: 'red', bio: 'Euskal Herria → Guggenheim → anywhere.', favorite_article: 'Guggenheim Museum Bilbao', play_rate: 0.65, win_rate: 0.55, current_run: 3, practice: 18, avatar: true },
  { nickname: 'chiara_r', display_name: 'Chiara Rossi', country_code: 'IT', region_code: null, accent: 'pink', bio: 'Tutte le strade portano a Roma.', favorite_article: 'Roman Empire', play_rate: 0.55, win_rate: 0.6, current_run: 2, practice: 15 },
  { nickname: 'joao_p', display_name: 'João Pereira', country_code: 'BR', region_code: null, accent: 'lime', bio: 'Futebol, geografia e links.', favorite_article: 'Amazon rainforest', play_rate: 0.5, win_rate: 0.5, current_run: 0, practice: 35, avatar: true },
  { nickname: 'amara_n', display_name: 'Amara Nwosu', country_code: 'NG', region_code: null, accent: 'sky', bio: 'Lagos-based. Rivers and capitals are my shortcuts.', favorite_article: 'Niger River', play_rate: 0.6, win_rate: 0.65, current_run: 9, practice: 48 },
  { nickname: 'leon_k', display_name: 'Leon Krüger', country_code: 'DE', region_code: null, accent: 'indigo', bio: 'Germany is a hub. Change my mind.', favorite_article: 'Germany', play_rate: 0.45, win_rate: 0.7, current_run: 1, practice: 12 },
  { nickname: 'hedy_lamarr', display_name: 'Hedy Lamarr', country_code: 'AT', region_code: null, accent: 'slate', bio: 'Frequency hopping, link hopping.', favorite_article: 'Frequency-hopping spread spectrum', play_rate: 0.35, win_rate: 0.6, current_run: 0, practice: 8, avatar: true },
  { nickname: 'pablo_canarias', display_name: 'Pablo Hernández', country_code: 'ES', region_code: 'ES-CN', accent: 'sky', bio: 'Desde Tenerife con wifi del Teide.', favorite_article: 'Teide', play_rate: 0.5, win_rate: 0.5, current_run: 4, practice: 10 },
];

const seed_id = (nickname: string): string => `seed-${nickname}`;

function hex_of(accent: string): string {
  return accent_palette.find((item) => item.key === accent)?.hex ?? '#14b8a6';
}

function svg_uri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** A mirrored 6x6 pixel portrait in the player's accent: original, generated, no photo. */
function pixel_avatar(nickname: string, accent: string): string {
  const random = rng(hash_text(`avatar:${nickname}`));
  const color = hex_of(accent);
  const cells: string[] = [];
  for (let y = 0; y < 6; y += 1) {
    for (let x = 0; x < 3; x += 1) {
      if (random() > 0.45) {
        cells.push(`<rect x="${x + 1}" y="${y + 1}" width="1" height="1"/>`, `<rect x="${6 - x}" y="${y + 1}" width="1" height="1"/>`);
      }
    }
  }
  return svg_uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><rect width="8" height="8" fill="#0f1419"/><g fill="${color}">${cells.join('')}</g></svg>`);
}

/** A banner of stacked contour bands in the accent colour. */
function contour_banner(nickname: string, accent: string): string {
  const random = rng(hash_text(`banner:${nickname}`));
  const color = hex_of(accent);
  const paths: string[] = [];
  for (let band = 0; band < 9; band += 1) {
    const base = 80 + band * 50;
    const amp = 20 + random() * 50;
    const phase = random() * 600;
    let d = `M0 ${base}`;
    for (let x = 0; x <= 1500; x += 100) d += ` Q ${x + 50} ${base + Math.sin((x + phase) / 160) * amp} ${x + 100} ${base + Math.cos((x + phase) / 210) * amp * 0.6}`;
    paths.push(`<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${0.18 + band * 0.07}" stroke-width="2"/>`);
  }
  return svg_uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b0f14"/><stop offset="1" stop-color="${color}" stop-opacity="0.55"/></linearGradient></defs><rect width="1500" height="500" fill="url(#g)"/>${paths.join('')}</svg>`);
}

interface seed_history {
  days: heatmap_day[];
  practice_played: number;
  practice_won: number;
  fastest_win_ms: number;
  fewest_hops_win: number;
  best_score: number;
  total_clicks: number;
  total_time_ms: number;
  hints_used_total: number;
  avg_hops_won: number;
  today_finish?: { status: 'won' | 'lost'; score: number; hops: number; elapsed_ms: number; minute: number };
}

const history_cache = new Map<string, seed_history>();

function seed_history_of(player: seed_player): seed_history {
  const cached = history_cache.get(player.nickname);
  if (cached) return cached;
  const random = rng(hash_text(`history:${player.nickname}:${today_utc()}`));
  const days: heatmap_day[] = [];
  let wins_hops = 0;
  let wins = 0;
  let best_score = 0;
  let total_clicks = 0;
  let total_time_ms = 0;
  let fastest = 300000;
  let fewest = 99;
  let today_finish: seed_history['today_finish'];
  for (let back = 364; back >= 0; back -= 1) {
    const date = date_minus(back);
    let played: boolean;
    const offset = player.skip_today ? 1 : 0;
    if (back === 0 && player.skip_today) played = false;
    else if (back < player.current_run + offset) played = true;
    else if (back === player.current_run + offset) played = false;
    else played = random() < player.play_rate;
    if (!played) {
      days.push({ date, value: 0, score: null });
      continue;
    }
    const won = random() < player.win_rate;
    const hops = 2 + Math.floor(random() * 6);
    const elapsed_ms = 25000 + Math.floor(random() * 200000);
    const score = won ? Math.max(0, 1000 - 50 * hops - Math.floor(elapsed_ms / 1000)) : 0;
    total_clicks += hops;
    total_time_ms += elapsed_ms;
    if (won) {
      wins += 1;
      wins_hops += hops;
      best_score = Math.max(best_score, score);
      fastest = Math.min(fastest, elapsed_ms);
      fewest = Math.min(fewest, hops);
    }
    days.push({ date, value: won ? 2 : 1, score: won ? score : 0 });
    if (back === 0) today_finish = { status: won ? 'won' : 'lost', score, hops, elapsed_ms, minute: Math.floor(random() * 600) };
  }
  const practice_won = Math.floor(player.practice * player.win_rate);
  const history: seed_history = {
    days,
    practice_played: player.practice,
    practice_won,
    fastest_win_ms: fastest,
    fewest_hops_win: fewest === 99 ? 0 : fewest,
    best_score,
    total_clicks: total_clicks + player.practice * 5,
    total_time_ms: total_time_ms + player.practice * 120000,
    hints_used_total: Math.floor(player.practice / 6),
    avg_hops_won: wins ? Math.round((wins_hops / wins) * 10) / 10 : 0,
    today_finish,
  };
  history_cache.set(player.nickname, history);
  return history;
}

export function seed_social(db: mock_db): void {
  for (const player of seed_players) {
    const user_id = seed_id(player.nickname);
    if (db.profiles[user_id]) continue;
    const created = `${date_minus(380 + (hash_text(player.nickname) % 200))}T10:00:00Z`;
    db.profiles[user_id] = {
      user_id,
      nickname: player.nickname,
      display_name: player.display_name,
      bio: player.bio,
      avatar_url: player.avatar ? pixel_avatar(player.nickname, player.accent) : null,
      banner_url: player.banner ? contour_banner(player.nickname, player.accent) : null,
      accent_color: player.accent,
      country_code: player.country_code,
      region_code: player.region_code,
      favorite_article: player.favorite_article,
      showcase_medals: [],
      is_verified: Boolean(player.verified),
      created_at: created,
      updated_at: created,
    };
  }
  if (db.follows.length === 0) {
    const pairs: [string, string][] = [
      ['ada_lovelace', 'marco'], ['grace_hopper', 'marco'], ['yuki_t', 'marco'], ['lucia_sevilla', 'marco'], ['jordi_bcn', 'marco'], ['ane_bilbao', 'marco'],
      ['marco', 'ada_lovelace'], ['marco', 'yuki_t'], ['marco', 'lucia_sevilla'], ['yuki_t', 'ada_lovelace'], ['alan_turing', 'ada_lovelace'],
      ['grace_hopper', 'ada_lovelace'], ['lucia_sevilla', 'jordi_bcn'], ['jordi_bcn', 'lucia_sevilla'], ['chiara_r', 'yuki_t'], ['joao_p', 'yuki_t'],
    ];
    pairs.forEach(([follower, followee], index) => {
      db.follows.push({ follower_id: seed_id(follower), followee_id: seed_id(followee), created_at: new Date(Date.now() - (index + 1) * 3600_000 * 7).toISOString() });
    });
  }
}

export function ensure_profile(db: mock_db, user: mock_user): mock_profile_row {
  const existing = db.profiles[user.user_id];
  if (existing) return existing;
  const row: mock_profile_row = {
    user_id: user.user_id,
    nickname: user.nickname,
    display_name: null,
    bio: null,
    avatar_url: null,
    banner_url: null,
    accent_color: 'teal',
    country_code: user.country_code,
    region_code: user.region_code,
    favorite_article: null,
    showcase_medals: [],
    is_verified: user.nickname === 'marco',
    created_at: user.created_at,
    updated_at: user.created_at,
  };
  db.profiles[user.user_id] = row;
  return row;
}

// ---------------------------------------------------------------- derived stats

interface derived_stats extends user_stats {
  days: heatmap_day[];
  followers_count: number;
  following_count: number;
  customised: number;
  unlocked: string[];
  xp_into_level: number;
  xp_for_next_level: number;
}

function streaks_of(days: heatmap_day[]): { current: number; longest: number; last: string | null } {
  const played = new Set(days.filter((day) => day.value > 0).map((day) => day.date));
  const sorted = [...played].sort();
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of sorted) {
    run = previous && date_minus(1, date) === previous ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }
  const last = sorted[sorted.length - 1] ?? null;
  let current = 0;
  if (last && (last === today_utc() || last === date_minus(1))) {
    let cursor = last;
    while (played.has(cursor)) {
      current += 1;
      cursor = date_minus(1, cursor);
    }
  }
  return { current, longest, last };
}

function real_days(db: mock_db, user_id: string): heatmap_day[] {
  const by_date = new Map<string, heatmap_day>();
  for (const attempt of db.attempts) {
    if (attempt.user_id !== user_id || attempt.mode !== 'daily') continue;
    expire_if_needed(attempt);
    if (attempt.status !== 'won' && attempt.status !== 'lost') continue;
    const date = challenge_of(db, attempt).utc_date ?? today_utc();
    by_date.set(date, { date, value: attempt.status === 'won' ? 2 : 1, score: attempt.score });
  }
  const days: heatmap_day[] = [];
  for (let back = 364; back >= 0; back -= 1) {
    const date = date_minus(back);
    days.push(by_date.get(date) ?? { date, value: 0, score: null });
  }
  return days;
}

function stats_of(db: mock_db, user_id: string): derived_stats {
  const row = db.profiles[user_id];
  const seed = seed_players.find((player) => seed_id(player.nickname) === user_id);
  const followers_count = db.follows.filter((follow) => follow.followee_id === user_id).length;
  const following_count = db.follows.filter((follow) => follow.follower_id === user_id).length;
  const customised = row && row.avatar_url && row.banner_url && row.bio ? 1 : 0;
  let days: heatmap_day[];
  let base: Omit<user_stats, 'xp' | 'level' | 'current_daily_streak' | 'longest_daily_streak' | 'last_daily_date' | 'races_total' | 'win_rate' | 'daily_played' | 'daily_won'>;
  if (seed) {
    const history = seed_history_of(seed);
    const real = real_days(db, user_id);
    days = history.days.map((day, index) => ((real[index]?.value ?? 0) > 0 ? real[index]! : day));
    base = {
      practice_played: history.practice_played,
      practice_won: history.practice_won,
      best_score: history.best_score,
      fastest_win_ms: history.fastest_win_ms,
      fewest_hops_win: history.fewest_hops_win,
      avg_hops_won: history.avg_hops_won,
      total_clicks: history.total_clicks,
      total_time_ms: history.total_time_ms,
      hints_used_total: history.hints_used_total,
    };
  } else {
    days = real_days(db, user_id);
    const finished = db.attempts.filter((attempt) => attempt.user_id === user_id && attempt.status !== 'active');
    const won = finished.filter((attempt) => attempt.status === 'won');
    const practice = finished.filter((attempt) => attempt.mode === 'practice');
    base = {
      practice_played: practice.length,
      practice_won: practice.filter((attempt) => attempt.status === 'won').length,
      best_score: won.length ? Math.max(...won.map((attempt) => attempt.score ?? 0)) : null,
      fastest_win_ms: won.length ? Math.min(...won.map((attempt) => attempt.elapsed_ms ?? 0)) : null,
      fewest_hops_win: won.length ? Math.min(...won.map((attempt) => attempt.hops)) : null,
      avg_hops_won: won.length ? Math.round((won.reduce((sum, attempt) => sum + attempt.hops, 0) / won.length) * 10) / 10 : null,
      total_clicks: finished.reduce((sum, attempt) => sum + attempt.hops, 0),
      total_time_ms: finished.reduce((sum, attempt) => sum + (attempt.elapsed_ms ?? 0), 0),
      hints_used_total: finished.reduce((sum, attempt) => sum + (attempt.hints_used ?? 0), 0),
    };
  }
  const daily_played = days.filter((day) => day.value > 0).length;
  const daily_won = days.filter((day) => day.value === 2).length;
  const streak = streaks_of(days);
  const races_total = daily_played + base.practice_played;
  const wins = daily_won + base.practice_won;
  const partial = {
    ...base,
    races_total,
    daily_played,
    daily_won,
    win_rate: races_total ? wins / races_total : 0,
    current_daily_streak: streak.current,
    longest_daily_streak: streak.longest,
    last_daily_date: streak.last,
    days,
    followers_count,
    following_count,
    customised,
  };
  const draft = { ...partial, xp: 0, level: 1, unlocked: [] as string[], xp_into_level: 0, xp_for_next_level: 100 } as derived_stats;
  const unlocked = achievement_catalog.filter((item) => item.metric(draft) >= item.target).map((item) => item.id);
  const score_xp = days.reduce((sum, day) => sum + (day.value === 2 ? 100 + Math.floor((day.score ?? 0) / 10) : day.value === 1 ? 50 : 0), 0);
  const claimed_xp = (db.claimed[user_id] ?? []).reduce((sum, key) => {
    const id = key.split('@')[0];
    return sum + ([...daily_mission_pool, ...weekly_mission_pool].find((item) => item.id === id)?.xp ?? 0);
  }, 0);
  const achievement_xp = unlocked.reduce((sum, id) => sum + (achievement_catalog.find((item) => item.id === id)?.xp ?? 0), 0);
  const xp = score_xp + base.practice_won * 25 + claimed_xp + achievement_xp;
  const progress = level_progress(xp);
  return { ...draft, unlocked, xp, level: progress.level, xp_into_level: progress.xp_into_level, xp_for_next_level: progress.xp_for_next_level };
}

// ---------------------------------------------------------------- shaping

let country_cache: country_option[] | null = null;

async function countries(): Promise<country_option[]> {
  if (country_cache) return country_cache;
  let raw: { code: string; name: string; iso: boolean }[] = [];
  try {
    const response = await fetch('/flags/countries/country.json');
    raw = (await response.json()) as typeof raw;
  } catch {
    raw = [{ code: 'es', name: 'Spain', iso: true }];
  }
  const names_es = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['es'], { type: 'region' }) : null;
  const names_en = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
  country_cache = raw
    .filter((item) => item.iso && /^[a-z]{2}$/.test(item.code))
    .map((item) => {
      const code = item.code.toUpperCase();
      return {
        code,
        name_en: names_en?.of(code) ?? item.name,
        name_es: names_es?.of(code) ?? item.name,
        flag_url: country_flag_url(code),
      };
    })
    .sort((left, right) => left.name_en.localeCompare(right.name_en));
  return country_cache;
}

function country_ref(code: string): place_ref {
  const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
  return { code, name: names?.of(code) ?? code, flag_url: country_flag_url(code) };
}

function region_ref(code: string | null): place_ref | null {
  if (!code) return null;
  return { code, name: region_name(code) ?? code, flag_url: region_flag_url(code) };
}

function medals_of(row: mock_profile_row, stats: derived_stats): medal[] {
  const medals: medal[] = [{ medal_id: `country_${row.country_code.toLowerCase()}`, kind: 'country', label: country_ref(row.country_code).name, icon_url: country_flag_url(row.country_code) }];
  if (row.region_code) medals.push({ medal_id: `region_${row.region_code.toLowerCase()}`, kind: 'region', label: region_name(row.region_code) ?? row.region_code, icon_url: region_flag_url(row.region_code) });
  if (row.is_verified) medals.push({ medal_id: 'verified', kind: 'verified', label: 'Verified', icon_url: medal_icon_url('verified') });
  const level_tier = stats.level >= 20 ? 'master' : stats.level >= 10 ? 'expert' : stats.level >= 5 ? 'adept' : 'novice';
  medals.push({ medal_id: `level_${level_tier}`, kind: 'level', label: `Level ${stats.level}`, icon_url: medal_icon_url(`level_${level_tier}`) });
  const flame = [100, 30, 7, 3].find((tier) => stats.longest_daily_streak >= tier);
  if (flame) medals.push({ medal_id: `streak_flame_${flame}`, kind: 'streak', label: `${flame}-day streak`, icon_url: medal_icon_url(`streak_flame_${flame}`) });
  for (const id of stats.unlocked) {
    const item = achievement_catalog.find((entry) => entry.id === id);
    if (item) medals.push({ medal_id: `achievement_${id}`, kind: 'achievement', label: item.name, icon_url: medal_icon_url(`achievement_${item.id}`) });
  }
  return medals;
}

function card_of(db: mock_db, user_id: string, viewer_id: string | null): player_card {
  const row = db.profiles[user_id]!;
  const stats = stats_of(db, user_id);
  return {
    user_id,
    nickname: row.nickname,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    accent_color: row.accent_color,
    country: country_ref(row.country_code),
    region: region_ref(row.region_code),
    is_verified: row.is_verified,
    level: stats.level,
    xp: stats.xp,
    current_daily_streak: stats.current_daily_streak,
    longest_daily_streak: stats.longest_daily_streak,
    is_following: viewer_id ? db.follows.some((follow) => follow.follower_id === viewer_id && follow.followee_id === user_id) : false,
  };
}

function profile_of(db: mock_db, row: mock_profile_row, viewer_id: string | null): public_profile {
  const stats = stats_of(db, row.user_id);
  const medals = medals_of(row, stats);
  const is_following = viewer_id ? db.follows.some((follow) => follow.follower_id === viewer_id && follow.followee_id === row.user_id) : false;
  const follows_back = viewer_id ? db.follows.some((follow) => follow.follower_id === row.user_id && follow.followee_id === viewer_id) : false;
  const showcase = row.showcase_medals.length
    ? row.showcase_medals.map((id) => medals.find((item) => item.medal_id === id)).filter((item): item is medal => Boolean(item))
    : medals.filter((item) => item.kind === 'achievement' || item.kind === 'streak').slice(-4);
  const { days: _days, unlocked: _unlocked, followers_count: _f, following_count: _g, customised: _c, ...public_stats } = stats;
  return {
    user_id: row.user_id,
    nickname: row.nickname,
    display_name: row.display_name,
    bio: row.bio,
    avatar_url: row.avatar_url,
    banner_url: row.banner_url,
    accent_color: row.accent_color,
    country: country_ref(row.country_code),
    region: region_ref(row.region_code),
    favorite_article: row.favorite_article,
    is_verified: row.is_verified,
    created_at: row.created_at,
    level: stats.level,
    xp: stats.xp,
    xp_into_level: stats.xp_into_level,
    xp_for_next_level: stats.xp_for_next_level,
    stats: public_stats,
    medals,
    showcase_medals: showcase,
    achievements_unlocked_count: stats.unlocked.length,
    followers_count: stats.followers_count,
    following_count: stats.following_count,
    is_following,
    is_friend: is_following && follows_back,
  };
}

function my_profile_of(db: mock_db, row: mock_profile_row): my_profile {
  return { ...profile_of(db, row, row.user_id), country_code: row.country_code, region_code: row.region_code, showcase_medal_ids: row.showcase_medals };
}

function row_by_nickname(db: mock_db, nickname: string | undefined): mock_profile_row | null {
  const wanted = decodeURIComponent(nickname ?? '').toLowerCase();
  return Object.values(db.profiles).find((row) => row.nickname.toLowerCase() === wanted) ?? null;
}

function viewer_of(db: mock_db, request: transport_request): string | null {
  const user = user_for(db, request.token);
  if (user) ensure_profile(db, user);
  return user?.user_id ?? null;
}

function achievements_for(db: mock_db, user_id: string | null): achievement[] {
  const stats = user_id ? stats_of(db, user_id) : null;
  return achievement_catalog.map((item) => {
    const progress = stats ? Math.min(item.target, item.metric(stats)) : null;
    const unlocked = Boolean(stats?.unlocked.includes(item.id));
    return {
      achievement_id: item.id,
      name: item.name,
      description: item.description,
      tier: item.tier,
      medal_id: `achievement_${item.id}`,
      icon_url: medal_icon_url(`achievement_${item.id}`),
      xp: item.xp || tier_xp[item.tier],
      unlocked_at: unlocked ? new Date(Date.now() - (hash_text(item.id + user_id) % 90) * 86400000).toISOString() : null,
      progress,
      target: item.target,
    };
  });
}

function missions_for(db: mock_db, user_id: string): mission[] {
  const today = today_utc();
  const week = week_key(today);
  const order = [...daily_mission_pool].sort((left, right) => hash_text(`${today}:${left.id}`) - hash_text(`${today}:${right.id}`));
  const chosen = order.slice(0, 3);
  const weekly = weekly_mission_pool[hash_text(week) % weekly_mission_pool.length]!;
  const mine = db.attempts.filter((attempt) => attempt.user_id === user_id && attempt.status !== 'active').map((attempt) => ({
    mode: attempt.mode,
    status: attempt.status,
    hops: attempt.hops,
    elapsed_ms: attempt.elapsed_ms,
    hints_used: attempt.hints_used ?? 0,
    utc_date: (attempt.finished_at ?? attempt.started_at).slice(0, 10),
  }));
  const follows = db.follows.filter((follow) => follow.follower_id === user_id);
  const input: mission_input = {
    today_attempts: mine.filter((attempt) => attempt.utc_date === today),
    week_attempts: mine.filter((attempt) => attempt.utc_date >= week),
    follows_today: follows.filter((follow) => follow.created_at.slice(0, 10) === today).length,
    follows_week: follows.filter((follow) => follow.created_at.slice(0, 10) >= week).length,
  };
  const claimed = new Set(db.claimed[user_id] ?? []);
  return [...chosen.map((item) => ({ item, key: today })), { item: weekly, key: week }].map(({ item, key }) => {
    const progress = Math.min(item.target, item.metric(input));
    const done = progress >= item.target;
    return {
      mission_id: item.id,
      title: item.title,
      description: item.description,
      period: item.period,
      period_key: key,
      progress,
      target: item.target,
      xp: item.xp,
      completed_at: done ? new Date().toISOString() : null,
      claimed_at: claimed.has(`${item.id}@${key}`) ? new Date().toISOString() : null,
    };
  });
}

function activity_for(db: mock_db, user_ids: string[], viewer_id: string | null): activity_item[] {
  const items: activity_item[] = [];
  for (const user_id of user_ids) {
    const row = db.profiles[user_id];
    if (!row) continue;
    const stats = stats_of(db, user_id);
    const actor = card_of(db, user_id, viewer_id);
    const recent = stats.days.slice(-7);
    recent.forEach((day, index) => {
      if (day.value === 2) {
        const hour = 6 + (hash_text(row.nickname + day.date) % 15);
        items.push({ activity_id: `${user_id}-won-${day.date}`, kind: 'won_daily', created_at: `${day.date}T${String(hour).padStart(2, '0')}:${String(hash_text(day.date) % 60).padStart(2, '0')}:00Z`, actor, payload: { utc_date: day.date, score: day.score ?? 0 } });
      }
      if (index === recent.length - 1 && stats.current_daily_streak > 0 && stats.current_daily_streak === stats.longest_daily_streak && day.value > 0) {
        items.push({ activity_id: `${user_id}-streak`, kind: 'new_streak_record', created_at: `${day.date}T23:00:00Z`, actor, payload: { streak: stats.current_daily_streak } });
      }
    });
    stats.unlocked.slice(-2).forEach((id, index) => {
      const item = achievement_catalog.find((entry) => entry.id === id);
      if (item) items.push({ activity_id: `${user_id}-ach-${id}`, kind: 'achievement_unlocked', created_at: new Date(Date.now() - (index * 2 + 1 + (hash_text(user_id) % 30)) * 3600_000).toISOString(), actor, payload: { achievement_id: id, name: item.name, tier: item.tier, icon_url: medal_icon_url(`achievement_${item.id}`) } });
    });
    if (stats.level > 1) items.push({ activity_id: `${user_id}-lvl`, kind: 'level_up', created_at: new Date(Date.now() - (hash_text(`${user_id}lvl`) % 72) * 3600_000).toISOString(), actor, payload: { level: stats.level } });
    for (const follow of db.follows.filter((entry) => entry.follower_id === user_id).slice(-3)) {
      const target = db.profiles[follow.followee_id];
      if (target) items.push({ activity_id: `${user_id}-f-${follow.followee_id}`, kind: 'followed', created_at: follow.created_at, actor, payload: { nickname: target.nickname, display_name: target.display_name } });
    }
  }
  return items.filter((item) => Date.parse(item.created_at) <= Date.now()).sort((left, right) => right.created_at.localeCompare(left.created_at)).slice(0, 40);
}

/** Seeded runners who finished today's daily of a theme: all of them on General, a stable subset elsewhere. */
export function seeded_today_finishers(db: mock_db, theme: string = 'general'): today_finisher[] {
  const list: today_finisher[] = [];
  for (const player of seed_players) {
    const finish = seed_history_of(player).today_finish;
    if (!finish) continue;
    if (theme !== 'general' && hash_text(`${theme}:${player.nickname}`) % 3 !== 0) continue;
    const card = card_of(db, seed_id(player.nickname), null);
    const minutes = Math.min(finish.minute, Math.max(0, Math.floor((Date.now() - Date.parse(`${today_utc()}T00:00:00Z`)) / 60000) - 5));
    // only the General run has a seeded replay
    list.push({ ...card, attempt_id: theme === 'general' ? `${seed_id(player.nickname)}-today` : undefined, theme, status: finish.status, score: finish.score, hops: finish.hops, elapsed_ms: finish.elapsed_ms, finished_at: new Date(Date.parse(`${today_utc()}T00:00:00Z`) + minutes * 60000).toISOString(), current_daily_streak: card.current_daily_streak ?? 0 });
  }
  return list;
}

// ---------------------------------------------------------------- seeded replays
// Seeded races walk the four bundled articles, so their replays show real pages with the clicked link marked.
const bundled_links: Record<string, string[]> = {
  Minecraft: ['Mojang Studios', 'Markus Persson'],
  'Mojang Studios': ['Minecraft', 'Markus Persson', 'Stockholm'],
  'Markus Persson': ['Minecraft', 'Mojang Studios', 'Stockholm'],
  Stockholm: ['Minecraft', 'Mojang Studios', 'Markus Persson'],
};
const bundled_order = Object.keys(bundled_links);

/** A path of exactly `hops` clicks from start to end over the bundled articles (null if none). */
export function bundled_route(start: string, end: string, hops: number, seed = 0): string[] | null {
  const walk = (path: string[]): string[] | null => {
    const here = path[path.length - 1]!;
    if (path.length - 1 === hops) return here === end ? path : null;
    const options = [...(bundled_links[here] ?? [])];
    const shift = (seed + path.length) % Math.max(1, options.length);
    for (const next of [...options.slice(shift), ...options.slice(0, shift)]) {
      const found = walk([...path, next]);
      if (found) return found;
    }
    return null;
  };
  return walk([start]);
}

interface seeded_run_info {
  start: string;
  target: string;
  route: string[];
  won: boolean;
  elapsed_ms: number;
}

function seeded_run(key: string, won: boolean, hops: number, pair?: { start: string; target: string }): seeded_run_info {
  const hash = hash_text(key);
  const start = pair?.start ?? bundled_order[hash % 4]!;
  const target = pair?.target ?? bundled_order.filter((title) => title !== start)[hash % 3]!;
  const end = won ? target : bundled_order.filter((title) => title !== target)[(hash >> 3) % 3]!;
  const route = bundled_route(start, end, hops, hash) ?? bundled_route(start, end, 2, hash) ?? bundled_route(start, end, 3, hash) ?? [start];
  return { start, target, route, won, elapsed_ms: won ? 30000 + (hash % 150000) : 300000 };
}

export interface seeded_replay_source {
  user_id: string;
  nickname: string;
  mode: 'daily';
  status: 'won' | 'lost';
  score: number;
  elapsed_ms: number;
  utc_date: string;
  start: string;
  target: string;
  route: string[];
}

/** The seeded race behind a seeded attempt id ("seed-<nickname>-<index>" or "seed-<nickname>-today"). */
export function seeded_replay_of(db: mock_db, attempt_id: string): seeded_replay_source | null {
  const player = seed_players.find((candidate) => attempt_id.startsWith(`${seed_id(candidate.nickname)}-`));
  if (!player) return null;
  const user_id = seed_id(player.nickname);
  const suffix = attempt_id.slice(user_id.length + 1);
  if (suffix === 'today') {
    const finish = seed_history_of(player).today_finish;
    if (!finish) return null;
    const run = seeded_run(`today:${player.nickname}`, finish.status === 'won', Math.max(2, finish.hops), { start: 'Minecraft', target: 'Stockholm' });
    return { user_id, nickname: player.nickname, mode: 'daily', status: finish.status, score: finish.score, elapsed_ms: finish.elapsed_ms, utc_date: today_utc(), start: run.start, target: run.target, route: run.route };
  }
  const row = public_attempts_of(db, user_id).find((item) => item.attempt_id === attempt_id);
  if (!row || !row.utc_date) return null;
  const run = seeded_run(`${row.utc_date}:${player.nickname}`, row.status === 'won', 2 + (hash_text(row.utc_date + player.nickname) % 5));
  return { user_id, nickname: player.nickname, mode: 'daily', status: run.won ? 'won' : 'lost', score: row.score ?? 0, elapsed_ms: run.elapsed_ms, utc_date: row.utc_date, start: run.start, target: run.target, route: run.route };
}

function public_attempts_of(db: mock_db, user_id: string): public_attempt[] {
  const seed = seed_players.find((player) => seed_id(player.nickname) === user_id);
  const today = today_utc();
  if (seed) {
    const days = seed_history_of(seed).days.filter((day) => day.value > 0).slice(-8).reverse();
    return days.map((day, index) => {
      const run = seeded_run(`${day.date}:${seed.nickname}`, day.value === 2, 2 + (hash_text(day.date + seed.nickname) % 5));
      return {
        attempt_id: `${user_id}-${index}`,
        mode: 'daily',
        theme: 'general',
        theme_label: 'General',
        status: run.won ? 'won' : 'lost',
        score: day.score ?? 0,
        hops: run.route.length - 1,
        elapsed_ms: run.elapsed_ms,
        utc_date: day.date,
        start_title: run.start,
        target_title: run.target,
        route_titles: day.date === today ? null : run.route,
        finished_at: `${day.date}T12:00:00Z`,
      } satisfies public_attempt;
    });
  }
  return db.attempts
    .filter((attempt) => attempt.user_id === user_id && attempt.status !== 'active')
    .map((attempt) => {
      const challenge = challenge_of(db, attempt);
      const hide = attempt.mode === 'daily' && challenge.utc_date === today;
      return {
        attempt_id: attempt.attempt_id,
        mode: attempt.mode,
        theme: challenge.theme ?? 'general',
        theme_label: theme_label_of(challenge.theme),
        status: attempt.status,
        score: attempt.score,
        hops: attempt.hops,
        elapsed_ms: attempt.elapsed_ms,
        utc_date: challenge.utc_date,
        start_title: challenge.start_title,
        target_title: challenge.target_title,
        route_titles: hide ? null : [challenge.start_title, ...attempt.moves.map((move) => move.to_title)],
        finished_at: attempt.finished_at ?? attempt.started_at,
      };
    })
    .reverse()
    .slice(0, 20);
}

async function read_upload(body: unknown): Promise<{ data_url: string } | transport_response> {
  const file = body instanceof FormData ? body.get('file') : null;
  if (!(file instanceof Blob)) return fail(400, 'bad_request', 'Send the image in the multipart field "file".');
  if (file.size > 3 * 1024 * 1024) return fail(413, 'payload_too_large', 'Images must be 3 MB or smaller.');
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return fail(415, 'unsupported_media_type', 'Use a JPEG, PNG, WebP or GIF image.');
  const data_url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return { data_url };
}

function require_user(db: mock_db, request: transport_request): mock_profile_row | transport_response {
  const user = user_for(db, request.token);
  if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
  return ensure_profile(db, user);
}

const is_response = (value: unknown): value is transport_response =>
  typeof value === 'object' && value !== null && 'status' in value && 'body' in value && !('user_id' in value) && !('data_url' in value);

function page_of<item_type>(items: item_type[], url: URL): { items: item_type[]; total: number; page: number; page_size: number } {
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1));
  const page_size = Math.min(100, Math.max(1, Number(url.searchParams.get('page_size') ?? 24)));
  return { items: items.slice((page - 1) * page_size, page * page_size), total: items.length, page, page_size };
}

export const social_routes: [string, RegExp, mock_handler][] = [
  ['GET', /^\/profiles\/([^/]+)$/, (request, _url, match, db) => {
    const viewer = viewer_of(db, request);
    const row = row_by_nickname(db, match[1]);
    return row ? reply(200, profile_of(db, row, viewer)) : fail(404, 'not_found', 'No player with that nickname.');
  }],
  ['GET', /^\/profiles\/([^/]+)\/achievements$/, (_request, _url, match, db) => {
    const row = row_by_nickname(db, match[1]);
    return row ? reply(200, { items: achievements_for(db, row.user_id) }) : fail(404, 'not_found', 'No player with that nickname.');
  }],
  ['GET', /^\/profiles\/([^/]+)\/activity$/, (request, _url, match, db) => {
    const row = row_by_nickname(db, match[1]);
    return row ? reply(200, { items: activity_for(db, [row.user_id], viewer_of(db, request)) }) : fail(404, 'not_found', 'No player with that nickname.');
  }],
  ['GET', /^\/profiles\/([^/]+)\/heatmap$/, (_request, _url, match, db) => {
    const row = row_by_nickname(db, match[1]);
    if (!row) return fail(404, 'not_found', 'No player with that nickname.');
    const stats = stats_of(db, row.user_id);
    return reply(200, { from: stats.days[0]?.date, to: today_utc(), days: stats.days, current_daily_streak: stats.current_daily_streak, longest_daily_streak: stats.longest_daily_streak });
  }],
  ['GET', /^\/profiles\/([^/]+)\/(followers|following)$/, (request, _url, match, db) => {
    const row = row_by_nickname(db, match[1]);
    if (!row) return fail(404, 'not_found', 'No player with that nickname.');
    const viewer = viewer_of(db, request);
    const ids = match[2] === 'followers'
      ? db.follows.filter((follow) => follow.followee_id === row.user_id).map((follow) => follow.follower_id)
      : db.follows.filter((follow) => follow.follower_id === row.user_id).map((follow) => follow.followee_id);
    return reply(200, { items: ids.filter((id) => db.profiles[id]).map((id) => card_of(db, id, viewer)) });
  }],
  ['GET', /^\/profiles\/([^/]+)\/attempts$/, (_request, _url, match, db) => {
    const row = row_by_nickname(db, match[1]);
    return row ? reply(200, { items: public_attempts_of(db, row.user_id) }) : fail(404, 'not_found', 'No player with that nickname.');
  }],
  ['GET', /^\/me\/profile$/, (request, _url, _match, db) => {
    const row = require_user(db, request);
    return is_response(row) ? row : reply(200, my_profile_of(db, row));
  }],
  ['PATCH', /^\/me\/profile$/, (request, _url, _match, db) => {
    const row = require_user(db, request);
    if (is_response(row)) return row;
    const patch = (request.body ?? {}) as Record<string, unknown>;
    if (typeof patch['bio'] === 'string' && patch['bio'].length > 280) return fail(400, 'bad_request', 'bio must be 280 characters or fewer');
    if (typeof patch['display_name'] === 'string' && patch['display_name'].length > 40) return fail(400, 'bad_request', 'display_name must be 40 characters or fewer');
    if ('accent_color' in patch && !accent_palette.some((item) => item.key === patch['accent_color'])) return fail(400, 'bad_request', 'accent_color must be one of the palette keys');
    if ('country_code' in patch) {
      const country = String(patch['country_code'] ?? '').toUpperCase();
      const region = patch['region_code'] ? String(patch['region_code']).toUpperCase() : null;
      if (!/^[A-Z]{2}$/.test(country)) return fail(400, 'bad_request', 'country_code must be ISO 3166-1 alpha-2');
      if (region_required(country) && !spain_regions.some((item) => item.code === region)) return fail(400, 'bad_request', 'region_code is required for ES');
      if (!region_required(country) && region) return fail(400, 'bad_request', 'region_code must be null unless country_code is ES');
      row.country_code = country;
      row.region_code = region;
    }
    if (Array.isArray(patch['showcase_medals'])) {
      if (patch['showcase_medals'].length > 6) return fail(400, 'bad_request', 'showcase_medals takes at most 6 medals');
      row.showcase_medals = patch['showcase_medals'].map(String);
    }
    for (const key of ['display_name', 'bio', 'accent_color', 'favorite_article'] as const) {
      if (key in patch) (row as unknown as Record<string, unknown>)[key] = patch[key] === '' ? null : patch[key];
    }
    row.updated_at = new Date().toISOString();
    return reply(200, my_profile_of(db, row));
  }],
  ['POST', /^\/me\/(avatar|banner)$/, async (request, _url, match, db) => {
    const row = require_user(db, request);
    if (is_response(row)) return row;
    const upload = await read_upload(request.body);
    if (is_response(upload)) return upload;
    if (match[1] === 'avatar') row.avatar_url = upload.data_url;
    else row.banner_url = upload.data_url;
    return reply(200, my_profile_of(db, row));
  }],
  ['DELETE', /^\/me\/(avatar|banner)$/, (request, _url, match, db) => {
    const row = require_user(db, request);
    if (is_response(row)) return row;
    if (match[1] === 'avatar') row.avatar_url = null;
    else row.banner_url = null;
    return reply(200, my_profile_of(db, row));
  }],
  // the mock has no outbox: 501 makes the result page fall back to its pre-race snapshot diff right away
  ['GET', /^\/me\/rewards\/[^/]+$/, () => fail(501, 'not_implemented', 'The mock computes rewards from snapshots.')],
  ['GET', /^\/me\/missions$/, (request, _url, _match, db) => {
    const row = require_user(db, request);
    return is_response(row) ? row : reply(200, { utc_date: today_utc(), week_key: week_key(), items: missions_for(db, row.user_id) });
  }],
  ['POST', /^\/me\/missions\/([^/]+)\/claim$/, (request, _url, match, db) => {
    const row = require_user(db, request);
    if (is_response(row)) return row;
    const item = missions_for(db, row.user_id).find((entry) => entry.mission_id === match[1]);
    if (!item) return fail(404, 'not_found', 'That mission is not active right now.');
    if (!item.completed_at) return fail(409, 'conflict', 'Finish the mission before claiming it.');
    if (item.claimed_at) return fail(409, 'conflict', 'Already claimed.');
    const before = stats_of(db, row.user_id);
    db.claimed[row.user_id] = [...(db.claimed[row.user_id] ?? []), `${item.mission_id}@${item.period_key}`];
    const after = stats_of(db, row.user_id);
    return reply(200, { mission: { ...item, claimed_at: new Date().toISOString() }, xp_awarded: after.xp - before.xp, xp: after.xp, level: level_for_xp(after.xp) });
  }],
  ['GET', /^\/achievements$/, (request, _url, _match, db) => reply(200, { items: achievements_for(db, viewer_of(db, request)) })],
  ['GET', /^\/medals\/catalog$/, () => reply(200, {
    items: [
      { medal_id: 'verified', kind: 'verified', label: 'Verified', icon_url: medal_icon_url('verified') },
      ...['novice', 'adept', 'expert', 'master'].map((tier) => ({ medal_id: `level_${tier}`, kind: 'level', label: `Level (${tier})`, icon_url: medal_icon_url(`level_${tier}`) })),
      ...[3, 7, 30, 100].map((tier) => ({ medal_id: `streak_flame_${tier}`, kind: 'streak', label: `${tier}-day streak`, icon_url: medal_icon_url(`streak_flame_${tier}`) })),
      ...achievement_catalog.map((item) => ({ medal_id: `achievement_${item.id}`, kind: 'achievement', label: item.name, icon_url: medal_icon_url(`achievement_${item.id}`) })),
    ],
  })],
  ['POST', /^\/follows\/([^/]+)$/, (request, _url, match, db) => {
    const me = require_user(db, request);
    if (is_response(me)) return me;
    const target = row_by_nickname(db, match[1]);
    if (!target) return fail(404, 'not_found', 'No player with that nickname.');
    if (target.user_id === me.user_id) return fail(400, 'bad_request', 'You cannot follow yourself.');
    if (!db.follows.some((follow) => follow.follower_id === me.user_id && follow.followee_id === target.user_id)) {
      db.follows.push({ follower_id: me.user_id, followee_id: target.user_id, created_at: new Date().toISOString() });
    }
    return reply(200, { following: true, followers_count: db.follows.filter((follow) => follow.followee_id === target.user_id).length });
  }],
  ['DELETE', /^\/follows\/([^/]+)$/, (request, _url, match, db) => {
    const me = require_user(db, request);
    if (is_response(me)) return me;
    const target = row_by_nickname(db, match[1]);
    if (!target) return fail(404, 'not_found', 'No player with that nickname.');
    db.follows = db.follows.filter((follow) => !(follow.follower_id === me.user_id && follow.followee_id === target.user_id));
    return reply(200, { following: false, followers_count: db.follows.filter((follow) => follow.followee_id === target.user_id).length });
  }],
  ['GET', /^\/feed$/, (request, _url, _match, db) => {
    const me = require_user(db, request);
    if (is_response(me)) return me;
    const ids = [me.user_id, ...db.follows.filter((follow) => follow.follower_id === me.user_id).map((follow) => follow.followee_id)];
    return reply(200, { items: activity_for(db, ids, me.user_id) });
  }],
  ['GET', /^\/players$/, (request, url, _match, db) => {
    const viewer = viewer_of(db, request);
    const query = (url.searchParams.get('query') ?? '').toLowerCase();
    const country = (url.searchParams.get('country_code') ?? '').toUpperCase();
    const sort = url.searchParams.get('sort') ?? 'xp';
    let cards = Object.keys(db.profiles).map((id) => card_of(db, id, viewer));
    if (query) cards = cards.filter((card) => card.nickname.includes(query) || (card.display_name ?? '').toLowerCase().includes(query));
    if (country) cards = cards.filter((card) => card.country?.code === country);
    cards.sort((left, right) =>
      sort === 'streak'
        ? (right.current_daily_streak ?? 0) - (left.current_daily_streak ?? 0)
        : sort === 'recent'
          ? (db.profiles[right.user_id]!.created_at).localeCompare(db.profiles[left.user_id]!.created_at)
          : (right.xp ?? 0) - (left.xp ?? 0),
    );
    return reply(200, page_of(cards, url));
  }],
  ['GET', /^\/leaderboards\/streaks$/, (_request, _url, _match, db) => {
    const cards = Object.keys(db.profiles).map((id) => card_of(db, id, null)).filter((card) => (card.longest_daily_streak ?? 0) > 0);
    cards.sort((left, right) => (right.current_daily_streak ?? 0) - (left.current_daily_streak ?? 0) || (right.longest_daily_streak ?? 0) - (left.longest_daily_streak ?? 0));
    return reply(200, { items: cards.map((card, index) => ({ ...card, rank: index + 1 })) });
  }],
  ['GET', /^\/leaderboards\/xp$/, (_request, _url, _match, db) => {
    const cards = Object.keys(db.profiles).map((id) => card_of(db, id, null));
    cards.sort((left, right) => (right.xp ?? 0) - (left.xp ?? 0));
    return reply(200, { items: cards.map((card, index) => ({ ...card, rank: index + 1 })) });
  }],
  ['GET', /^\/leaderboards\/wins$/, (_request, _url, _match, db) => {
    const rows = Object.keys(db.profiles).map((id) => {
      const stats = stats_of(db, id);
      return { ...card_of(db, id, null), wins: stats.daily_won + stats.practice_won, daily_won: stats.daily_won, races_total: stats.races_total };
    });
    rows.sort((left, right) => right.wins - left.wins);
    return reply(200, { items: rows.map((row, index) => ({ ...row, rank: index + 1 })) });
  }],
  ['GET', /^\/leaderboards\/today_finishers$/, (_request, url, _match, db) => {
    const today = today_utc();
    const theme = url.searchParams.get('theme') || 'general';
    const real: today_finisher[] = db.attempts
      .filter((attempt) => attempt.mode === 'daily' && (attempt.status === 'won' || attempt.status === 'lost') && challenge_of(db, attempt).utc_date === today && (challenge_of(db, attempt).theme ?? 'general') === theme && db.profiles[attempt.user_id])
      .map((attempt) => {
        const card = card_of(db, attempt.user_id, null);
        return { ...card, attempt_id: attempt.attempt_id, theme, status: attempt.status, score: attempt.score, hops: attempt.hops, elapsed_ms: attempt.elapsed_ms, finished_at: attempt.finished_at ?? new Date().toISOString(), current_daily_streak: card.current_daily_streak ?? 0 };
      });
    const items = [...real, ...seeded_today_finishers(db, theme)].sort((left, right) => left.finished_at.localeCompare(right.finished_at)).map((item, index) => ({ ...item, rank: index + 1 }));
    return reply(200, { utc_date: today, theme, theme_label: theme_label_of(theme), total: items.length, items });
  }],
  ['GET', /^\/geo\/countries$/, async () => reply(200, { items: await countries() })],
  ['GET', /^\/geo\/regions$/, (_request, url) => {
    const country = (url.searchParams.get('country_code') ?? 'ES').toUpperCase();
    return reply(200, { items: country === 'ES' ? spain_regions.map((item) => ({ code: item.code, name: item.name, flag_url: region_flag_url(item.code) })) : [] });
  }],
];

