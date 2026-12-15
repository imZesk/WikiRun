// @vitest-environment happy-dom
// The mock layer answers the arena endpoints with the spec's shapes, and a WikiBot match plays out.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { transport_response } from '../src/api/api_client';
import type { arena_history_response, arena_leaderboard_response, arena_match_state, arena_profile, arena_queue_state, arena_replay } from '../src/api/arena_types';
import { mock_transport } from '../src/mock/mock_server';
import { bot_rated_per_day } from '../src/shared/arena_state';

const call = (method: string, path: string, token: string | null = null, body?: unknown): Promise<transport_response> =>
  mock_transport({ method, path, token, body });
const body_of = <type_name>(response: transport_response) => response.body as type_name;

async function login(): Promise<string> {
  return body_of<{ access_token: string }>(await call('POST', '/auth/login', null, { nickname: 'marco', password: 'wikirun2026' })).access_token;
}

describe('mock arena', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it('serves a ranked leaderboard, a rank card and a seeded history', async () => {
    const token = await login();
    const board = body_of<arena_leaderboard_response>(await call('GET', '/arena/leaderboard?limit=10'));
    expect(board.items.length).toBeGreaterThan(5);
    expect(board.items[0]!.rank.rank_id).toBe('featured');
    expect(board.items[0]!.rank.featured_position).toBe(1);
    const me = body_of<arena_profile>(await call('GET', '/arena/me', token));
    expect(me.nickname).toBe('marco');
    expect(me.rank.rank_id).toBe('b_class');
    const history = body_of<arena_history_response>(await call('GET', '/arena/history?nickname=marco&limit=20'));
    expect(history.items.length).toBe(6);
    expect(history.items.some((row) => row.opponent.kind === 'bot' && row.opponent.nickname === 'wikibot')).toBe(true);
    const replay = body_of<arena_replay>(await call('GET', `/arena/matches/${history.items[1]!.match_id}/replay`));
    expect(replay.players).toHaveLength(2);
  });

  it('queues, offers WikiBot after 20 s and plays a bot match to the end', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.parse('2026-12-02T10:00:00Z');
    vi.setSystemTime(start);
    const token = await login();
    const joined = body_of<arena_queue_state>(await call('POST', '/arena/queue', token, { theme: null }));
    expect(joined.status).toBe('searching');
    expect(joined.bot_offer).toBe(false);
    vi.setSystemTime(start + 21_000);
    expect(body_of<arena_queue_state>(await call('GET', '/arena/queue', token)).bot_offer).toBe(true);

    const created = await call('POST', '/arena/queue/bot', token, { theme: null });
    expect(created.status).toBe(201);
    const match = body_of<arena_match_state>(created);
    expect(match.kind).toBe('bot');
    expect(match.status).toBe('countdown');
    expect(match.players.find((player) => !player.is_me)?.display_name).toBe('WikiBot');
    expect(match.my_attempt_id).toBeTruthy();
    expect(body_of<arena_queue_state>(await call('GET', '/arena/queue', token)).status).toBe('matched');

    // Live: the player clicks Minecraft -> Mojang Studios -> Stockholm before WikiBot's second click.
    vi.setSystemTime(Date.parse(match.starts_at) + 2_000);
    const live = body_of<arena_match_state>(await call('GET', `/arena/matches/${match.id}`, token));
    expect(live.status).toBe('live');
    expect(live.players.find((player) => player.is_me)?.proximity).toBe('two_clicks');
    const attempt = body_of<{ version: number }>(await call('GET', `/attempts/${match.my_attempt_id}`, token));
    const first = body_of<{ version: number }>(await call('POST', `/attempts/${match.my_attempt_id}/moves`, token, { to_title: 'Mojang Studios', request_id: 'r1', expected_version: attempt.version }));
    vi.setSystemTime(Date.parse(match.starts_at) + 4_000);
    await call('POST', `/attempts/${match.my_attempt_id}/moves`, token, { to_title: 'Stockholm', request_id: 'r2', expected_version: first.version });
    const done = body_of<arena_match_state>(await call('GET', `/arena/matches/${match.id}`, token));
    expect(done.status).toBe('finished');
    expect(done.result?.my_result).toBe('win');
    expect(done.result?.reason).toBe('arrived');
    expect(done.result?.routes.find((route) => route.slot === 0)?.titles).toEqual(['Minecraft', 'Mojang Studios', 'Stockholm']);
    expect(done.result!.my_delta).toBeGreaterThan(0);
    const replay = body_of<arena_replay>(await call('GET', `/arena/matches/${match.id}/replay`, token));
    expect(replay.players.find((player) => player.kind === 'human')?.moves).toHaveLength(2);
  });

  it('a forfeit during the countdown is a no contest: a draw, not rated', async () => {
    const token = await login();
    const before = body_of<arena_profile>(await call('GET', '/arena/me', token));
    const match = body_of<arena_match_state>(await call('POST', '/arena/queue/bot', token, {}));
    expect(match.rated).toBe(true);
    const after = body_of<arena_match_state>(await call('POST', `/arena/matches/${match.id}/forfeit`, token, {}));
    expect(after.status).toBe('finished');
    expect(after.result?.my_result).toBe('draw');
    expect(after.result?.reason).toBe('cancelled');
    expect(after.result?.rated).toBe(false);
    expect(after.result?.my_delta).toBe(0);
    const me = body_of<arena_profile>(await call('GET', '/arena/me', token));
    expect(me.games).toBe(before.games);
    const history = body_of<arena_history_response>(await call('GET', '/arena/history?nickname=marco&limit=1'));
    expect(history.items[0]).toMatchObject({ match_id: match.id, rated: false, reason: 'cancelled' });
  });

  it('forfeits after a click count as a loss', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const token = await login();
    const match = body_of<arena_match_state>(await call('POST', '/arena/queue/bot', token, {}));
    vi.setSystemTime(Date.parse(match.starts_at) + 1_000);
    const attempt = body_of<{ version: number }>(await call('GET', `/attempts/${match.my_attempt_id}`, token));
    await call('POST', `/attempts/${match.my_attempt_id}/moves`, token, { to_title: 'Mojang Studios', request_id: 'f1', expected_version: attempt.version });
    const after = body_of<arena_match_state>(await call('POST', `/arena/matches/${match.id}/forfeit`, token, {}));
    expect(after.result?.my_result).toBe('loss');
    expect(after.result?.reason).toBe('forfeit');
    expect(after.result?.rated).toBe(true);
  });

  it('plays WikiBot unrated past the daily cap (no contests do not count towards it)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2026-12-02T08:00:00Z'));
    const token = await login();
    const cancelled = body_of<arena_match_state>(await call('POST', '/arena/queue/bot', token, {}));
    await call('POST', `/arena/matches/${cancelled.id}/forfeit`, token, {});
    for (let index = 0; index < bot_rated_per_day; index += 1) {
      const match = body_of<arena_match_state>(await call('POST', '/arena/queue/bot', token, {}));
      expect(match.rated).toBe(true);
      vi.setSystemTime(Date.parse(match.starts_at) + 1_000);
      const attempt = body_of<{ version: number }>(await call('GET', `/attempts/${match.my_attempt_id}`, token));
      await call('POST', `/attempts/${match.my_attempt_id}/moves`, token, { to_title: 'Mojang Studios', request_id: `cap${index}`, expected_version: attempt.version });
      const done = body_of<arena_match_state>(await call('POST', `/arena/matches/${match.id}/forfeit`, token, {}));
      expect(done.result?.rated).toBe(true);
    }
    const extra = body_of<arena_match_state>(await call('POST', '/arena/queue/bot', token, {}));
    expect(extra.rated).toBe(false);
    vi.setSystemTime(Date.parse(extra.starts_at) + 1_000);
    const attempt = body_of<{ version: number }>(await call('GET', `/attempts/${extra.my_attempt_id}`, token));
    await call('POST', `/attempts/${extra.my_attempt_id}/moves`, token, { to_title: 'Mojang Studios', request_id: 'cap_extra', expected_version: attempt.version });
    const done = body_of<arena_match_state>(await call('POST', `/arena/matches/${extra.id}/forfeit`, token, {}));
    expect(done.result).toMatchObject({ my_result: 'loss', reason: 'forfeit', rated: false, my_delta: 0 });
  }, 30_000);
});
