import type { app_config } from '../config/app_config.js';
import { backoff_ms, is_permanent_status, outbox_dispatcher, type fetch_like } from './outbox_dispatcher.js';
import type { outbox_store, pending_outbox_event } from './outbox_store.js';

const CONFIG = {
  social_service_url: 'http://social:8100',
  social_events_timeout_ms: 1000,
  internal_api_token: '',
  outbox_enabled: true,
  outbox_poll_interval_ms: 1000,
  outbox_batch_size: 3,
  outbox_base_backoff_ms: 1000,
  outbox_max_backoff_ms: 300_000,
  outbox_max_permanent_attempts: 10,
} as app_config;

function make_event(seq: number, attempts = 0): pending_outbox_event {
  return {
    event_id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    seq,
    event_type: seq === 1 ? 'user_registered' : 'attempt_finished',
    payload: { n: seq },
    occurred_at: new Date('2026-12-02T10:00:00.000Z'),
    attempts,
  };
}

class fake_outbox_store {
  pending: pending_outbox_event[] = [];
  delivered: string[] = [];
  failed: Array<{ event_id: string; retry_in_ms: number; error: string; dead?: boolean }> = [];
  rescheduled: Array<{ event_ids: string[]; retry_in_ms: number }> = [];
  claimed_limits: number[] = [];
  async claim_due(limit: number) {
    this.claimed_limits.push(limit);
    const taken = this.pending.splice(0, limit);
    return taken;
  }
  async mark_delivered(event_id: string) {
    this.delivered.push(event_id);
  }
  async mark_failed(event_id: string, retry_in_ms: number, error: string, dead = false) {
    this.failed.push({ event_id, retry_in_ms, error, dead });
  }
  async reschedule(event_ids: string[], retry_in_ms: number) {
    this.rescheduled.push({ event_ids, retry_in_ms });
  }
}

function setup(responder: (body: any, call: number) => number | Error, config: Partial<app_config> = {}) {
  const store = new fake_outbox_store();
  const calls: Array<{ url: string; init: RequestInit; body: any }> = [];
  const fetch_fn: fetch_like = async (url, init) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, init, body });
    const outcome = responder(body, calls.length);
    if (outcome instanceof Error) throw outcome;
    return { status: outcome, text: async () => (outcome >= 400 ? '{"detail":"nope"}' : '{}') };
  };
  const dispatcher = new outbox_dispatcher(store as unknown as outbox_store, { ...CONFIG, ...config }, fetch_fn);
  return { store, calls, dispatcher };
}

describe('outbox_dispatcher', () => {
  it('POSTs each due event to social_service /internal/events in seq order and marks it delivered', async () => {
    const { store, calls, dispatcher } = setup(() => 200);
    store.pending = [make_event(1), make_event(2)];
    await expect(dispatcher.tick()).resolves.toBe(2);
    expect(calls.map((c) => c.url)).toEqual(['http://social:8100/internal/events', 'http://social:8100/internal/events']);
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].body).toEqual({
      event_id: make_event(1).event_id,
      event_type: 'user_registered',
      occurred_at: '2026-12-02T10:00:00.000Z',
      payload: { n: 1 },
    });
    expect((calls[0].init.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect((calls[0].init.headers as Record<string, string>)['x-internal-token']).toBeUndefined();
    expect(store.delivered).toEqual([make_event(1).event_id, make_event(2).event_id]);
  });

  it('keeps claiming while batches are full', async () => {
    const { store, dispatcher } = setup(() => 202);
    store.pending = [1, 2, 3, 4, 5].map((n) => make_event(n));
    await expect(dispatcher.tick()).resolves.toBe(5);
    expect(store.claimed_limits).toEqual([3, 3]);
  });

  it('treats 409 (already processed) as delivered', async () => {
    const { store, dispatcher } = setup(() => 409);
    store.pending = [make_event(1)];
    await dispatcher.tick();
    expect(store.delivered).toHaveLength(1);
  });

  it('on a transient failure backs off and stops the round, rescheduling the rest to keep order', async () => {
    const { store, calls, dispatcher } = setup((_body, call) => (call === 2 ? 503 : 200));
    store.pending = [make_event(1), make_event(2, 3), make_event(3)];
    await expect(dispatcher.tick()).resolves.toBe(1);
    expect(calls).toHaveLength(2);
    expect(store.failed).toHaveLength(1);
    expect(store.failed[0].event_id).toBe(make_event(2).event_id);
    expect(store.failed[0].error).toContain('503');
    // attempts=3 -> ~8 s (+-20 %)
    expect(store.failed[0].retry_in_ms).toBeGreaterThanOrEqual(6400);
    expect(store.failed[0].retry_in_ms).toBeLessThanOrEqual(9600);
    expect(store.rescheduled).toEqual([{ event_ids: [make_event(3).event_id], retry_in_ms: store.failed[0].retry_in_ms }]);
  });

  it('treats network errors and timeouts as transient', async () => {
    const { store, dispatcher } = setup(() => Object.assign(new Error('aborted'), { name: 'TimeoutError' }));
    store.pending = [make_event(1), make_event(2)];
    await dispatcher.tick();
    expect(store.failed[0].error).toBe('social_service unreachable: timeout');
    expect(store.delivered).toHaveLength(0);
    expect(store.rescheduled[0].event_ids).toEqual([make_event(2).event_id]);
  });

  it('on a permanent 4xx keeps going with the next events', async () => {
    const { store, dispatcher } = setup((body) => (body.payload.n === 1 ? 422 : 200));
    store.pending = [make_event(1), make_event(2)];
    await dispatcher.tick();
    expect(store.failed.map((f) => f.event_id)).toEqual([make_event(1).event_id]);
    expect(store.delivered).toEqual([make_event(2).event_id]);
    expect(store.rescheduled).toHaveLength(0);
  });

  it('parks an event as a dead letter after outbox_max_permanent_attempts permanent rejections, never for 5xx', async () => {
    const { store, dispatcher } = setup((body) => (body.payload.n === 1 ? 422 : 503), { outbox_max_permanent_attempts: 3 });
    store.pending = [make_event(1, 1)];
    await dispatcher.tick();
    expect(store.failed[0].dead).toBe(false);
    store.pending = [make_event(1, 2)];
    await dispatcher.tick();
    expect(store.failed[1].dead).toBe(true);
    store.pending = [make_event(2, 50)];
    await dispatcher.tick();
    expect(store.failed[2].dead).toBe(false);
  });

  it('sends X-Internal-Token when INTERNAL_API_TOKEN is set', async () => {
    const { store, calls, dispatcher } = setup(() => 200, { internal_api_token: 's3cret' });
    store.pending = [make_event(1)];
    await dispatcher.tick();
    expect((calls[0].init.headers as Record<string, string>)['x-internal-token']).toBe('s3cret');
  });

  it('computes capped exponential backoff with jitter', () => {
    expect(backoff_ms(0, 1000, 300_000, () => 0.5)).toBe(1000);
    expect(backoff_ms(1, 1000, 300_000, () => 0.5)).toBe(2000);
    expect(backoff_ms(4, 1000, 300_000, () => 0.5)).toBe(16_000);
    expect(backoff_ms(40, 1000, 300_000, () => 1)).toBe(300_000);
    expect(backoff_ms(0, 1000, 300_000, () => 0)).toBe(1000); // never below the base
  });

  it('classifies statuses', () => {
    expect(is_permanent_status(400)).toBe(true);
    expect(is_permanent_status(422)).toBe(true);
    expect(is_permanent_status(408)).toBe(false);
    expect(is_permanent_status(429)).toBe(false);
    expect(is_permanent_status(500)).toBe(false);
  });

  it('nudge() triggers a prompt delivery round once started', async () => {
    const { store, calls, dispatcher } = setup(() => 200, { outbox_poll_interval_ms: 60_000 });
    dispatcher.onApplicationBootstrap();
    store.pending = [make_event(1)];
    dispatcher.nudge();
    for (let i = 0; i < 50 && store.delivered.length === 0; i += 1) await new Promise((r) => setTimeout(r, 5));
    expect(calls).toHaveLength(1);
    expect(store.delivered).toHaveLength(1);
    await dispatcher.onModuleDestroy();
  });
});
