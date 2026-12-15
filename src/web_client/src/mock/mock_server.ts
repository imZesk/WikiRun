// In-browser mock of the public gateway API (game part, rules_version 2) plus the v3
// social API (mock_social.ts). Enabled only when built/served with VITE_USE_MOCK=true.
import type { attempt_mode, attempt_result, attempt_state, attempt_status, title_ref } from '../api/api_types';
import type { transport_request, transport_response } from '../api/api_client';
import { normalise_title } from '../shared/format_utils';
import { check_location } from '../shared/geo_data';
import { article_links, load_article, resolve_title } from './mock_articles';
import { load_db, random_id, save_db, today_utc, type mock_attempt, type mock_challenge, type mock_db, type mock_user } from './mock_db';
import { replay_routes } from './mock_replays';
import { arena_routes } from './mock_arena';
import { default_theme, is_theme_id, theme_catalog, theme_list, type theme_id } from '../shared/themes';
import { ensure_profile, seed_social, social_routes, seeded_today_finishers } from './mock_social';

const rules_version = 2;
const duration_s = 300;
// Five themed dailies over the four bundled articles (mock mode has no other real pages).
const daily_pairs: Record<theme_id, { start_title: string; target_title: string; shortest_path: string[] }> = {
  general: { start_title: 'Minecraft', target_title: 'Stockholm', shortest_path: ['Minecraft', 'Mojang Studios', 'Stockholm'] },
  video_games: { start_title: 'Markus Persson', target_title: 'Minecraft', shortest_path: ['Markus Persson', 'Minecraft'] },
  pop_culture: { start_title: 'Stockholm', target_title: 'Markus Persson', shortest_path: ['Stockholm', 'Markus Persson'] },
  science_nature: { start_title: 'Minecraft', target_title: 'Markus Persson', shortest_path: ['Minecraft', 'Markus Persson'] },
  history_geography: { start_title: 'Mojang Studios', target_title: 'Stockholm', shortest_path: ['Mojang Studios', 'Stockholm'] },
};

export const theme_of_challenge = (challenge: mock_challenge): theme_id => (is_theme_id(challenge.theme) ? challenge.theme : default_theme);
const theme_fields = (theme: theme_id) => ({ theme, theme_label: theme_catalog[theme].label });
const practice_pairs = [
  { start_title: 'Stockholm', target_title: 'Markus Persson', shortest_path: ['Stockholm', 'Markus Persson'] },
  { start_title: 'Markus Persson', target_title: 'Minecraft', shortest_path: ['Markus Persson', 'Minecraft'] },
];

export const reply = (status: number, body: unknown): transport_response => ({ status, body });
export const fail = (status: number, error: string, message: string): transport_response =>
  reply(status, { status_code: status, error, message });

function base64_url(text: string): string {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function issue_token(db: mock_db, user: mock_user): string {
  const payload = { sub: user.user_id, nickname: user.nickname, exp: Math.floor(Date.now() / 1000) + 86400 };
  const token = `${base64_url(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${base64_url(JSON.stringify(payload))}.mock`;
  db.tokens[token] = user.user_id;
  return token;
}

export function user_for(db: mock_db, token: string | null): mock_user | null {
  if (!token) return null;
  const user_id = db.tokens[token];
  return db.users.find((user) => user.user_id === user_id) ?? null;
}

function make_challenge(db: mock_db, mode: attempt_mode, pair: { start_title: string; target_title: string; shortest_path: string[] }, utc_date: string | null, theme: theme_id = default_theme): mock_challenge {
  const challenge: mock_challenge = { challenge_id: random_id(), utc_date, mode, theme, duration_s, ...pair };
  db.challenges.push(challenge);
  return challenge;
}

function daily_challenge(db: mock_db, theme: theme_id = default_theme): mock_challenge {
  const date = today_utc();
  return (
    db.challenges.find((item) => item.mode === 'daily' && item.utc_date === date && theme_of_challenge(item) === theme) ??
    make_challenge(db, 'daily', daily_pairs[theme], date, theme)
  );
}

function theme_param(raw: string | null | undefined): theme_id | null {
  if (raw === null || raw === undefined || raw === '') return default_theme;
  return is_theme_id(raw) ? raw : null;
}

async function today_shape(db: mock_db, challenge: mock_challenge, user: mock_user | null) {
  const start = await load_article(challenge.start_title);
  const target = await load_article(challenge.target_title);
  const own = user ? db.attempts.find((item) => item.user_id === user.user_id && item.challenge_id === challenge.challenge_id) : undefined;
  if (own) expire_if_needed(own);
  return {
    challenge_id: challenge.challenge_id,
    utc_date: challenge.utc_date,
    ...theme_fields(theme_of_challenge(challenge)),
    start: start.summary,
    target: target.summary,
    duration_s: challenge.duration_s,
    rules_version,
    shortest_hops: challenge.shortest_path.length - 1,
    already_played: Boolean(own),
    attempt_id: own?.attempt_id ?? null,
    own,
  };
}

export function challenge_of(db: mock_db, attempt: mock_attempt): mock_challenge {
  const challenge = db.challenges.find((item) => item.challenge_id === attempt.challenge_id);
  if (!challenge) throw new Error('mock challenge missing');
  return challenge;
}

function finish(attempt: mock_attempt, status: attempt_status, now: number): void {
  attempt.status = status;
  attempt.finished_at = new Date(now).toISOString();
  attempt.elapsed_ms = Math.min(now - Date.parse(attempt.started_at), duration_s * 1000);
  attempt.score = status === 'won' ? Math.max(0, 1000 - 50 * attempt.hops - Math.floor(attempt.elapsed_ms / 1000)) : 0;
}

export function expire_if_needed(attempt: mock_attempt): void {
  if (attempt.status !== 'active') return;
  const now = Date.now();
  if (now >= Date.parse(attempt.started_at) + duration_s * 1000) {
    finish(attempt, 'expired', now);
    attempt.elapsed_ms = duration_s * 1000;
    attempt.version += 1;
  }
}

async function ref(title: string): Promise<title_ref> {
  const article = await load_article(title);
  return { title: article.title, display_title: article.display_title };
}

async function route_of(db: mock_db, attempt: mock_attempt): Promise<title_ref[]> {
  const challenge = challenge_of(db, attempt);
  return Promise.all([challenge.start_title, ...attempt.moves.map((move) => move.to_title)].map(ref));
}

async function state_of(db: mock_db, attempt: mock_attempt): Promise<attempt_state> {
  expire_if_needed(attempt);
  const challenge = challenge_of(db, attempt);
  const target = await load_article(challenge.target_title);
  const current = await load_article(attempt.current_title);
  return {
    attempt_id: attempt.attempt_id,
    mode: attempt.mode,
    ...theme_fields(theme_of_challenge(challenge)),
    status: attempt.status,
    version: attempt.version,
    hops: attempt.hops,
    started_at: attempt.started_at,
    remaining_ms: attempt.status === 'active' ? Math.max(0, Date.parse(attempt.started_at) + duration_s * 1000 - Date.now()) : 0,
    score: attempt.score,
    challenge: {
      challenge_id: challenge.challenge_id,
      start: await ref(challenge.start_title),
      target: target.summary,
      duration_s: challenge.duration_s,
    },
    current: { title: current.title, display_title: current.display_title, revision_id: current.revision_id },
    route: await route_of(db, attempt),
  };
}

export type mock_handler = (
  request: transport_request,
  url: URL,
  match: RegExpMatchArray,
  db: mock_db,
) => Promise<transport_response> | transport_response;

function owned_attempt(db: mock_db, request: transport_request, attempt_id: string | undefined): mock_attempt | transport_response {
  const user = user_for(db, request.token);
  if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
  const attempt = db.attempts.find((item) => item.attempt_id === attempt_id);
  if (!attempt || attempt.user_id !== user.user_id) return fail(404, 'not_found', 'Attempt not found.');
  return attempt;
}

const is_response = (value: unknown): value is transport_response =>
  typeof value === 'object' && value !== null && 'status' in value && 'body' in value && !('attempt_id' in value);

const game_routes: [string, RegExp, mock_handler][] = [
  ['POST', /^\/auth\/register$/, (request, _url, _match, db) => {
    const body = request.body as { nickname?: string; password?: string; country_code?: string; region_code?: string | null };
    if (!body?.nickname || !/^[a-z0-9_]{3,20}$/.test(body.nickname) || !body.password || body.password.length < 8) {
      return fail(400, 'bad_request', 'nickname must match [a-z0-9_]{3,20} and password must have 8+ characters');
    }
    const location = check_location({ country_code: body.country_code, region_code: body.region_code });
    if (location.errors.country_code || location.errors.region_code) {
      return fail(400, 'bad_request', location.errors.country_code ?? location.errors.region_code ?? 'invalid location');
    }
    if (body.region_code && !location.region_code) return fail(400, 'bad_request', 'region_code must be null unless country_code is ES');
    if (db.users.some((user) => user.nickname === body.nickname) || Object.values(db.profiles).some((row) => row.nickname === body.nickname)) {
      return fail(409, 'conflict', 'Nickname already taken.');
    }
    const user: mock_user = {
      user_id: random_id(), nickname: body.nickname, password: body.password, created_at: new Date().toISOString(),
      country_code: location.country_code ?? 'ES', region_code: location.region_code,
    };
    db.users.push(user);
    ensure_profile(db, user);
    return reply(201, { access_token: issue_token(db, user), token_type: 'Bearer', user: { user_id: user.user_id, nickname: user.nickname } });
  }],
  ['POST', /^\/auth\/login$/, (request, _url, _match, db) => {
    const body = request.body as { nickname?: string; password?: string };
    const user = db.users.find((item) => item.nickname === body?.nickname && item.password === body?.password);
    if (!user) return fail(401, 'unauthorized', 'Invalid nickname or password.');
    return reply(200, { access_token: issue_token(db, user), token_type: 'Bearer', user: { user_id: user.user_id, nickname: user.nickname } });
  }],
  ['GET', /^\/auth\/me$/, (request, _url, _match, db) => {
    const user = user_for(db, request.token);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    return reply(200, { user_id: user.user_id, nickname: user.nickname, created_at: user.created_at, country_code: user.country_code, region_code: user.region_code });
  }],
  ['GET', /^\/themes$/, () => reply(200, { items: theme_list.map((item) => ({ theme: item.id, label: item.label, description: item.description })) })],
  ['GET', /^\/challenges\/today$/, async (request, url, _match, db) => {
    const theme = theme_param(url.searchParams.get('theme'));
    if (!theme) return fail(400, 'bad_request', 'unknown theme');
    const { own: _own, ...shape } = await today_shape(db, daily_challenge(db, theme), user_for(db, request.token));
    return reply(200, shape);
  }],
  ['GET', /^\/challenges\/today\/all$/, async (request, _url, _match, db) => {
    const user = user_for(db, request.token);
    const items = [];
    for (const info of theme_list) {
      const challenge = daily_challenge(db, info.id);
      const { own, ...shape } = await today_shape(db, challenge, user);
      const finishers = db.attempts.filter((item) => item.challenge_id === challenge.challenge_id && item.status !== 'active').length;
      items.push({
        ...shape,
        my_status: own?.status ?? null,
        my_attempt_id: own?.attempt_id ?? null,
        finishers_count: finishers + seeded_today_finishers(db, info.id).length,
      });
    }
    return reply(200, { utc_date: today_utc(), items });
  }],
  ['POST', /^\/attempts$/, async (request, _url, _match, db) => {
    const user = user_for(db, request.token);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    const body = request.body as { mode?: string; theme?: string };
    const mode = body?.mode;
    if (mode !== 'daily' && mode !== 'practice') return fail(400, 'bad_request', 'mode must be daily or practice');
    const theme = theme_param(body.theme);
    if (!theme) return fail(400, 'bad_request', 'unknown theme');
    let challenge: mock_challenge;
    if (mode === 'daily') {
      challenge = daily_challenge(db, theme);
      const existing = db.attempts.find((item) => item.user_id === user.user_id && item.challenge_id === challenge.challenge_id);
      if (existing) return fail(409, 'conflict', `You have already played today’s ${theme_catalog[theme].label.toLowerCase()} race.`);
    } else {
      const pair = practice_pairs[Math.floor(Math.random() * practice_pairs.length)] ?? practice_pairs[0]!;
      challenge = make_challenge(db, 'practice', pair, null, theme);
    }
    const attempt: mock_attempt = {
      attempt_id: random_id(), user_id: user.user_id, challenge_id: challenge.challenge_id, mode,
      current_title: challenge.start_title, status: 'active', started_at: new Date().toISOString(),
      finished_at: null, elapsed_ms: null, hops: 0, score: null, version: 0, hints_used: 0, moves: [],
    };
    db.attempts.push(attempt);
    return reply(201, await state_of(db, attempt));
  }],
  ['GET', /^\/attempts\/([^/]+)$/, async (request, _url, match, db) => {
    const attempt = owned_attempt(db, request, match[1]);
    if (is_response(attempt)) return attempt;
    return reply(200, await state_of(db, attempt));
  }],
  ['GET', /^\/attempts\/([^/]+)\/article$/, async (request, _url, match, db) => {
    const attempt = owned_attempt(db, request, match[1]);
    if (is_response(attempt)) return attempt;
    expire_if_needed(attempt);
    if (attempt.status !== 'active') return fail(410, 'gone', 'This attempt is finished.');
    const article = await load_article(attempt.current_title);
    await new Promise((resolve) => setTimeout(resolve, 120));
    return reply(200, {
      title: article.title, display_title: article.display_title, revision_id: article.revision_id,
      html: article.html, source_url: article.source_url, license: article.license,
    });
  }],
  ['POST', /^\/attempts\/([^/]+)\/moves$/, async (request, _url, match, db) => {
    const attempt = owned_attempt(db, request, match[1]);
    if (is_response(attempt)) return attempt;
    const body = request.body as { to_title?: string; request_id?: string; expected_version?: number };
    if (!body?.to_title || !body.request_id || typeof body.expected_version !== 'number') {
      return fail(400, 'bad_request', 'to_title, request_id and expected_version are required');
    }
    if (attempt.moves.some((move) => move.request_id === body.request_id)) return reply(200, await state_of(db, attempt));
    expire_if_needed(attempt);
    if (attempt.status !== 'active') return fail(410, 'gone', 'This attempt is finished.');
    if (body.expected_version !== attempt.version) return fail(409, 'conflict', 'The attempt changed in the meantime; reload it.');
    const links = await article_links(attempt.current_title);
    if (!links.has(normalise_title(body.to_title))) return fail(422, 'unprocessable_entity', 'That link is not in the current article.');
    const canonical = resolve_title(body.to_title);
    const target_article = await load_article(canonical);
    attempt.moves.push({ request_id: body.request_id, from_title: attempt.current_title, to_title: target_article.title, accepted_at: new Date().toISOString() });
    attempt.current_title = target_article.title;
    attempt.hops += 1;
    attempt.version += 1;
    if (target_article.title === challenge_of(db, attempt).target_title) finish(attempt, 'won', Date.now());
    return reply(200, await state_of(db, attempt));
  }],
  ['POST', /^\/attempts\/([^/]+)\/abandon$/, async (request, _url, match, db) => {
    const attempt = owned_attempt(db, request, match[1]);
    if (is_response(attempt)) return attempt;
    expire_if_needed(attempt);
    if (attempt.status === 'active') {
      finish(attempt, 'abandoned', Date.now());
      attempt.version += 1;
    }
    return reply(200, await state_of(db, attempt));
  }],
  ['GET', /^\/attempts\/([^/]+)\/result$/, async (request, _url, match, db) => {
    const attempt = owned_attempt(db, request, match[1]);
    if (is_response(attempt)) return attempt;
    expire_if_needed(attempt);
    if (attempt.status === 'active') return fail(409, 'conflict', 'The race is still running.');
    const challenge = challenge_of(db, attempt);
    const result: attempt_result = {
      attempt_id: attempt.attempt_id,
      status: attempt.status,
      score: attempt.score ?? 0,
      hops: attempt.hops,
      elapsed_ms: attempt.elapsed_ms ?? 0,
      route: await route_of(db, attempt),
      shortest_route: await Promise.all(challenge.shortest_path.map(ref)),
      shortest_hops: challenge.shortest_path.length - 1,
      mode: attempt.mode,
      utc_date: challenge.utc_date,
      ...theme_fields(theme_of_challenge(challenge)),
    };
    return reply(200, result);
  }],
  ['POST', /^\/attempts\/([^/]+)\/hint$/, async (request, _url, match, db) => {
    const attempt = owned_attempt(db, request, match[1]);
    if (is_response(attempt)) return attempt;
    if (attempt.mode !== 'practice') return fail(403, 'forbidden', 'Hints are only available in practice races.');
    if (attempt.status !== 'active') return fail(410, 'gone', 'This attempt is finished.');
    attempt.hints_used += 1;
    const challenge = challenge_of(db, attempt);
    const index = challenge.shortest_path.indexOf(attempt.current_title);
    const next = index >= 0 ? challenge.shortest_path[index + 1] : undefined;
    return reply(200, {
      hint_text: next
        ? `Think about where ${challenge.target_title} comes up in the life story told here. The early sections are a good place to look.`
        : `Look for a section that talks about places or people connected to ${challenge.target_title}.`,
      source: 'heuristic',
    });
  }],
  ['GET', /^\/leaderboard$/, (_request, url, _match, db) => {
    const challenge_id = url.searchParams.get('challenge_id');
    const theme = theme_param(url.searchParams.get('theme'));
    if (!theme) return fail(400, 'bad_request', 'unknown theme');
    const challenge = challenge_id ? db.challenges.find((item) => item.challenge_id === challenge_id) : daily_challenge(db, theme);
    if (!challenge) return fail(404, 'not_found', 'Challenge not found.');
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const players = db.attempts
      .filter((item) => item.challenge_id === challenge.challenge_id && item.mode === 'daily' && item.status === 'won')
      .map((item) => ({ attempt_id: item.attempt_id, nickname: db.users.find((user) => user.user_id === item.user_id)?.nickname ?? '?', score: item.score ?? 0, hops: item.hops, elapsed_ms: item.elapsed_ms ?? 0 }));
    const rivals = seeded_today_finishers(db, theme_of_challenge(challenge)).filter((item) => item.status === 'won').map((item) => ({ attempt_id: item.attempt_id, nickname: item.nickname, score: item.score ?? 0, hops: item.hops, elapsed_ms: item.elapsed_ms ?? 0 }));
    const items = [...players, ...rivals]
      .sort((left, right) => right.score - left.score || left.elapsed_ms - right.elapsed_ms)
      .slice(0, limit)
      .map((item, index) => ({ rank: index + 1, ...item }));
    return reply(200, { challenge_id: challenge.challenge_id, utc_date: challenge.utc_date, ...theme_fields(theme_of_challenge(challenge)), items });
  }],
  ['GET', /^\/users\/me\/attempts$/, (request, _url, _match, db) => {
    const user = user_for(db, request.token);
    if (!user) return fail(401, 'unauthorized', 'Missing or invalid token.');
    const items = db.attempts
      .filter((item) => item.user_id === user.user_id)
      .map((item) => {
        expire_if_needed(item);
        const challenge = challenge_of(db, item);
        return {
          attempt_id: item.attempt_id, mode: item.mode, ...theme_fields(theme_of_challenge(challenge)), status: item.status, score: item.score, hops: item.hops,
          utc_date: challenge.utc_date, start_title: challenge.start_title, target_title: challenge.target_title, started_at: item.started_at,
        };
      })
      .reverse();
    return reply(200, { items });
  }],
  ['GET', /^\/health$/, () => reply(200, { status: 'ok', mock: true })],
];

/** The demo account of the seeded social data: marco / wikirun2026 (mock mode only). */
function seed_demo_user(db: mock_db): void {
  if (db.users.some((user) => user.nickname === 'marco')) return;
  db.users.push({ user_id: 'seed-marco', nickname: 'marco', password: 'wikirun2026', created_at: '2025-06-01T10:00:00Z', country_code: 'ES', region_code: 'ES-CE' });
}

/** Lets the race view and the result page find the challenge of an attempt in the social layer. */
export function today_daily_challenge(db: mock_db, theme: theme_id = default_theme): mock_challenge {
  return daily_challenge(db, theme);
}

export async function mock_transport(request: transport_request): Promise<transport_response> {
  const url = new URL(request.path, 'http://mock.local');
  await new Promise((resolve) => setTimeout(resolve, 60));
  const db = load_db();
  seed_social(db);
  seed_demo_user(db);
  for (const [method, pattern, route_handler] of [...game_routes, ...replay_routes, ...arena_routes, ...social_routes]) {
    const match = url.pathname.match(pattern);
    if (method === request.method && match) {
      const response = await route_handler(request, url, match, db);
      save_db(db);
      return JSON.parse(JSON.stringify(response)) as transport_response;
    }
  }
  return fail(404, 'not_found', `no mock route for ${request.method} ${url.pathname}`);
}
