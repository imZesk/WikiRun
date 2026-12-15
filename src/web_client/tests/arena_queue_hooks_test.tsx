// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { set_transport, type transport_request } from '../src/api/api_client';
import { clear_session, save_session } from '../src/api/auth_store';
import { arena_keys, use_arena_invalidate, use_leave_queue_on_exit } from '../src/hooks/use_arena';

function wrapper_for(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('arena queue hooks', () => {
  let seen: transport_request[];
  let client: QueryClient;

  beforeEach(() => {
    const payload = btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '');
    save_session(`e30.${payload}.sig`, { user_id: 'u1', nickname: 'tester' });
    seen = [];
    set_transport(async (request) => {
      seen.push(request);
      return { status: 200, body: null };
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => clear_session());

  it('drops the stale matched queue answer when a match ends', () => {
    client.setQueryData(arena_keys.queue('u1'), { status: 'matched', match_id: 'm1', bot_offer: false, players_searching: 0 });
    const { result } = renderHook(() => use_arena_invalidate(), { wrapper: wrapper_for(client) });
    act(() => result.current());
    expect(client.getQueryData(arena_keys.queue('u1'))).toBeUndefined();
  });

  it('leaves the queue when the searching page unmounts', async () => {
    const { unmount } = renderHook(() => use_leave_queue_on_exit(true), { wrapper: wrapper_for(client) });
    unmount();
    await waitFor(() => expect(seen.some((request) => request.method === 'DELETE' && request.path === '/arena/queue')).toBe(true));
    expect(client.getQueryData(arena_keys.queue('u1'))).toMatchObject({ status: 'idle' });
  });

  it('does not leave when it was not searching', async () => {
    const { unmount } = renderHook(() => use_leave_queue_on_exit(false), { wrapper: wrapper_for(client) });
    unmount();
    await tick();
    expect(seen.filter((request) => request.method === 'DELETE')).toHaveLength(0);
  });

  it('a re-mount in the same tick cancels the deferred leave (StrictMode)', async () => {
    const first = renderHook(() => use_leave_queue_on_exit(true), { wrapper: wrapper_for(client) });
    first.unmount();
    const second = renderHook(() => use_leave_queue_on_exit(true), { wrapper: wrapper_for(client) });
    await tick();
    expect(seen.filter((request) => request.method === 'DELETE')).toHaveLength(0);
    second.unmount();
    await waitFor(() => expect(seen.filter((request) => request.method === 'DELETE')).toHaveLength(1));
  });

  it('leaves on pagehide while searching, once', async () => {
    const { unmount } = renderHook(() => use_leave_queue_on_exit(true), { wrapper: wrapper_for(client) });
    window.dispatchEvent(new Event('pagehide'));
    await waitFor(() => expect(seen.filter((request) => request.method === 'DELETE')).toHaveLength(1));
    unmount();
    await tick();
    expect(seen.filter((request) => request.method === 'DELETE')).toHaveLength(1);
  });
});
