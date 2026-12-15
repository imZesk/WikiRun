import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { clock } from '../common/clock.js';
import { normalize_title, same_title } from '../common/wiki_title.js';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import { bot_think_ms } from './arena_rules.js';
import { arena_service } from './arena_service.js';
import { arena_store, type match_row } from './arena_store.js';

const RETRY_MS = 3000;
const RESUME_SWEEP_MS = 10_000;

/**
 * Plays WikiBot: one timer per open bot match. Each turn waits a skill-scaled think time (first click after starts_at),
 * asks knowledge_service for a link (DeepSeek with algorithmic fallback), validates it with the same validate_link
 * used for human moves and records it in arena_bot_move. Nothing lives only in memory: on start-up (and every 10 s)
 * open bot matches without a timer are picked up again from the database, so a restart resumes every match.
 */
@Injectable()
export class arena_bot_runner implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('arena_bot_runner');
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly busy = new Set<string>();
  private sweep: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    private readonly store: arena_store,
    private readonly arena: arena_service,
    private readonly knowledge: knowledge_client,
    private readonly time: clock,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {
    this.arena.set_bot_listener(this);
  }

  onApplicationBootstrap(): void {
    if (!this.config.arena_loop_enabled) return;
    void this.resume();
    this.sweep = setInterval(() => void this.resume(), RESUME_SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.sweep) clearInterval(this.sweep);
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private think_ms(match: match_row): number {
    return bot_think_ms(match.bot_skill ?? 0.5, Math.random, this.config.arena_bot_think_scale);
  }

  /** New bot match: first click one think time after the countdown. */
  schedule_match(match: match_row): void {
    if (!this.config.arena_loop_enabled) return;
    const at = match.starts_at.getTime() + this.think_ms(match);
    this.schedule(match.match_id, at - this.time.now().getTime());
  }

  async resume(): Promise<void> {
    try {
      const open = (await this.store.list_open_matches()).filter((m) => m.kind === 'bot');
      for (const match of open) {
        if (this.timers.has(match.match_id) || this.busy.has(match.match_id)) continue;
        const from = Math.max(match.starts_at.getTime(), this.time.now().getTime());
        this.schedule(match.match_id, from + this.think_ms(match) - this.time.now().getTime());
        this.logger.log({ message: 'bot match resumed', match_id: match.match_id });
      }
    } catch (err) {
      this.logger.warn({ message: 'bot resume failed', error: String((err as Error)?.message ?? err) });
    }
  }

  private schedule(match_id: string, delay_ms: number): void {
    if (this.stopped) return;
    const existing = this.timers.get(match_id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.timers.delete(match_id);
      void this.turn(match_id);
    }, Math.max(0, delay_ms));
    timer.unref?.();
    this.timers.set(match_id, timer);
  }

  /** One WikiBot click. Public for tests. */
  async turn(match_id: string): Promise<'moved' | 'arrived' | 'stopped' | 'waiting' | 'retry'> {
    if (this.busy.has(match_id)) return 'waiting';
    this.busy.add(match_id);
    try {
      let match = await this.store.find_match(match_id);
      if (!match || match.kind !== 'bot') return 'stopped';
      match = await this.arena.advance(match);
      if (match.status === 'finished') return 'stopped';
      const now = this.time.now();
      if (now.getTime() < match.starts_at.getTime()) {
        this.schedule(match_id, match.starts_at.getTime() - now.getTime() + this.think_ms(match));
        return 'waiting';
      }
      const turn_started = this.time.now().getTime();
      const outcome = await this.click(match);
      // the LLM call is part of "thinking": the next click comes one think time after this turn started
      const spent = this.time.now().getTime() - turn_started;
      if (outcome !== 'arrived') {
        this.schedule(match_id, outcome === 'retry' ? RETRY_MS * Math.max(0.3, this.config.arena_bot_think_scale) : Math.max(500, this.think_ms(match) - spent));
      }
      return outcome;
    } catch (err) {
      this.logger.warn({ message: 'bot turn failed', match_id, error: String((err as Error)?.message ?? err) });
      this.schedule(match_id, RETRY_MS);
      return 'retry';
    } finally {
      this.busy.delete(match_id);
    }
  }

  private async click(match: match_row): Promise<'moved' | 'arrived' | 'retry'> {
    const players = await this.store.find_players(match.match_id);
    const bot = players.find((p) => p.kind === 'bot');
    if (!bot) return 'retry';
    const moves = await this.store.bot_moves(match.match_id);
    const visited = [match.start_title, ...moves.map((m) => m.to_title)];
    const target = await this.knowledge.get_summary_or_fallback(match.target_title);
    const choice = await this.knowledge.arena_bot_move({
      current_title: bot.current_title,
      target_title: match.target_title,
      target_description: target.description ?? null,
      visited,
      skill: match.bot_skill ?? 0.5,
      utc_date: match.pin_date,
    });
    // same rule as human moves: the link must be in the pinned article
    const validation = await this.knowledge.validate_link(bot.current_title, choice.choice, match.pin_date);
    if (!validation.valid) {
      this.logger.warn({ message: 'bot chose an invalid link', match_id: match.match_id, choice: choice.choice, reason: validation.reason });
      return 'retry';
    }
    const canonical = normalize_title(validation.canonical_title || choice.choice);
    const arrived = same_title(canonical, match.target_title);
    const now = this.time.now();
    const seq = bot.clicks + 1;
    const applied = await this.store.with_transaction(async (tx) => {
      const locked = await tx.lock_match(match.match_id);
      if (!locked || locked.status === 'finished') return false;
      const current = (await tx.players(match.match_id)).find((p) => p.slot === bot.slot);
      if (!current || current.clicks !== bot.clicks) return false;
      await tx.insert_bot_move({
        match_id: match.match_id,
        seq,
        from_title: bot.current_title,
        to_title: canonical,
        to_display_title: validation.display_title || canonical,
        reason: choice.reason || '',
        source: choice.source,
        accepted_at: now,
      });
      await tx.update_progress(match.match_id, bot.slot, {
        clicks: seq,
        current_title: canonical,
        // the previous article's proximity no longer applies until update_proximity measures the new one
        proximity: arrived ? 'arrived' : 'far',
        arrived_at: arrived ? now : null,
      });
      return true;
    });
    if (!applied) return 'retry';
    this.logger.log({ message: 'bot moved', match_id: match.match_id, seq, to_title: canonical, source: choice.source });
    if (arrived) {
      await this.arena.finish(match.match_id, { kind: 'arrived', slot: bot.slot });
      return 'arrived';
    }
    await this.arena.update_proximity(match, bot.slot, seq, canonical);
    return 'moved';
  }
}
