// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api_client, api_error, set_transport, set_unauthorized_handler, type transport_request } from '../src/api/api_client';
import { clear_session, get_token, save_session } from '../src/api/auth_store';

function fake_token(): string {
  const payload = btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '');
  return `e30.${payload}.sig`;
}

describe('api_client', () => {
  afterEach(() => clear_session());

  it('sends moves with the bearer token, request_id and expected_version', async () => {
    save_session(fake_token(), { user_id: 'u1', nickname: 'tester' });
    const seen: transport_request[] = [];
    set_transport(async (request) => {
      seen.push(request);
      return { status: 200, body: { attempt_id: 'a 1', version: 3 } };
    });
    const state = await api_client.submit_move('a 1', { to_title: 'Mojang Studios', request_id: 'r1', expected_version: 2 });
    expect(state.version).toBe(3);
    expect(seen[0]).toMatchObject({
      method: 'POST',
      path: '/attempts/a%201/moves',
      body: { to_title: 'Mojang Studios', request_id: 'r1', expected_version: 2 },
    });
    expect(seen[0]?.token).toBe(get_token());
  });

  it('builds article, abandon and leaderboard paths', async () => {
    save_session(fake_token(), { user_id: 'u1', nickname: 'tester' });
    const paths: string[] = [];
    set_transport(async (request) => {
      paths.push(`${request.method} ${request.path}`);
      return { status: 200, body: {} };
    });
    await api_client.get_article('abc');
    await api_client.abandon_attempt('abc');
    await api_client.get_leaderboard('c1', 5);
    expect(paths).toEqual(['GET /attempts/abc/article', 'POST /attempts/abc/abandon', 'GET /leaderboard?challenge_id=c1&limit=5']);
  });

  it('maps error bodies to api_error with status and message', async () => {
    save_session(fake_token(), { user_id: 'u1', nickname: 'tester' });
    set_transport(async () => ({ status: 422, body: { status_code: 422, error: 'unprocessable_entity', message: 'link not in article' } }));
    await expect(api_client.submit_move('a', { to_title: 'X', request_id: 'r', expected_version: 0 })).rejects.toMatchObject({
      status_code: 422,
      message: 'link not in article',
    });
  });

  it('clears the session and calls the unauthorized handler on 401', async () => {
    save_session(fake_token(), { user_id: 'u1', nickname: 'tester' });
    const handler = vi.fn();
    set_unauthorized_handler(handler);
    set_transport(async () => ({ status: 401, body: { status_code: 401, error: 'unauthorized', message: 'expired' } }));
    await expect(api_client.get_attempt('a')).rejects.toBeInstanceOf(api_error);
    expect(get_token()).toBeNull();
    expect(handler).toHaveBeenCalled();
  });

  it('refuses authenticated calls without a session and reports network failures', async () => {
    const handler = vi.fn();
    set_unauthorized_handler(handler);
    await expect(api_client.create_attempt('daily')).rejects.toMatchObject({ status_code: 401 });
    expect(handler).toHaveBeenCalled();
    set_transport(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(api_client.get_health()).rejects.toMatchObject({ status_code: 0 });
  });
});
