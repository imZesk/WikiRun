// Mock of the ranked arena API (queue, matches, WikiBot, ratings, history, replays) for mock mode.
// Opponents (WikiBot or a seeded runner) follow a script of timed clicks over the four bundled
// articles; the viewer plays a real duel attempt through the normal attempt endpoints.
// Matches are resolved lazily from the clock on every read, so nothing runs in the background.
import type { article_summary } from '../api/api_types';
import type {
  arena_history_row,
  arena_kind,
  arena_leaderboard_row,
  arena_match_state,
  arena_player_view,
  arena_profile,
  arena_proximity,
  arena_rank_view,
  arena_replay,
  arena_result,
  arena_result_reason,
} from '../api/arena_types';
import type { transport_request } from '../api/api_client';
import { display_rating_of, glicko_start, placement_matches, rank_id_for, rank_label } from '../shared/arena_ranks';
import { bot_rated_per_day } from '../shared/arena_state';
import { load_article } from './mock_articles';
import { load_db, random_id, type mock_attempt, type mock_challenge, type mock_db, type mock_profile_row } from './mock_db';
import { fail, reply, user_for, type mock_handler } from './mock_server';

const duration_ms = 300_000;
const countdown_ms = 5_000;
const pair_after_ms = 45_000;
const bot_offer_ms = 20_000;
const forfeit_after_ms = 30_000;

export interface mock_arena_rating {
  rating: number;
  rd: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  placement_left: number;
  best: number;
}

export interface mock_arena_move {
  from_title: string;
  to_title: string;
  at_ms: number;
  reason?: string;
}

export interface mock_arena_player {
  slot: 0 | 1;
  kind: arena_kind;
  user_id: string | null;
  nickname: string;
  attempt_id: string | null;
  /** Timed clicks of a scripted player (WikiBot or a seeded runner). */
  script: mock_arena_move[];
  /** Bot rating for this match (derived from the opponent). */
  bot_rating?: number;
  forfeited_at_ms?: number | null;
  rank_before?: arena_rank_view;
  rank_after?: arena_rank_view;
  delta?: number;
  result?: arena_result | null;
  final_moves?: mock_arena_move[];
}

export interface mock_arena_match {
  id: string;
  kind: arena_kind;
  theme: string | null;
  start_title: string;
  target_title: string;
  shortest_hops: number;
  starts_at: string;
  ends_at: string;
  status: 'countdown' | 'live' | 'finished';
  finished_at: string | null;
  winner_slot: 0 | 1 | null;
  reason: arena_result_reason | null;
  /** False for a no contest and for WikiBot matches over the daily cap (no rating change). */
  rated?: boolean;
  players: [mock_arena_player, mock_arena_player];
  /** Seeded history: no live attempt behind it. */
  seeded?: boolean;
}

export interface mock_arena_state {
  ratings: Record<string, mock_arena_rating>;
  queue: Record<string, { theme: string | null; joined_at: string }>;
  matches: mock_arena_match[];
  /** user_id -> last poll (heartbeat), epoch ms. */
  seen: Record<string, number>;
  seeded_for: string[];
}

// ---------------------------------------------------------------- graph of the bundled articles
const links: Record<string, string[]> = {
  Minecraft: ['Mojang Studios', 'Markus Persson'],
  'Mojang Studios': ['Minecraft', 'Markus Persson', 'Stockholm'],
  'Markus Persson': ['Minecraft', 'Mojang Studios', 'Stockholm'],
  Stockholm: ['Minecraft', 'Mojang Studios', 'Markus Persson'],
};

function proximity_of(current: string, target: string): arena_proximity {
  if (current === target) return 'arrived';
  const out = links[current] ?? [];
  if (out.includes(target)) return 'one_click';
  if (out.some((title) => (links[title] ?? []).includes(target))) return 'two_clicks';
  return 'far';
}

const proximity_score: Record<arena_proximity, number> = { arrived: 3, one_click: 2, two_clicks: 1, far: 0 };

const bot_identity = { nickname: 'wikibot', display_name: 'WikiBot', avatar_url: '/images/wikibot.svg' };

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
    state = (Math.imul(state ^ (state >>> 15), 2246822507) + 0x6d2b79f5) >>> 0;
    return (state % 100000) / 100000;
  };
}

/** WikiBot's click plan, with its reasons (shown in the replay only). */
function bot_script(seed: number, skill: number): mock_arena_move[] {
  const random = rng(seed);
  const think = () => Math.round((14 + (1 - skill) * 10 + random() * 6) * 1000);
  const plans: { to: string; reason: string }[][] = [
    [
      { to: 'Markus Persson', reason: 'Persson founded Mojang in Stockholm, so his article should mention the city' },
      { to: 'Stockholm', reason: 'Direct link to the target' },
    ],
    [
      { to: 'Mojang Studios', reason: 'The studio is based in Stockholm; a company page usually links its city' },
      { to: 'Markus Persson', reason: 'Took a detour' },
      { to: 'Stockholm', reason: 'Direct link to the target' },
    ],
  ];
  const plan = plans[random() < skill ? 0 : 1]!;
  let at = 0;
  let from = 'Minecraft';
  return plan.map((step) => {
    at += think();
    const move = { from_title: from, to_title: step.to, at_ms: at, reason: step.reason };
    from = step.to;
    return move;
  });
}

function human_script(seed: number): mock_arena_move[] {
  const random = rng(seed);
  const route = random() < 0.55 ? ['Mojang Studios', 'Stockholm'] : ['Markus Persson', 'Mojang Studios', 'Stockholm'];
  let at = 0;
  let from = 'Minecraft';
  return route.map((to) => {
    at += Math.round((15 + random() * 16) * 1000);
    const move = { from_title: from, to_title: to, at_ms: at };
    from = to;
    return move;
  });
}

// ---------------------------------------------------------------- ratings
const seeded_ratings: Record<string, Partial<mock_arena_rating> & { rating: number; rd: number }> = {
  yuki_t: { rating: 2690, rd: 60, games: 212, wins: 158 },
  ada_lovelace: { rating: 2210, rd: 65, games: 141, wins: 96 },
  alan_turing: { rating: 1880, rd: 70, games: 88, wins: 52 },
  grace_hopper: { rating: 1690, rd: 75, games: 64, wins: 35 },
  marco: { rating: 1505, rd: 72, games: 23, wins: 14, losses: 8, draws: 1 },
  amara_n: { rating: 1420, rd: 85, games: 40, wins: 21 },
  lucia_sevilla: { rating: 1300, rd: 80, games: 37, wins: 17 },
  jordi_bcn: { rating: 1150, rd: 90, games: 29, wins: 12 },
  ane_bilbao: { rating: 980, rd: 90, games: 22, wins: 9 },
  chiara_r: { rating: 820, rd: 100, games: 15, wins: 5 },
  joao_p: { rating: 700, rd: 110, games: 12, wins: 4 },
  leon_k: { rating: 1200, rd: 260, games: 2, wins: 1, placement_left: 3 },
};

function arena_of(db: mock_db): mock_arena_state {
  const holder = db as mock_db & { arena?: mock_arena_state };
  if (!holder.arena) holder.arena = { ratings: {}, queue: {}, matches: [], seen: {}, seeded_for: [] };
  const arena = holder.arena;
  if (!arena.seeded_for.includes('ratings')) {
    for (const [nickname, seed] of Object.entries(seeded_ratings)) {
      const games = seed.games ?? 0;
      const wins = seed.wins ?? 0;
      const losses = seed.losses ?? Math.max(0, games - wins - Math.floor(games * 0.05));
      arena.ratings[`seed-${nickname}`] = {
        rating: seed.rating,
        rd: seed.rd,
        games,
        wins,
        losses,
        draws: seed.draws ?? Math.max(0, games - wins - losses),
        placement_left: seed.placement_left ?? 0,
        best: display_rating_of(seed.rating, seed.rd) + 40,
      };
    }
    arena.seeded_for.push('ratings');
  }
  return arena;
}

function rating_of(arena: mock_arena_state, user_id: string): mock_arena_rating {
  return (
    arena.ratings[user_id] ?? {
      rating: glicko_start.rating,
      rd: glicko_start.rd,
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      placement_left: placement_matches,
      best: 0,
    }
  );
}

function leaderboard_ids(arena: mock_arena_state): string[] {
  return Object.entries(arena.ratings)
    .filter(([, rating]) => rating.placement_left === 0)
    .sort(([, left], [, right]) => display_rating_of(right.rating, right.rd) - display_rating_of(left.rating, left.rd))
    .map(([user_id]) => user_id);
}

function rank_view_of(arena: mock_arena_state, user_id: string | null, rating: mock_arena_rating): arena_rank_view {
  const display = display_rating_of(rating.rating, rating.rd);
  const rank_id = rank_id_for(display, rating.placement_left);
  let featured_position: number | null = null;
  if (rank_id === 'featured' && user_id) {
    const position = leaderboard_ids(arena).indexOf(user_id);
    featured_position = position >= 0 && position < 100 ? position + 1 : null;
  }
  return { rank_id, label: rank_label(rank_id), display_rating: display, placement_left: rating.placement_left, featured_position };
}

function bot_rank_view(rating: number): arena_rank_view {
  const display = display_rating_of(rating, 60);
  const rank_id = rank_id_for(display, 0);
  return { rank_id, label: rank_label(rank_id), display_rating: display, placement_left: 0, featured_position: null };
}

function skill_of(rating: number): number {
  return Math.min(0.95, Math.max(0.15, (rating - 600) / 1800));
}

// ---------------------------------------------------------------- people
function profile_by_user(db: mock_db, user_id: string | null): mock_profile_row | null {
  return user_id ? (db.profiles[user_id] ?? null) : null;
}

function profile_by_nickname(db: mock_db, nickname: string): mock_profile_row | null {
  const lower = nickname.toLowerCase();
  return Object.values(db.profiles).find((row) => row.nickname.toLowerCase() === lower) ?? null;
}

function user_id_by_nickname(db: mock_db, nickname: string): string | null {
  const lower = nickname.toLowerCase();
  return db.users.find((user) => user.nickname.toLowerCase() === lower)?.user_id ?? profile_by_nickname(db, nickname)?.user_id ?? null;
}

function identity_of(db: mock_db, player: mock_arena_player): { nickname: string; display_name: string; avatar_url: string | null; accent: string | null; country: string | null } {
  if (player.kind === 'bot') return { ...bot_identity, accent: null, country: null };
  const row = profile_by_user(db, player.user_id);
  return {
    nickname: row?.nickname ?? player.nickname,
    display_name: row?.display_name || row?.nickname || player.nickname,
    avatar_url: row?.avatar_url ?? null,
    accent: row?.accent_color ?? null,
    country: row?.country_code ?? null,
  };
}

// ---------------------------------------------------------------- match lifecycle
function attempt_of(db: mock_db, player: mock_arena_player): mock_attempt | undefined {
  return player.attempt_id ? db.attempts.find((item) => item.attempt_id === player.attempt_id) : undefined;
}

function moves_of(db: mock_db, match: mock_arena_match, player: mock_arena_player, limit_ms: number): mock_arena_move[] {
  if (player.final_moves) return player.final_moves;
  const attempt = attempt_of(db, player);
  const starts = Date.parse(match.starts_at);
  const all: mock_arena_move[] = attempt
    ? attempt.moves.map((move) => ({ from_title: move.from_title, to_title: move.to_title, at_ms: move.accepted_at ? Date.parse(move.accepted_at) - starts : 0 }))
    : player.script;
  return all.filter((move) => move.at_ms <= limit_ms);
}

function current_of(match: mock_arena_match, moves: mock_arena_move[]): string {
  return moves[moves.length - 1]?.to_title ?? match.start_title;
}

function apply_rating(arena: mock_arena_state, player: mock_arena_player, opponent: mock_arena_player, result: arena_result, kind: arena_kind): void {
  if (!player.user_id) return;
  const rating = { ...rating_of(arena, player.user_id) };
  player.rank_before = rank_view_of(arena, player.user_id, rating);
  const placement = rating.placement_left > 0;
  const opponent_rating = opponent.kind === 'bot' ? (opponent.bot_rating ?? rating.rating) : rating_of(arena, opponent.user_id ?? '').rating;
  const expected = 1 / (1 + 10 ** ((opponent_rating - rating.rating) / 400));
  const score = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
  let delta = Math.round((placement ? 64 : 32) * (score - expected));
  if (kind === 'bot') delta = Math.round(delta / 2);
  rating.rating += delta;
  rating.rd = Math.max(60, rating.rd - (placement ? 45 : 4));
  rating.games += 1;
  if (result === 'win') rating.wins += 1;
  else if (result === 'loss') rating.losses += 1;
  else rating.draws += 1;
  rating.placement_left = Math.max(0, rating.placement_left - 1);
  const display_after = display_rating_of(rating.rating, rating.rd);
  rating.best = Math.max(rating.best, display_after);
  arena.ratings[player.user_id] = rating;
  player.rank_after = rank_view_of(arena, player.user_id, rating);
  player.delta = delta;
}

function finish_match(db: mock_db, match: mock_arena_match, decided_winner: 0 | 1 | null, decided_reason: arena_result_reason, at_ms: number): void {
  const arena = arena_of(db);
  match.status = 'finished';
  const starts = Date.parse(match.starts_at);
  match.finished_at = new Date(starts + at_ms).toISOString();
  for (const player of match.players) player.final_moves = moves_of(db, match, player, at_ms);
  // Mirrors game_service: a forfeit (or draw) before anybody clicked is a no contest, a draw that is not rated.
  const nobody_moved = match.players.every((player) => (player.final_moves ?? []).length === 0);
  const no_contest = (decided_reason === 'forfeit' || decided_reason === 'draw') && nobody_moved;
  const winner_slot = no_contest ? null : decided_winner;
  const reason: arena_result_reason = no_contest ? 'cancelled' : decided_reason;
  match.winner_slot = winner_slot;
  match.reason = reason;
  match.rated = match.rated !== false && !no_contest;
  for (const player of match.players) {
    player.result = winner_slot === null ? 'draw' : winner_slot === player.slot ? 'win' : 'loss';
  }
  const [first, second] = match.players;
  // Only real accounts move: seeded opponents keep their seeded rating.
  for (const [player, opponent] of [
    [first, second],
    [second, first],
  ] as const) {
    if (player.attempt_id && match.rated) apply_rating(arena, player, opponent, player.result!, match.kind);
    else if (player.attempt_id && player.user_id) {
      const view = rank_view_of(arena, player.user_id, rating_of(arena, player.user_id));
      player.rank_before = view;
      player.rank_after = view;
      player.delta = 0;
    }
    const attempt = attempt_of(db, player);
    if (attempt && attempt.status === 'active') {
      attempt.status = reason === 'forfeit' && player.result === 'loss' ? 'abandoned' : reason === 'time' ? 'expired' : 'lost';
      attempt.finished_at = match.finished_at;
      attempt.elapsed_ms = Math.min(at_ms, duration_ms);
      attempt.score = 0;
      attempt.version += 1;
    }
  }
}

/** Brings a match up to date with the clock: countdown → live → finished. */
function resolve_match(db: mock_db, match: mock_arena_match, now: number): void {
  if (match.status === 'finished') return;
  const starts = Date.parse(match.starts_at);
  const elapsed = now - starts;
  if (elapsed < 0) {
    match.status = 'countdown';
    return;
  }
  match.status = 'live';
  const arena = arena_of(db);
  const limit = Math.min(elapsed, duration_ms);
  // A human who stopped polling for 30 s forfeits.
  for (const player of match.players) {
    if (player.kind !== 'human' || !player.attempt_id || !player.user_id || player.forfeited_at_ms != null) continue;
    const seen = arena.seen[player.user_id] ?? starts;
    if (now - Math.max(seen, starts) > forfeit_after_ms) player.forfeited_at_ms = Math.max(0, seen - starts + forfeit_after_ms);
  }
  const arrivals = match.players
    .map((player) => ({ slot: player.slot, at: moves_of(db, match, player, limit).find((move) => move.to_title === match.target_title)?.at_ms }))
    .filter((item): item is { slot: 0 | 1; at: number } => item.at !== undefined)
    .sort((left, right) => left.at - right.at);
  const forfeits = match.players
    .filter((player) => player.forfeited_at_ms != null && player.forfeited_at_ms <= limit)
    .map((player) => ({ slot: player.slot, at: player.forfeited_at_ms! }))
    .sort((left, right) => left.at - right.at);
  const arrival = arrivals[0];
  const forfeit = forfeits[0];
  if (arrival && (!forfeit || arrival.at <= forfeit.at)) return finish_match(db, match, arrival.slot, 'arrived', arrival.at);
  if (forfeit) return finish_match(db, match, forfeit.slot === 0 ? 1 : 0, 'forfeit', forfeit.at);
  if (elapsed >= duration_ms) {
    const scored = match.players.map((player) => {
      const moves = moves_of(db, match, player, duration_ms);
      return { slot: player.slot, proximity: proximity_score[proximity_of(current_of(match, moves), match.target_title)], clicks: moves.length };
    });
    const [left, right] = scored as [(typeof scored)[number], (typeof scored)[number]];
    let winner: 0 | 1 | null = null;
    if (left.proximity !== right.proximity) winner = left.proximity > right.proximity ? left.slot : right.slot;
    else if (left.clicks !== right.clicks) winner = left.clicks < right.clicks ? left.slot : right.slot;
    finish_match(db, match, winner, winner === null ? 'draw' : 'time', duration_ms);
  }
}

function active_match_of(db: mock_db, user_id: string, now: number): mock_arena_match | undefined {
  const arena = arena_of(db);
  for (const match of arena.matches) {
    if (match.status === 'finished' || !match.players.some((player) => player.user_id === user_id && player.attempt_id)) continue;
    resolve_match(db, match, now);
    if ((match.status as mock_arena_match['status']) !== 'finished') return match;
  }
  return undefined;
}

function rated_bot_matches_today(arena: mock_arena_state, user_id: string, now: number): number {
  const day = new Date(now).toISOString().slice(0, 10);
  return arena.matches.filter(
    (match) => match.kind === 'bot' && match.rated !== false && match.starts_at.slice(0, 10) === day && match.players.some((player) => player.user_id === user_id),
  ).length;
}

function create_match(db: mock_db, user_id: string, kind: arena_kind, theme: string | null, now: number): mock_arena_match {
  const arena = arena_of(db);
  const id = random_id();
  const starts_at = new Date(now + countdown_ms).toISOString();
  const ends_at = new Date(now + countdown_ms + duration_ms).toISOString();
  const challenge: mock_challenge = {
    challenge_id: random_id(),
    utc_date: null,
    mode: 'duel',
    theme: theme ?? 'general',
    start_title: 'Minecraft',
    target_title: 'Stockholm',
    duration_s: duration_ms / 1000,
    shortest_path: ['Minecraft', 'Mojang Studios', 'Stockholm'],
  };
  db.challenges.push(challenge);
  const attempt: mock_attempt = {
    attempt_id: random_id(),
    user_id,
    challenge_id: challenge.challenge_id,
    mode: 'duel',
    current_title: challenge.start_title,
    status: 'active',
    started_at: starts_at,
    finished_at: null,
    elapsed_ms: null,
    hops: 0,
    score: null,
    version: 0,
    hints_used: 0,
    moves: [],
  };
  db.attempts.push(attempt);
  const me_nickname = db.users.find((user) => user.user_id === user_id)?.nickname ?? 'you';
  const my_rating = rating_of(arena, user_id).rating;
  const seed = hash_text(id);
  let opponent: mock_arena_player;
  if (kind === 'bot') {
    const skill = skill_of(my_rating);
    opponent = { slot: 1, kind: 'bot', user_id: null, nickname: bot_identity.nickname, attempt_id: null, script: bot_script(seed, skill), bot_rating: my_rating + Math.round((skill - 0.5) * 200) };
  } else {
    // The closest seeded runner by rating stands in for the other human.
    const candidates = Object.entries(arena.ratings)
      .filter(([candidate]) => candidate.startsWith('seed-') && candidate !== user_id)
      .sort(([, left], [, right]) => Math.abs(left.rating - my_rating) - Math.abs(right.rating - my_rating))
      .slice(0, 3);
    const [opponent_id] = candidates[seed % Math.max(1, candidates.length)] ?? ['seed-grace_hopper'];
    opponent = { slot: 1, kind: 'human', user_id: opponent_id, nickname: profile_by_user(db, opponent_id)?.nickname ?? opponent_id.replace(/^seed-/, ''), attempt_id: null, script: human_script(seed) };
  }
  const match: mock_arena_match = {
    id,
    kind,
    theme,
    start_title: challenge.start_title,
    target_title: challenge.target_title,
    shortest_hops: 2,
    starts_at,
    ends_at,
    status: 'countdown',
    finished_at: null,
    winner_slot: null,
    reason: null,
    rated: kind === 'human' || rated_bot_matches_today(arena, user_id, now) < bot_rated_per_day,
    players: [{ slot: 0, kind: 'human', user_id, nickname: me_nickname, attempt_id: attempt.attempt_id, script: [] }, opponent],
  };
  arena.matches.push(match);
  delete arena.queue[user_id];
  return match;
}

/** A few finished matches so a seeded account has a record and a history to show. */
function seed_history(db: mock_db, user_id: string): void {
  const arena = arena_of(db);
  if (arena.seeded_for.includes(user_id) || !user_id.startsWith('seed-')) return;
  arena.seeded_for.push(user_id);
  const opponents = ['grace_hopper', 'wikibot', 'amara_n', 'lucia_sevilla', 'wikibot', 'alan_turing'];
  const results: arena_result[] = ['win', 'win', 'loss', 'win', 'loss', 'draw'];
  const deltas = [17, 9, -15, 14, -6, 2];
  const base = rating_of(arena, user_id);
  let display = display_rating_of(base.rating, base.rd);
  opponents.forEach((nickname, index) => {
    const finished = Date.now() - (index + 1) * 7 * 3600_000 - index * 1_234_000;
    const starts = finished - 60_000 - index * 9_000;
    const seed = hash_text(`${user_id}:${index}`);
    const result = results[index]!;
    const kind: arena_kind = nickname === 'wikibot' ? 'bot' : 'human';
    const me_script = human_script(seed + 1);
    const other_script = kind === 'bot' ? bot_script(seed, 0.6) : human_script(seed);
    // Reshape the scripts so the recorded outcome holds: the winner's last click ends the match.
    let end = duration_ms;
    let draw_mine = me_script.slice(0, -1);
    let draw_theirs = other_script.slice(0, -1);
    if (result === 'win') {
      end = me_script[me_script.length - 1]!.at_ms;
      draw_mine = me_script;
      draw_theirs = other_script.slice(0, -1).filter((move) => move.at_ms < end);
    } else if (result === 'loss') {
      end = other_script[other_script.length - 1]!.at_ms;
      draw_theirs = other_script;
      draw_mine = me_script.slice(0, -1).filter((move) => move.at_ms < end);
    }
    const delta = deltas[index]!;
    const after = display;
    const before = display - delta;
    display = before;
    const view = (value: number): arena_rank_view => {
      const rank_id = rank_id_for(value, 0);
      return { rank_id, label: rank_label(rank_id), display_rating: value, placement_left: 0, featured_position: null };
    };
    const opponent_id = kind === 'bot' ? null : `seed-${nickname}`;
    arena.matches.push({
      id: `seed-match-${user_id}-${index}`,
      kind,
      theme: null,
      start_title: 'Minecraft',
      target_title: 'Stockholm',
      shortest_hops: 2,
      starts_at: new Date(starts).toISOString(),
      ends_at: new Date(starts + duration_ms).toISOString(),
      status: 'finished',
      finished_at: new Date(starts + end).toISOString(),
      winner_slot: result === 'draw' ? null : result === 'win' ? 0 : 1,
      reason: result === 'draw' ? 'draw' : 'arrived',
      seeded: true,
      players: [
        { slot: 0, kind: 'human', user_id, nickname: user_id.replace(/^seed-/, ''), attempt_id: null, script: draw_mine, final_moves: draw_mine, result, delta, rank_before: view(before), rank_after: view(after) },
        {
          slot: 1,
          kind,
          user_id: opponent_id,
          nickname,
          attempt_id: null,
          script: draw_theirs,
          final_moves: draw_theirs,
          result: result === 'win' ? 'loss' : result === 'loss' ? 'win' : 'draw',
          bot_rating: kind === 'bot' ? base.rating : undefined,
        },
      ],
    });
  });
}

// ---------------------------------------------------------------- views
function player_view(db: mock_db, match: mock_arena_match, player: mock_arena_player, viewer_id: string | null, limit_ms: number): arena_player_view {
  const arena = arena_of(db);
  const moves = moves_of(db, match, player, limit_ms);
  const identity = identity_of(db, player);
  const rank =
    player.kind === 'bot'
      ? bot_rank_view(player.bot_rating ?? glicko_start.rating)
      : (player.rank_before ?? rank_view_of(arena, player.user_id, rating_of(arena, player.user_id ?? '')));
  const arrival = moves.find((move) => move.to_title === match.target_title);
  return {
    slot: player.slot,
    kind: player.kind,
    ...identity,
    rank,
    clicks: moves.length,
    proximity: proximity_of(current_of(match, moves), match.target_title),
    arrived_at: arrival ? new Date(Date.parse(match.starts_at) + arrival.at_ms).toISOString() : null,
    is_me: Boolean(viewer_id && player.user_id === viewer_id),
  };
}

function match_view(db: mock_db, match: mock_arena_match, viewer_id: string | null, start: article_summary, target: article_summary, now: number): arena_match_state {
  const starts = Date.parse(match.starts_at);
  const limit = match.status === 'finished' && match.finished_at ? Date.parse(match.finished_at) - starts : Math.max(0, Math.min(now - starts, duration_ms));
  const me = match.players.find((player) => viewer_id && player.user_id === viewer_id);
  let result: arena_match_state['result'] = null;
  if (match.status === 'finished' && me) {
    const fallback = rank_view_of(arena_of(db), viewer_id, rating_of(arena_of(db), viewer_id ?? ''));
    result = {
      winner_slot: match.winner_slot,
      reason: match.reason ?? 'draw',
      my_result: me.result ?? 'draw',
      my_delta: me.delta ?? 0,
      rated: match.rated !== false,
      my_rank_before: me.rank_before ?? fallback,
      my_rank_after: me.rank_after ?? fallback,
      routes: match.players.map((player) => ({ slot: player.slot, titles: [match.start_title, ...moves_of(db, match, player, limit).map((move) => move.to_title)] })),
    };
  }
  return {
    id: match.id,
    kind: match.kind,
    status: match.status,
    theme: match.theme,
    server_now: new Date(now).toISOString(),
    rated: match.rated !== false,
    starts_at: match.starts_at,
    ends_at: match.ends_at,
    start,
    target,
    shortest_hops: match.shortest_hops,
    my_attempt_id: me?.attempt_id ?? null,
    players: match.players.map((player) => player_view(db, match, player, viewer_id, limit)),
    result,
  };
}

function history_of(db: mock_db, user_id: string, limit: number): arena_history_row[] {
  const arena = arena_of(db);
  return arena.matches
    .filter((match) => match.status === 'finished' && match.players.some((player) => player.user_id === user_id))
    .sort((left, right) => Date.parse(right.finished_at ?? '') - Date.parse(left.finished_at ?? ''))
    .slice(0, limit)
    .map((match) => {
      const me = match.players.find((player) => player.user_id === user_id)!;
      const other = match.players.find((player) => player !== me)!;
      const identity = identity_of(db, other);
      return {
        match_id: match.id,
        finished_at: match.finished_at ?? match.ends_at,
        kind: match.kind,
        opponent: { nickname: identity.nickname, display_name: identity.display_name, avatar_url: identity.avatar_url, kind: other.kind },
        result: me.result ?? 'draw',
        delta: me.delta ?? 0,
        rated: match.rated !== false,
        reason: match.reason ?? 'draw',
        clicks: (me.final_moves ?? []).length,
        opponent_clicks: (other.final_moves ?? []).length,
        start_title: match.start_title,
        target_title: match.target_title,
      };
    });
}

function profile_view(db: mock_db, user_id: string, nickname: string): arena_profile {
  const arena = arena_of(db);
  const rating = rating_of(arena, user_id);
  return {
    nickname,
    rank: rank_view_of(arena, user_id, rating),
    games: rating.games,
    wins: rating.wins,
    losses: rating.losses,
    draws: rating.draws,
    win_rate: rating.games ? rating.wins / rating.games : 0,
    best_display_rating: Math.max(rating.best, display_rating_of(rating.rating, rating.rd)),
    recent: history_of(db, user_id, 50).filter((row) => row.rated !== false).slice(0, 10).map((row) => row.result),
  };
}

function queue_view(db: mock_db, user_id: string, now: number) {
  const arena = arena_of(db);
  const active = active_match_of(db, user_id, now);
  if (active) return { status: 'matched' as const, bot_offer: false, players_searching: 0, match_id: active.id };
  const entry = arena.queue[user_id];
  if (!entry) return { status: 'idle' as const, bot_offer: false, players_searching: 0 };
  const waited = now - Date.parse(entry.joined_at);
  if (waited >= pair_after_ms) {
    const match = create_match(db, user_id, 'human', entry.theme, now);
    return { status: 'matched' as const, bot_offer: false, players_searching: 0, match_id: match.id };
  }
  return {
    status: 'searching' as const,
    joined_at: entry.joined_at,
    waited_s: Math.floor(waited / 1000),
    bot_offer: waited >= bot_offer_ms,
    players_searching: 1 + (Math.floor(now / 7000) % 3),
  };
}

/** The handlers read articles first, then re-read what the game window may have written (moves) before mutating. */
function refresh(db: mock_db): void {
  const fresh = load_db() as mock_db & { arena?: mock_arena_state };
  if (fresh.attempts.length >= db.attempts.length) db.attempts = fresh.attempts;
  if (fresh.challenges.length >= db.challenges.length) db.challenges = fresh.challenges;
  if (fresh.arena) (db as mock_db & { arena?: mock_arena_state }).arena = fresh.arena;
}

function viewer(db: mock_db, request: transport_request) {
  return user_for(db, request.token);
}

async function summaries(match: { start_title: string; target_title: string }): Promise<[article_summary, article_summary]> {
  const [start, target] = await Promise.all([load_article(match.start_title), load_article(match.target_title)]);
  return [start.summary, target.summary];
}

export const arena_routes: [string, RegExp, mock_handler][] = [
  ['POST', /^\/arena\/queue$/, (request, _url, _match, db) => {
    const user = viewer(db, request);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    const arena = arena_of(db);
    const now = Date.now();
    if (!active_match_of(db, user.user_id, now)) {
      const theme = (request.body as { theme?: string | null } | undefined)?.theme ?? null;
      arena.queue[user.user_id] = { theme, joined_at: arena.queue[user.user_id]?.joined_at ?? new Date(now).toISOString() };
    }
    return reply(200, queue_view(db, user.user_id, now));
  }],
  ['GET', /^\/arena\/queue$/, (request, _url, _match, db) => {
    const user = viewer(db, request);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    return reply(200, queue_view(db, user.user_id, Date.now()));
  }],
  ['DELETE', /^\/arena\/queue$/, (request, _url, _match, db) => {
    const user = viewer(db, request);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    delete arena_of(db).queue[user.user_id];
    return reply(204, null);
  }],
  ['POST', /^\/arena\/queue\/bot$/, async (request, _url, _match, db) => {
    const user = viewer(db, request);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    const [start, target] = await summaries({ start_title: 'Minecraft', target_title: 'Stockholm' });
    refresh(db);
    const now = Date.now();
    const theme = (request.body as { theme?: string | null } | undefined)?.theme ?? null;
    const match = active_match_of(db, user.user_id, now) ?? create_match(db, user.user_id, 'bot', theme, now);
    arena_of(db).seen[user.user_id] = now;
    return reply(201, match_view(db, match, user.user_id, start, target, now));
  }],
  ['GET', /^\/arena\/matches\/([^/]+)$/, async (request, _url, route, db) => {
    const user = viewer(db, request);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    const found = arena_of(db).matches.find((item) => item.id === route[1]);
    if (!found) return fail(404, 'not_found', 'Match not found.');
    const [start, target] = await summaries(found);
    refresh(db);
    const match = arena_of(db).matches.find((item) => item.id === route[1])!;
    const now = Date.now();
    if (match.players.some((player) => player.user_id === user.user_id)) arena_of(db).seen[user.user_id] = now;
    resolve_match(db, match, now);
    return reply(200, match_view(db, match, user.user_id, start, target, now));
  }],
  ['POST', /^\/arena\/matches\/([^/]+)\/forfeit$/, async (request, _url, route, db) => {
    const user = viewer(db, request);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    const found = arena_of(db).matches.find((item) => item.id === route[1]);
    if (!found) return fail(404, 'not_found', 'Match not found.');
    const [start, target] = await summaries(found);
    refresh(db);
    const match = arena_of(db).matches.find((item) => item.id === route[1])!;
    const now = Date.now();
    const me = match.players.find((player) => player.user_id === user.user_id);
    if (!me) return fail(403, 'forbidden', 'You are not in this match.');
    resolve_match(db, match, now);
    if (match.status !== 'finished') {
      me.forfeited_at_ms = Math.max(0, now - Date.parse(match.starts_at));
      if (match.status === 'countdown') me.forfeited_at_ms = 0;
      match.status = 'live';
      resolve_match(db, match, Math.max(now, Date.parse(match.starts_at)));
    }
    return reply(200, match_view(db, match, user.user_id, start, target, now));
  }],
  ['GET', /^\/arena\/matches\/([^/]+)\/replay$/, async (_request, _url, route, db) => {
    const match = arena_of(db).matches.find((item) => item.id === route[1]);
    if (!match) return fail(404, 'not_found', 'Match not found.');
    if (match.status !== 'finished') return fail(409, 'conflict', 'The match is still running.');
    const [start, target] = await summaries(match);
    const replay: arena_replay = {
      match_id: match.id,
      kind: match.kind,
      start,
      target,
      starts_at: match.starts_at,
      players: match.players.map((player) => {
        const identity = identity_of(db, player);
        return {
          slot: player.slot,
          kind: player.kind,
          nickname: identity.nickname,
          display_name: identity.display_name,
          avatar_url: identity.avatar_url,
          result: player.result ?? null,
          moves: (player.final_moves ?? []).map((move, index) => ({
            seq: index + 1,
            from_title: move.from_title,
            to_title: move.to_title,
            offset_ms: Math.max(0, move.at_ms),
            ...(player.kind === 'bot' && move.reason ? { reason: move.reason } : {}),
          })),
        };
      }),
    };
    return reply(200, replay);
  }],
  ['GET', /^\/arena\/me$/, (request, _url, _match, db) => {
    const user = viewer(db, request);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    seed_history(db, user.user_id);
    return reply(200, profile_view(db, user.user_id, user.nickname));
  }],
  ['GET', /^\/arena\/players\/([^/]+)$/, (_request, _url, route, db) => {
    const nickname = decodeURIComponent(route[1] ?? '');
    const user_id = user_id_by_nickname(db, nickname);
    if (!user_id) return fail(404, 'not_found', 'Player not found.');
    seed_history(db, user_id);
    return reply(200, profile_view(db, user_id, profile_by_user(db, user_id)?.nickname ?? nickname));
  }],
  ['GET', /^\/arena\/leaderboard$/, (_request, url, _match, db) => {
    const arena = arena_of(db);
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const items: arena_leaderboard_row[] = leaderboard_ids(arena)
      .slice(0, limit)
      .map((user_id, index) => {
        const rating = rating_of(arena, user_id);
        const row = profile_by_user(db, user_id);
        const nickname = row?.nickname ?? db.users.find((user) => user.user_id === user_id)?.nickname ?? user_id;
        return {
          position: index + 1,
          nickname,
          display_name: row?.display_name || nickname,
          avatar_url: row?.avatar_url ?? null,
          accent: row?.accent_color ?? null,
          country: row?.country_code ?? null,
          rank: rank_view_of(arena, user_id, rating),
          games: rating.games,
          wins: rating.wins,
        };
      });
    return reply(200, { items });
  }],
  ['GET', /^\/arena\/history$/, (request, url, _match, db) => {
    const nickname = url.searchParams.get('nickname');
    const user_id = nickname ? user_id_by_nickname(db, nickname) : (viewer(db, request)?.user_id ?? null);
    if (!user_id) return reply(200, { items: [] });
    seed_history(db, user_id);
    return reply(200, { items: history_of(db, user_id, Number(url.searchParams.get('limit') ?? 20)) });
  }],
];
