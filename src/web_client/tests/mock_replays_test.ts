// @vitest-environment happy-dom
// The mock layer (VITE_USE_MOCK=true) answers the replay endpoints like game_service, spoiler rule included.
import { beforeEach, describe, expect, it } from 'vitest';
import type { transport_response } from '../src/api/api_client';
import { mock_transport } from '../src/mock/mock_server';

const call = (method: string, path: string, token: string | null = null, body?: unknown): Promise<transport_response> =>
  mock_transport({ method, path, token, body });
const body_of = <type_name>(response: transport_response) => response.body as type_name;

describe('mock replays', () => {
  beforeEach(() => window.localStorage.clear());

  it('serves seeded past dailies publicly, with articles only for route titles', async () => {
    const attempts = body_of<{ items: Array<{ attempt_id: string; utc_date: string; route_titles: string[] | null }> }>(await call('GET', '/profiles/ada_lovelace/attempts'));
    const past = attempts.items.find((item) => item.route_titles !== null);
    expect(past).toBeDefined();
    const response = await call('GET', `/replays/${past!.attempt_id}`);
    expect(response.status).toBe(200);
    const replay = body_of<{ player: { nickname: string }; challenge: { start: { title: string } }; steps: Array<{ to_title: string; offset_ms: number }> }>(response);
    expect(replay.player.nickname).toBe('ada_lovelace');
    expect([replay.challenge.start.title, ...replay.steps.map((step) => step.to_title)]).toEqual(past!.route_titles);
    const offsets = replay.steps.map((step) => step.offset_ms);
    expect(offsets).toEqual([...offsets].sort((left, right) => left - right));
    const first = replay.steps[0]!.to_title;
    expect((await call('GET', `/replays/${past!.attempt_id}/article?title=${encodeURIComponent(first)}`)).status).toBe(200);
    expect((await call('GET', `/replays/${past!.attempt_id}/article?title=Photosynthesis`)).status).toBe(404);
  });

  it("locks today's seeded dailies until the viewer finished their own daily", async () => {
    const finishers = body_of<{ items: Array<{ attempt_id?: string; nickname: string }> }>(await call('GET', '/leaderboards/today_finishers'));
    const seeded = finishers.items.find((item) => item.attempt_id?.endsWith('-today'));
    expect(seeded).toBeDefined();
    expect((await call('GET', `/replays/${seeded!.attempt_id}`)).status).toBe(403);
    const login = body_of<{ access_token: string }>(await call('POST', '/auth/login', null, { nickname: 'marco', password: 'wikirun2026' }));
    expect((await call('GET', `/replays/${seeded!.attempt_id}`, login.access_token)).status).toBe(403);
    const daily = body_of<{ attempt_id: string }>(await call('POST', '/attempts', login.access_token, { mode: 'daily' }));
    expect((await call('GET', `/replays/${daily.attempt_id}`, login.access_token)).status).toBe(404); // still running
    await call('POST', `/attempts/${daily.attempt_id}/abandon`, login.access_token, {});
    expect((await call('GET', `/replays/${seeded!.attempt_id}`, login.access_token)).status).toBe(200);
    const own = await call('GET', `/replays/${daily.attempt_id}`, login.access_token);
    expect(own.status).toBe(200);
    expect(body_of<{ status: string; steps: unknown[] }>(own)).toMatchObject({ status: 'abandoned', steps: [] });
    expect((await call('GET', `/replays/${daily.attempt_id}`)).status).toBe(403);
  });
});
