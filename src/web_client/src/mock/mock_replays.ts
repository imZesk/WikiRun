// Mock of the public replay endpoints (GET /replays/:attempt_id and /replays/:attempt_id/article),
// for real mock attempts and for the seeded players. Same spoiler rule as game_service.
import type { replay, title_ref } from '../api/api_types';
import { normalise_title } from '../shared/format_utils';
import { load_article } from './mock_articles';
import { today_utc, type mock_db } from './mock_db';
import { challenge_of, expire_if_needed, fail, reply, user_for, type mock_handler } from './mock_server';
import { seeded_replay_of } from './mock_social';
import { theme_label_of } from '../shared/themes';

const spoiler_message_of = (theme: string | undefined): string =>
  !theme || theme === 'general' ? "Finish today's daily to watch today's replays" : `Finish today's ${theme_label_of(theme).toLowerCase()} daily to watch its replays`;

async function ref(title: string): Promise<title_ref> {
  const article = await load_article(title);
  return { title: article.title, display_title: article.display_title };
}

/** Offsets for clicks without timestamps: spread over the race, the last one at the end of a win. */
function spread_offsets(count: number, elapsed_ms: number, won: boolean, seed: string): number[] {
  const span = won ? elapsed_ms : Math.max(1, elapsed_ms * 0.7);
  return Array.from({ length: count }, (_unused, index) => {
    const jitter = ((seed.charCodeAt(index % seed.length) || 7) % 7) / 20;
    const share = won && index === count - 1 ? 1 : (index + 0.6 + jitter) / (count + (won ? 0 : 0.5));
    return Math.round(Math.min(span, share * span));
  });
}

interface replay_lookup {
  data: replay;
  route_titles: string[];
}

async function find_replay(db: mock_db, attempt_id: string, token: string | null): Promise<replay_lookup | { status: number; error: string; message: string }> {
  const viewer = user_for(db, token);
  const today = today_utc();
  const attempt = db.attempts.find((item) => item.attempt_id === attempt_id);
  if (attempt) {
    expire_if_needed(attempt);
    if (attempt.status === 'active') return { status: 404, error: 'not_found', message: 'replay not found (the race is still running)' };
    const challenge = challenge_of(db, attempt);
    if (attempt.mode === 'daily' && challenge.utc_date === today && viewer?.user_id !== attempt.user_id) {
      const own = viewer ? db.attempts.find((item) => item.user_id === viewer.user_id && item.challenge_id === challenge.challenge_id) : undefined;
      if (own) expire_if_needed(own);
      if (!own || own.status === 'active') return { status: 403, error: 'forbidden', message: spoiler_message_of(challenge.theme) };
    }
    const started = Date.parse(attempt.started_at);
    const elapsed_ms = attempt.elapsed_ms ?? 0;
    const fallback = spread_offsets(attempt.moves.length, elapsed_ms, attempt.status === 'won', attempt.attempt_id);
    const nickname = db.users.find((user) => user.user_id === attempt.user_id)?.nickname ?? db.profiles[attempt.user_id]?.nickname ?? 'unknown';
    const steps = await Promise.all(
      attempt.moves.map(async (move, index) => ({
        sequence: index + 1,
        from_title: move.from_title,
        to_title: move.to_title,
        display_title: (await ref(move.to_title)).display_title,
        offset_ms: move.accepted_at ? Math.max(0, Date.parse(move.accepted_at) - started) : (fallback[index] ?? 0),
      })),
    );
    return {
      route_titles: [challenge.start_title, ...attempt.moves.map((move) => move.to_title)],
      data: {
        attempt_id,
        mode: attempt.mode,
        theme: challenge.theme ?? 'general',
        theme_label: theme_label_of(challenge.theme),
        status: attempt.status,
        score: attempt.score ?? 0,
        hops: attempt.hops,
        elapsed_ms,
        utc_date: challenge.utc_date ?? attempt.started_at.slice(0, 10),
        started_at: attempt.started_at,
        finished_at: attempt.finished_at,
        player: { user_id: attempt.user_id, nickname },
        challenge: { challenge_id: challenge.challenge_id, start: await ref(challenge.start_title), target: await ref(challenge.target_title) },
        steps,
        shortest_route: await Promise.all(challenge.shortest_path.map(ref)),
        shortest_hops: challenge.shortest_path.length - 1,
      },
    };
  }

  const seeded = seeded_replay_of(db, attempt_id);
  if (!seeded) return { status: 404, error: 'not_found', message: 'replay not found' };
  if (seeded.utc_date === today && viewer?.user_id !== seeded.user_id) {
    const daily = db.challenges.find((item) => item.mode === 'daily' && item.utc_date === today && (item.theme ?? 'general') === 'general');
    const own = viewer && daily ? db.attempts.find((item) => item.user_id === viewer.user_id && item.challenge_id === daily.challenge_id) : undefined;
    if (own) expire_if_needed(own);
    if (!own || own.status === 'active') return { status: 403, error: 'forbidden', message: spoiler_message_of('general') };
  }
  const clicks = seeded.route.slice(1);
  const offsets = spread_offsets(clicks.length, seeded.elapsed_ms, seeded.status === 'won', attempt_id);
  const started_at = `${seeded.utc_date}T09:00:00.000Z`;
  return {
    route_titles: seeded.route,
    data: {
      attempt_id,
      mode: seeded.mode,
      theme: 'general',
      theme_label: 'General',
      status: seeded.status,
      score: seeded.score,
      hops: clicks.length,
      elapsed_ms: seeded.elapsed_ms,
      utc_date: seeded.utc_date,
      started_at,
      finished_at: new Date(Date.parse(started_at) + seeded.elapsed_ms).toISOString(),
      player: { user_id: seeded.user_id, nickname: seeded.nickname },
      challenge: { challenge_id: `seed-${seeded.utc_date}`, start: await ref(seeded.start), target: await ref(seeded.target) },
      steps: await Promise.all(
        clicks.map(async (title, index) => ({
          sequence: index + 1,
          from_title: seeded.route[index] ?? seeded.start,
          to_title: title,
          display_title: (await ref(title)).display_title,
          offset_ms: offsets[index] ?? 0,
        })),
      ),
      shortest_route: [await ref(seeded.start), await ref(seeded.target)],
      shortest_hops: 2,
    },
  };
}

const is_lookup = (value: unknown): value is replay_lookup => typeof value === 'object' && value !== null && 'data' in value;

export const replay_routes: [string, RegExp, mock_handler][] = [
  ['GET', /^\/replays\/([^/]+)$/, async (request, _url, match, db) => {
    const found = await find_replay(db, decodeURIComponent(match[1] ?? ''), request.token);
    return is_lookup(found) ? reply(200, found.data) : fail(found.status, found.error, found.message);
  }],
  ['GET', /^\/replays\/([^/]+)\/article$/, async (request, url, match, db) => {
    const found = await find_replay(db, decodeURIComponent(match[1] ?? ''), request.token);
    if (!is_lookup(found)) return fail(found.status, found.error, found.message);
    const wanted = normalise_title(url.searchParams.get('title') ?? '');
    const title = found.route_titles.find((candidate) => wanted !== '' && normalise_title(candidate) === wanted);
    if (!title) return fail(404, 'not_found', `"${wanted}" is not part of this replay`);
    const article = await load_article(title);
    await new Promise((resolve) => setTimeout(resolve, 80));
    return reply(200, {
      title: article.title, display_title: article.display_title, revision_id: article.revision_id,
      html: article.html, source_url: article.source_url, license: article.license,
    });
  }],
];
