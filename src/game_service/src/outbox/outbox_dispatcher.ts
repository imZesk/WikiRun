import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { outbox_store, type pending_outbox_event } from './outbox_store.js';

export type fetch_like = (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>;
export const OUTBOX_FETCH = 'OUTBOX_FETCH';

const MAX_ROUNDS_PER_TICK = 20;

/** Exponential backoff with +-20 % jitter, capped. `attempts` = deliveries already tried before this failure. */
export function backoff_ms(attempts: number, base_ms: number, max_ms: number, random: () => number = Math.random): number {
  const exp = Math.min(max_ms, base_ms * 2 ** Math.min(attempts, 30));
  const jitter = 0.8 + random() * 0.4;
  return Math.max(base_ms, Math.min(max_ms, Math.round(exp * jitter)));
}

/** 4xx other than 408/429 means social_service rejected this one event: keep going with the next ones. */
export function is_permanent_status(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

/**
 * Background dispatcher of the transactional outbox: polls due events in seq order and
 * POSTs each to social_service /internal/events. Delivery is at-least-once; social_service
 * de-duplicates by event_id. On a transient failure (network, timeout, 5xx, 408, 429) the
 * event is rescheduled with exponential backoff and the round stops, preserving order.
 */
@Injectable()
export class outbox_dispatcher implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('outbox_dispatcher');
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private stopped = false;
  private wake_requested = false;

  constructor(
    private readonly store: outbox_store,
    @Inject(APP_CONFIG) private readonly config: app_config,
    @Inject(OUTBOX_FETCH) private readonly fetch_fn: fetch_like,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.outbox_enabled) {
      this.logger.warn({ message: 'outbox dispatcher disabled (OUTBOX_ENABLED=false)' });
      return;
    }
    this.logger.log({ message: 'outbox dispatcher started', social_service_url: this.config.social_service_url });
    this.schedule(this.config.outbox_poll_interval_ms);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running;
  }

  /** Asks for a delivery round as soon as possible (called after a commit that wrote events). */
  nudge(): void {
    if (this.stopped || !this.config.outbox_enabled) return;
    if (this.running) {
      this.wake_requested = true;
      return;
    }
    this.schedule(0);
  }

  private schedule(delay_ms: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run_tick();
    }, delay_ms);
    this.timer.unref?.();
  }

  private async run_tick(): Promise<void> {
    if (this.running) return;
    this.running = this.tick()
      .then(() => undefined)
      .catch((err) => this.logger.error({ message: 'outbox tick failed', error: String((err as Error)?.message ?? err) }))
      .finally(() => {
        this.running = null;
        const again = this.wake_requested;
        this.wake_requested = false;
        this.schedule(again ? 0 : this.config.outbox_poll_interval_ms);
      });
    await this.running;
  }

  /** One delivery pass; returns how many events were delivered. Public for tests. */
  async tick(): Promise<number> {
    let delivered = 0;
    const lease_ms = this.config.social_events_timeout_ms * 2 + 10_000;
    for (let round = 0; round < MAX_ROUNDS_PER_TICK && !this.stopped; round += 1) {
      const batch = await this.store.claim_due(this.config.outbox_batch_size, lease_ms);
      if (batch.length === 0) break;
      let halted = false;
      for (let i = 0; i < batch.length; i += 1) {
        const event = batch[i];
        const outcome = await this.deliver(event);
        if (outcome === 'delivered') {
          await this.store.mark_delivered(event.event_id);
          delivered += 1;
          continue;
        }
        const retry_in = backoff_ms(event.attempts, this.config.outbox_base_backoff_ms, this.config.outbox_max_backoff_ms);
        // social_service keeps rejecting this one event (bad payload): park it as a dead letter (kept for inspection)
        const dead = outcome.permanent && event.attempts + 1 >= (this.config.outbox_max_permanent_attempts ?? 10);
        await this.store.mark_failed(event.event_id, retry_in, outcome.error, dead);
        this.logger.warn({
          message: dead ? 'outbox event parked as dead letter' : 'outbox delivery failed',
          dead_letter: dead,
          event_id: event.event_id,
          event_type: event.event_type,
          attempts: event.attempts + 1,
          retry_in_ms: retry_in,
          error: outcome.error,
        });
        if (!outcome.permanent) {
          // social_service is down or overloaded: release the rest of the batch, keep order
          const rest = batch.slice(i + 1).map((e) => e.event_id);
          if (rest.length > 0) await this.store.reschedule(rest, retry_in);
          halted = true;
          break;
        }
      }
      if (halted || batch.length < this.config.outbox_batch_size) break;
    }
    if (delivered > 0) this.logger.log({ message: 'outbox events delivered', count: delivered });
    return delivered;
  }

  private async deliver(event: pending_outbox_event): Promise<'delivered' | { error: string; permanent: boolean }> {
    const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
    if (this.config.internal_api_token) headers['x-internal-token'] = this.config.internal_api_token;
    try {
      const res = await this.fetch_fn(`${this.config.social_service_url}/internal/events`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          event_id: event.event_id,
          event_type: event.event_type,
          occurred_at: event.occurred_at.toISOString(),
          payload: event.payload,
        }),
        signal: AbortSignal.timeout(this.config.social_events_timeout_ms),
      });
      // 409 = social_service already processed this event_id
      if ((res.status >= 200 && res.status < 300) || res.status === 409) return 'delivered';
      const body = (await res.text().catch(() => '')).slice(0, 300);
      return { error: `social_service answered ${res.status}${body ? `: ${body}` : ''}`, permanent: is_permanent_status(res.status) };
    } catch (err) {
      const name = (err as { name?: string }).name;
      const reason = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : String((err as Error)?.message ?? err);
      return { error: `social_service unreachable: ${reason}`, permanent: false };
    }
  }
}
