import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { attempt_entity } from '../attempts/attempt_entity.js';
import { duel_hooks, type duel_listener } from '../attempts/duel_hooks.js';
import { RULES_VERSION, utc_date_of } from '../attempts/game_rules.js';
import type { auth_user } from '../auth/auth_types.js';
import { clock } from '../common/clock.js';
import { is_foreign_key_violation, is_unique_violation } from '../common/pg_errors.js';
import { normalize_title, same_title } from '../common/wiki_title.js';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import type { knowledge_summary } from '../knowledge/knowledge_types.js';
import { outbox_dispatcher } from '../outbox/outbox_dispatcher.js';
import type { arena_match_finished_payload } from '../outbox/outbox_events.js';
import { DEFAULT_THEME, is_theme } from '../themes/themes.js';
import { arena_cards_client, type player_card } from './arena_cards_client.js';
import {
  BOT_OFFER_AFTER_S,
  BOT_RATED_PER_DAY,
  COUNTDOWN_S,
  FEATURED_TOP,
  FORFEIT_AFTER_S,
  MATCH_DURATION_S,
  PLACEMENT_MATCHES,
  QUEUE_STALE_S,
  START_RATING,
  bot_offset,
  bot_rating,
  bot_skill,
  display_rating,
  find_pairs,
  match_theme,
  rank_view,
  rate_player,
  result_for_slot,
  time_end_winner,
  type arena_rank_view,
  type match_result,
  type result_reason,
} from './arena_rules.js';
import {
  arena_store,
  type arena_tx,
  type duel_attempt_row,
  type match_row,
  type player_row,
  type rating_row,
  type stored_summary,
} from './arena_store.js';

export const BOT_NICKNAME = 'wikibot';
export const BOT_DISPLAY_NAME = 'WikiBot';
export const BOT_AVATAR_URL = '/images/wikibot.svg';

const TICK_MS = 1000;
const RECENT_LIMIT = 10;
/** Match polls never wait longer than this for an article summary that is not cached on the match yet. */
const SUMMARY_WAIT_MS = 1500;
/** Draws from knowledge_service before giving up when every pair it offers is a live daily. */
const PAIR_DRAWS = 3;

/** A pair from knowledge_service, fetched before any queue entry is taken or any row is written. */
interface prepared_match {
  theme: string | null;
  challenge_theme: string;
  pin_date: string;
  start_title: string;
  target_title: string;
  shortest_hops: number | null;
  shortest_path: string[];
  start_summary: stored_summary | null;
  target_summary: stored_summary | null;
}

type finish_cause = { kind: 'arrived'; slot: 0 | 1 } | { kind: 'forfeit'; slot: 0 | 1 } | { kind: 'time' } | { kind: 'heartbeat' };

export interface arena_queue_state {
  status: 'idle' | 'searching' | 'matched';
  joined_at?: string;
  waited_s?: number;
  bot_offer: boolean;
  players_searching: number;
  match_id?: string;
}

export interface arena_player_view {
  slot: 0 | 1;
  kind: 'human' | 'bot';
  nickname: string;
  display_name: string;
  avatar_url: string | null;
  accent: string | null;
  country: string | null;
  rank: arena_rank_view;
  clicks: number;
  proximity: 'far' | 'two_clicks' | 'one_click' | 'arrived';
  arrived_at: string | null;
  is_me: boolean;
}

export interface article_summary_view {
  title: string;
  display_title: string;
  description: string | null;
  extract: string | null;
  thumbnail_url: string | null;
}

export interface arena_match_state {
  id: string;
  kind: 'human' | 'bot';
  status: 'countdown' | 'live' | 'finished';
  theme: string | null;
  server_now: string;
  /** false: no rating change (WikiBot match over the daily cap, or a no-contest match) */
  rated: boolean;
  starts_at: string;
  ends_at: string;
  start: article_summary_view;
  target: article_summary_view;
  shortest_hops: number | null;
  my_attempt_id: string | null;
  players: arena_player_view[];
  result: null | {
    winner_slot: 0 | 1 | null;
    reason: result_reason;
    my_result: match_result;
    my_delta: number;
    rated: boolean;
    my_rank_before: arena_rank_view;
    my_rank_after: arena_rank_view;
    routes: Array<{ slot: number; titles: string[] }>;
  };
}

/** Listener for newly created bot matches (the bot runner). */
export interface bot_match_listener {
  schedule_match(match: match_row): void;
}

/**
 * Arena: matchmaking, match lifecycle (countdown -> live -> finished), Glicko-2 ratings and views.
 * Human players race with a regular attempt of mode 'duel' (moves go through attempts_service, which calls back
 * after_duel_move); WikiBot is driven by arena_bot_runner. A 1 s loop moves matches along the clock, forfeits players
 * whose heartbeat (match polls and moves) stopped for 30 s, and pairs the queue every 2 s. Every read also applies the
 * same transitions lazily, so state is right even without the loop.
 */
@Injectable()
export class arena_service implements duel_listener, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('arena_service');
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  private tick_count = 0;
  private bot_listener: bot_match_listener | null = null;
  /** Heartbeats older than the process start are not held against players (restart or downtime). */
  private readonly boot_time: Date;
  private pairing: Promise<void> | null = null;
  private readonly pending_bot = new Map<string, Promise<string>>();
  private readonly summary_inflight = new Map<string, Promise<stored_summary | null>>();

  constructor(
    private readonly store: arena_store,
    private readonly knowledge: knowledge_client,
    private readonly cards: arena_cards_client,
    private readonly time: clock,
    private readonly outbox: outbox_dispatcher,
    private readonly hooks: duel_hooks,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {
    this.hooks.register(this);
    this.boot_time = this.time.now();
  }

  set_bot_listener(listener: bot_match_listener): void {
    this.bot_listener = listener;
  }

  onApplicationBootstrap(): void {
    if (!this.config.arena_loop_enabled) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      this.tick_count += 1;
      for (const match of await this.store.list_open_matches()) {
        await this.advance(match).catch((err) =>
          this.logger.warn({ message: 'arena advance failed', match_id: match.match_id, error: String((err as Error)?.message ?? err) }),
        );
      }
      // pairing waits on knowledge_service: it runs on its own and never holds up the lifecycle loop
      if (this.tick_count % 2 === 0) void this.run_pairing();
    } catch (err) {
      this.logger.warn({ message: 'arena tick failed', error: String((err as Error)?.message ?? err) });
    } finally {
      this.ticking = false;
    }
  }

  // ---------------------------------------------------------------- queue
  async join_queue(user: auth_user, theme: string | null | undefined): Promise<arena_queue_state> {
    const chosen = theme === undefined || theme === null ? null : this.check_theme(theme);
    const open = await this.store.find_open_match_id(user.user_id);
    if (open) return this.matched_state(open);
    const rating = (await this.store.find_rating(user.user_id))?.rating ?? START_RATING.rating;
    try {
      await this.store.upsert_queue_entry(user.user_id, chosen, rating, this.time.now());
    } catch (err) {
      if (is_foreign_key_violation(err)) throw new UnauthorizedException('account no longer exists, please log in again');
      throw err;
    }
    await this.pair_now();
    return this.queue_state(user);
  }

  async poll_queue(user: auth_user): Promise<arena_queue_state> {
    const open = await this.store.find_open_match_id(user.user_id);
    if (open) return this.matched_state(open);
    const entry = await this.store.find_queue_entry(user.user_id);
    if (entry) {
      await this.store.touch_queue_entry(user.user_id, this.time.now());
      await this.pair_now();
    }
    return this.queue_state(user);
  }

  async leave_queue(user: auth_user): Promise<void> {
    await this.store.delete_queue_entry(user.user_id);
  }

  private async matched_state(match_id: string): Promise<arena_queue_state> {
    return { status: 'matched', bot_offer: false, players_searching: await this.store.count_queue(), match_id };
  }

  private async queue_state(user: auth_user): Promise<arena_queue_state> {
    const open = await this.store.find_open_match_id(user.user_id);
    if (open) return this.matched_state(open);
    const entry = await this.store.find_queue_entry(user.user_id);
    const players_searching = await this.store.count_queue();
    if (!entry) return { status: 'idle', bot_offer: false, players_searching };
    const waited_s = Math.max(0, Math.floor((this.time.now().getTime() - entry.joined_at.getTime()) / 1000));
    return {
      status: 'searching',
      joined_at: entry.joined_at.toISOString(),
      waited_s,
      bot_offer: waited_s >= BOT_OFFER_AFTER_S,
      players_searching,
    };
  }

  /**
   * Queue requests: run a pairing round right away (usually milliseconds, so the second player gets 'matched' in the
   * same response), but never wait behind a round that is already running (it may be waiting on knowledge_service).
   */
  private async pair_now(): Promise<void> {
    if (this.pairing) return;
    await this.run_pairing();
  }

  /** Runs one pairing round unless one is already running in this process (then returns that one). */
  run_pairing(): Promise<void> {
    if (!this.pairing) {
      this.pairing = this.pair_queue()
        .catch((err) => this.logger.warn({ message: 'arena pairing failed', error: String((err as Error)?.message ?? err) }))
        .finally(() => {
          this.pairing = null;
        });
    }
    return this.pairing;
  }

  /**
   * One pairing round. For each pair the knowledge_service pick comes FIRST, while both players are still in the queue
   * (their polls keep answering 'searching'); then one transaction re-checks both entries under lock, takes them and
   * writes the match, so a poll sees either 'searching' or 'matched', never 'idle'. A knowledge outage leaves both
   * players queued for the next round.
   */
  async pair_queue(): Promise<void> {
    const now = this.time.now();
    await this.store.delete_stale_queue_entries(new Date(now.getTime() - QUEUE_STALE_S * 1000));
    const entries = await this.store.list_queue();
    if (entries.length < 2) return;
    for (const [a, b] of find_pairs(entries, now)) {
      const ids = [a.user_id, b.user_id];
      let prepared: prepared_match;
      try {
        prepared = await this.prepare_match(match_theme(a.theme, b.theme));
      } catch (err) {
        this.logger.warn({ message: 'arena pair unavailable, players stay queued', error: String((err as Error)?.message ?? err) });
        continue;
      }
      let match: match_row | null;
      try {
        match = await this.store.with_transaction(async (tx) => {
          await tx.lock_queue();
          // someone who started a WikiBot match meanwhile leaves the queue instead of being paired
          const seated = await tx.seated_users(ids);
          if (seated.length > 0) {
            await tx.delete_queue_entries(seated);
            return null;
          }
          if (!(await tx.take_queue_entries(ids))) return null;
          return this.insert_prepared(tx, prepared, [
            { user_id: a.user_id, kind: 'human' },
            { user_id: b.user_id, kind: 'human' },
          ]);
        });
      } catch (err) {
        // unique violation: one of them got a match in a concurrent transaction; both entries stay as they were
        this.logger.warn({ message: 'arena match creation failed, players stay queued', error: String((err as Error)?.message ?? err) });
        continue;
      }
      if (match) this.after_created(match);
    }
  }

  /**
   * Leaves the queue and starts a WikiBot match. One unfinished match per user: concurrent calls share one creation,
   * and the open-seat key turns any other race (a pairing, another replica) into "return the match that exists".
   * The queue entry is removed in the same transaction that writes the match, so a failure keeps the player queued.
   */
  async start_bot_match(user: auth_user, theme: string | null | undefined): Promise<arena_match_state> {
    const explicit = theme === undefined || theme === null ? null : this.check_theme(theme);
    const open = await this.store.find_open_match_id(user.user_id);
    if (open) return this.get_match(user, open);
    let work = this.pending_bot.get(user.user_id);
    if (!work) {
      work = this.create_bot_match(user, explicit).finally(() => this.pending_bot.delete(user.user_id));
      this.pending_bot.set(user.user_id, work);
    }
    return this.get_match(user, await work);
  }

  private async create_bot_match(user: auth_user, explicit_theme: string | null): Promise<string> {
    const entry = await this.store.find_queue_entry(user.user_id);
    const chosen = explicit_theme ?? entry?.theme ?? null;
    const rating = (await this.store.find_rating(user.user_id))?.rating ?? START_RATING.rating;
    const skill = bot_skill(rating);
    const prepared = await this.prepare_match(chosen);
    let match: match_row;
    try {
      match = await this.store.with_transaction(async (tx) => {
        await tx.delete_queue_entries([user.user_id]);
        return this.insert_prepared(
          tx,
          prepared,
          [
            { user_id: user.user_id, kind: 'human' },
            { user_id: null, kind: 'bot' },
          ],
          { skill, offset: bot_offset(skill) },
        );
      });
    } catch (err) {
      if (is_unique_violation(err)) {
        const existing = await this.store.find_open_match_id(user.user_id);
        if (existing) return existing;
      }
      if (is_foreign_key_violation(err)) throw new UnauthorizedException('account no longer exists, please log in again');
      throw err;
    }
    this.after_created(match);
    return match.match_id;
  }

  private check_theme(theme: string): string {
    if (!is_theme(theme)) throw new BadRequestException(`unknown theme: ${theme}`);
    return theme;
  }

  // ---------------------------------------------------------------- match creation
  /**
   * Everything that needs knowledge_service, done before any row is written: a verified pair that is not a live
   * daily (its route would be a spoiler) and, best effort within a short wait, both article summaries.
   */
  async prepare_match(theme: string | null): Promise<prepared_match> {
    const pin_date = utc_date_of(new Date(this.time.now().getTime() + COUNTDOWN_S * 1000));
    for (let draw = 0; draw < PAIR_DRAWS; draw += 1) {
      const pair = await this.knowledge.arena_pair(theme, pin_date);
      const start_title = normalize_title(pair.start_title);
      const target_title = normalize_title(pair.target_title);
      if (!start_title || !target_title) throw new ServiceUnavailableException('knowledge_service returned an invalid arena pair');
      if (await this.store.is_upcoming_daily_pair(start_title, target_title, utc_date_of(this.time.now()))) {
        this.logger.warn({ message: 'arena pair was a live daily, drawing again', start_title, target_title });
        continue;
      }
      const shortest_path = (Array.isArray(pair.shortest_path) ? pair.shortest_path : []).map((t) => normalize_title(String(t))).filter(Boolean);
      const [start_summary, target_summary] = await Promise.all([
        this.summary_within(start_title, SUMMARY_WAIT_MS),
        this.summary_within(target_title, SUMMARY_WAIT_MS),
      ]);
      return {
        theme,
        challenge_theme: is_theme(pair.theme) ? pair.theme : (theme ?? DEFAULT_THEME),
        pin_date,
        start_title,
        target_title,
        shortest_hops: Number.isInteger(pair.shortest_hops) ? pair.shortest_hops : null,
        shortest_path,
        start_summary,
        target_summary,
      };
    }
    throw new ServiceUnavailableException('no arena race available right now, try again shortly');
  }

  /**
   * Writes a prepared match inside the caller's transaction. The countdown starts now (after the knowledge calls).
   * WikiBot matches beyond BOT_RATED_PER_DAY rated ones today (UTC) are created unrated.
   */
  private async insert_prepared(
    tx: arena_tx,
    prepared: prepared_match,
    players: Array<{ user_id: string | null; kind: 'human' | 'bot' }>,
    bot?: { skill: number; offset: number },
  ): Promise<match_row> {
    const now = this.time.now();
    const starts_at = new Date(now.getTime() + COUNTDOWN_S * 1000);
    const ends_at = new Date(starts_at.getTime() + MATCH_DURATION_S * 1000);
    let rated = true;
    if (bot) {
      const human = players.find((p) => p.user_id)?.user_id as string;
      const day_start = new Date(`${utc_date_of(now)}T00:00:00.000Z`);
      rated = (await tx.count_rated_bot_matches(human, day_start)) < BOT_RATED_PER_DAY;
    }
    const challenge_id = randomUUID();
    const match: match_row = {
      match_id: randomUUID(),
      kind: bot ? 'bot' : 'human',
      theme: prepared.theme,
      challenge_id,
      start_title: prepared.start_title,
      target_title: prepared.target_title,
      start_revision: null,
      target_revision: null,
      shortest_hops: prepared.shortest_hops,
      pin_date: prepared.pin_date,
      status: 'countdown',
      starts_at,
      ends_at,
      finished_at: null,
      winner_slot: null,
      winner_user_id: null,
      result_reason: null,
      bot_skill: bot?.skill ?? null,
      bot_offset: bot?.offset ?? null,
      rated,
      start_summary: prepared.start_summary,
      target_summary: prepared.target_summary,
      created_at: now,
    };
    const seated = players.map((p, index) => ({
      slot: index as 0 | 1,
      user_id: p.user_id,
      kind: p.kind,
      attempt_id: p.kind === 'human' ? randomUUID() : null,
    }));
    const path = prepared.shortest_path;
    await tx.insert_match({
      match,
      challenge: {
        challenge_id,
        theme: prepared.challenge_theme,
        wiki_lang: this.config.wiki_lang,
        start_title: prepared.start_title,
        target_title: prepared.target_title,
        rules_version: RULES_VERSION,
        duration_s: MATCH_DURATION_S,
        shortest_hops: match.shortest_hops ?? Math.max(1, path.length - 1),
        shortest_path: path.length >= 2 ? path : [prepared.start_title, prepared.target_title],
      },
      players: seated,
    });
    await tx.lock_ratings(seated.filter((p) => p.user_id).map((p) => p.user_id as string));
    return match;
  }

  /** After commit: log, pin both articles for the match date (best effort, revisions remembered) and start WikiBot. */
  private after_created(match: match_row): void {
    this.logger.log({
      message: 'arena match created', match_id: match.match_id, kind: match.kind, theme: match.theme, rated: match.rated,
      start_title: match.start_title, target_title: match.target_title,
    });
    const { start_title, target_title, pin_date } = match;
    void Promise.allSettled([this.knowledge.get_article(start_title, pin_date), this.knowledge.get_article(target_title, pin_date)]).then(
      async ([start, target]) => {
        const start_revision = start.status === 'fulfilled' ? start.value.revision_id : null;
        const target_revision = target.status === 'fulfilled' ? target.value.revision_id : null;
        if (start_revision !== null || target_revision !== null) await this.store.set_revisions(match.match_id, start_revision, target_revision);
      },
    ).catch(() => undefined);
    if (match.kind === 'bot') this.bot_listener?.schedule_match(match);
  }

  // ---------------------------------------------------------------- lifecycle
  /**
   * Applies clock transitions: countdown -> live, time end, missing heartbeats. Also repairs what a failed duel hook
   * left behind: a duel attempt that reached the target finishes the match by arrival, an abandoned one forfeits it.
   * Returns the fresh row.
   */
  async advance(match: match_row): Promise<match_row> {
    if (match.status === 'finished') return match;
    const now = this.time.now();
    if (now.getTime() >= match.ends_at.getTime()) {
      await this.finish(match.match_id, { kind: 'time' });
      return (await this.store.find_match(match.match_id)) ?? match;
    }
    const players = await this.store.find_players(match.match_id);
    const repair = await this.repair_cause(players);
    if (repair) {
      await this.finish(match.match_id, repair);
      return (await this.store.find_match(match.match_id)) ?? match;
    }
    if (now.getTime() < match.starts_at.getTime()) return match;
    if (match.status === 'countdown') {
      await this.store.set_live(match.match_id);
      match = { ...match, status: 'live' };
    }
    const cutoff = now.getTime() - FORFEIT_AFTER_S * 1000;
    if (players.some((p) => p.kind === 'human' && this.seen_at(p) < cutoff)) {
      await this.finish(match.match_id, { kind: 'heartbeat' });
      return (await this.store.find_match(match.match_id)) ?? match;
    }
    return match;
  }

  /** Last heartbeat, never earlier than this process' start (a restart or downtime is nobody's forfeit). */
  private seen_at(player: player_row): number {
    return Math.max(player.last_seen_at.getTime(), this.boot_time.getTime());
  }

  private async repair_cause(players: player_row[]): Promise<finish_cause | null> {
    const humans = players.filter((p) => p.kind === 'human' && p.attempt_id);
    if (humans.length === 0) return null;
    const attempts = await this.store.duel_attempts(humans.map((p) => p.attempt_id as string));
    const status_of = (p: player_row) => attempts.find((a) => a.attempt_id === p.attempt_id)?.status;
    const won = humans.find((p) => status_of(p) === 'won');
    if (won) return { kind: 'arrived', slot: won.slot };
    const abandoned = humans.find((p) => status_of(p) === 'abandoned');
    if (abandoned) return { kind: 'forfeit', slot: abandoned.slot };
    return null;
  }

  /** Finishes a match once (row lock): attempts closed, ratings updated, arena_match_finished events written. */
  async finish(match_id: string, cause: finish_cause): Promise<boolean> {
    const done = await this.store.with_transaction(async (tx) => {
      const match = await tx.lock_match(match_id);
      if (!match || match.status === 'finished') return false;
      const players = await tx.players(match_id);
      if (players.length !== 2) return false;
      const now = this.time.now();
      const attempts = await tx.duel_attempts(players.filter((p) => p.attempt_id).map((p) => p.attempt_id as string));
      const decision = this.decide(match, players, attempts, cause, now);
      if (!decision) return false;
      const finished_at = cause.kind === 'time' ? match.ends_at : now;
      await this.settle(tx, match, players, attempts, decision.winner_slot, decision.reason, decision.forfeit_slot, finished_at);
      return true;
    });
    if (done) {
      this.outbox.nudge();
      this.logger.log({ message: 'arena match finished', match_id, cause: cause.kind });
    }
    return done;
  }

  /** Who arrived first, by the real arrival times (duel move accepted_at, WikiBot click time), not by hook order. */
  private first_arrival(players: player_row[], attempts: duel_attempt_row[], claimed: 0 | 1, now: Date): 0 | 1 {
    const arrivals: Array<{ slot: 0 | 1; at: number }> = [];
    for (const p of players) {
      const attempt = p.attempt_id ? attempts.find((a) => a.attempt_id === p.attempt_id) : undefined;
      if (attempt?.status === 'won' && attempt.finished_at) arrivals.push({ slot: p.slot, at: attempt.finished_at.getTime() });
      else if (p.kind === 'bot' && p.proximity === 'arrived' && p.arrived_at) arrivals.push({ slot: p.slot, at: p.arrived_at.getTime() });
      else if (p.slot === claimed) arrivals.push({ slot: p.slot, at: (p.arrived_at ?? now).getTime() });
    }
    // exact ties keep the claimed slot
    arrivals.sort((x, y) => x.at - y.at || (x.slot === claimed ? -1 : y.slot === claimed ? 1 : 0));
    return arrivals[0]?.slot ?? claimed;
  }

  private decide(
    match: match_row,
    players: player_row[],
    attempts: duel_attempt_row[],
    cause: finish_cause,
    now: Date,
  ): { winner_slot: 0 | 1 | null; reason: result_reason; forfeit_slot: 0 | 1 | null } | null {
    switch (cause.kind) {
      case 'arrived':
        return { winner_slot: this.first_arrival(players, attempts, cause.slot, now), reason: 'arrived', forfeit_slot: null };
      case 'forfeit':
        return { winner_slot: (1 - cause.slot) as 0 | 1, reason: 'forfeit', forfeit_slot: cause.slot };
      case 'time': {
        if (now.getTime() < match.ends_at.getTime()) return null;
        const winner = time_end_winner([players[0], players[1]]);
        return { winner_slot: winner, reason: winner === null ? 'draw' : 'time', forfeit_slot: null };
      }
      case 'heartbeat': {
        if (now.getTime() < match.starts_at.getTime()) return null;
        const cutoff = now.getTime() - FORFEIT_AFTER_S * 1000;
        const stale = players.filter((p) => p.kind === 'human' && this.seen_at(p) < cutoff);
        if (stale.length === 0) return null;
        const loser = stale.sort((a, b) => this.seen_at(a) - this.seen_at(b))[0];
        return { winner_slot: (1 - loser.slot) as 0 | 1, reason: 'forfeit', forfeit_slot: loser.slot };
      }
    }
  }

  /**
   * Writes the result. Rated matches update Glicko-2 ratings (bot opponents at half weight). Unrated ones keep every
   * rating as it was and report delta 0:
   * - no contest (result_reason 'cancelled'): a forfeit during the countdown, or a match that ended before anybody
   *   clicked. Both players get a draw, nothing is counted and no arena_match_finished event is written.
   * - WikiBot matches over the daily cap (match.rated false at creation): the real result, but no rating change.
   */
  private async settle(
    tx: arena_tx,
    match: match_row,
    players: player_row[],
    attempts: duel_attempt_row[],
    decided_winner: 0 | 1 | null,
    decided_reason: result_reason,
    forfeit_slot: 0 | 1 | null,
    finished_at: Date,
  ): Promise<void> {
    const clicks_of = (p: player_row) => Math.max(p.clicks, attempts.find((a) => a.attempt_id === p.attempt_id)?.hops ?? 0);
    const nobody_moved = players.every((p) => clicks_of(p) === 0);
    const no_contest =
      (decided_reason === 'forfeit' || decided_reason === 'draw') && (finished_at.getTime() < match.starts_at.getTime() || nobody_moved);
    const winner_slot = no_contest ? null : decided_winner;
    const reason: result_reason = no_contest ? 'cancelled' : decided_reason;
    const rated = match.rated && !no_contest;

    const humans = players.filter((p) => p.kind === 'human' && p.user_id);
    const ratings = await tx.lock_ratings(humans.map((p) => p.user_id as string));
    const before = new Map<string, rating_row>([...ratings].map(([id, row]) => [id, { ...row }]));
    const events: arena_match_finished_payload[] = [];
    const elapsed = Math.min(MATCH_DURATION_S * 1000, Math.max(0, finished_at.getTime() - match.starts_at.getTime()));

    for (const player of players) {
      const result = result_for_slot(player.slot, winner_slot);
      const opponent = players.find((p) => p.slot !== player.slot) as player_row;
      if (player.kind === 'bot' || !player.user_id) {
        await tx.save_player_result(match.match_id, player.slot, {
          rating_before: null, rating_after: null, display_before: null, display_after: null,
          placement_before: null, placement_after: null, delta: null, result,
        });
        continue;
      }
      const mine = before.get(player.user_id) as rating_row;
      const vs_bot = opponent.kind === 'bot';
      let rating_after = mine.rating;
      let display_before = mine.display_rating;
      let display_after = mine.display_rating;
      let placement_after = mine.placement_left;
      if (rated) {
        const opponent_rating = vs_bot
          ? bot_rating(mine.rating, match.bot_offset ?? 0)
          : (() => {
              const other = before.get(opponent.user_id as string) as rating_row;
              return { rating: other.rating, rd: other.rd, vol: other.vol };
            })();
        const outcome = rate_player({ rating: mine.rating, rd: mine.rd, vol: mine.vol }, opponent_rating, result, vs_bot, mine.display_rating, mine.placement_left === 0);
        rating_after = outcome.after.rating;
        display_before = outcome.display_before;
        display_after = outcome.display_after;
        placement_after = Math.max(0, mine.placement_left - 1);
        await tx.save_rating(
          {
            ...mine,
            rating: outcome.after.rating,
            rd: outcome.after.rd,
            vol: outcome.after.vol,
            display_rating: outcome.display_after,
            best_display_rating: placement_after === 0 ? Math.max(mine.best_display_rating, outcome.display_after) : mine.best_display_rating,
            games: mine.games + 1,
            wins: mine.wins + (result === 'win' ? 1 : 0),
            losses: mine.losses + (result === 'loss' ? 1 : 0),
            draws: mine.draws + (result === 'draw' ? 1 : 0),
            placement_left: placement_after,
          },
          finished_at,
        );
      }
      const delta = display_after - display_before;
      await tx.save_player_result(match.match_id, player.slot, {
        rating_before: mine.rating,
        rating_after,
        display_before,
        display_after,
        placement_before: mine.placement_left,
        placement_after,
        delta,
        result,
      });
      if (player.attempt_id) {
        if (reason === 'arrived' && result === 'loss') {
          // also a simultaneous arrival that came second: the attempt reached the target but the match is lost
          await tx.close_as_lost(player.attempt_id, finished_at, elapsed);
        } else {
          await tx.close_attempt(player.attempt_id, player.slot === forfeit_slot ? 'abandoned' : 'expired', finished_at, elapsed);
        }
      }
      if (no_contest) continue;
      events.push({
        match_id: match.match_id,
        user_id: player.user_id,
        nickname: player.nickname ?? '',
        opponent_kind: opponent.kind,
        opponent_user_id: opponent.user_id,
        opponent_nickname: opponent.kind === 'bot' ? BOT_NICKNAME : (opponent.nickname ?? ''),
        result,
        reason: reason as arena_match_finished_payload['reason'],
        rated,
        delta,
        display_before,
        display_after,
        rank_id: rank_view(display_after, placement_after).rank_id,
        rank_before_id: rank_view(display_before, mine.placement_left).rank_id,
        placement_left: placement_after,
        clicks: player.clicks,
        finished_at: finished_at.toISOString(),
      });
    }
    const winner_user_id = winner_slot === null ? null : (players.find((p) => p.slot === winner_slot)?.user_id ?? null);
    await tx.finish_match(match.match_id, finished_at, winner_slot, winner_user_id, reason, rated);
    for (const payload of events) {
      await tx.insert_outbox_event({ event_id: randomUUID(), event_type: 'arena_match_finished', occurred_at: finished_at, payload });
    }
  }

  async forfeit(user: auth_user, match_id: string): Promise<arena_match_state> {
    const { match, me } = await this.load_participant(user, match_id);
    if (match.status !== 'finished') await this.finish(match_id, { kind: 'forfeit', slot: me.slot });
    return this.get_match(user, match_id);
  }

  // ---------------------------------------------------------------- duel hooks (attempts pipeline)
  async after_duel_move(attempt: attempt_entity): Promise<void> {
    const player = await this.store.find_player_by_attempt(attempt.attempt_id);
    if (!player) return;
    const match = await this.store.find_match(player.match_id);
    if (!match || match.status === 'finished') return;
    const now = this.time.now();
    await this.store.record_human_move(match.match_id, player.slot, attempt.hops, attempt.current_title, now);
    if (attempt.status === 'won' || same_title(attempt.current_title, match.target_title)) {
      await this.store.set_proximity(match.match_id, player.slot, attempt.hops, 'arrived', now);
      await this.finish(match.match_id, { kind: 'arrived', slot: player.slot });
      return;
    }
    // proximity costs a knowledge_service call: never delay the move response for it
    void this.update_proximity(match, player.slot, attempt.hops, attempt.current_title);
  }

  async after_duel_abandon(attempt: attempt_entity): Promise<void> {
    const player = await this.store.find_player_by_attempt(attempt.attempt_id);
    if (!player) return;
    await this.finish(player.match_id, { kind: 'forfeit', slot: player.slot });
  }

  async update_proximity(match: match_row, slot: number, clicks: number, title: string): Promise<void> {
    try {
      const value = await this.knowledge.arena_proximity(title, match.target_title, match.pin_date);
      await this.store.set_proximity(match.match_id, slot, clicks, value, value === 'arrived' ? this.time.now() : null);
    } catch (err) {
      this.logger.warn({ message: 'arena proximity unavailable', match_id: match.match_id, error: String((err as Error)?.message ?? err) });
    }
  }

  // ---------------------------------------------------------------- views
  private async load_participant(user: auth_user, match_id: string): Promise<{ match: match_row; players: player_row[]; me: player_row }> {
    const match = await this.store.find_match(match_id);
    if (!match) throw new NotFoundException('match not found');
    const players = await this.store.find_players(match_id);
    const me = players.find((p) => p.user_id === user.user_id);
    if (!me) throw new NotFoundException('match not found');
    return { match, players, me };
  }

  /** Match state for a participant; the poll counts as heartbeat. */
  async get_match(user: auth_user, match_id: string): Promise<arena_match_state> {
    let { match } = await this.load_participant(user, match_id);
    const now = this.time.now();
    if (match.status !== 'finished') {
      await this.store.touch_player(match_id, user.user_id, now);
      match = await this.advance(match);
    }
    const players = await this.store.find_players(match_id);
    return this.build_state(match, players, user.user_id);
  }

  /**
   * A summary from knowledge_service within `wait_ms`, else null (the request keeps running and fills the client's
   * cache for the next poll; concurrent callers share one request per title).
   */
  private summary_within(title: string, wait_ms: number): Promise<stored_summary | null> {
    let inflight = this.summary_inflight.get(title);
    if (!inflight) {
      inflight = this.knowledge
        .get_summary(title)
        .then((s: knowledge_summary): stored_summary => ({
          title,
          display_title: s.display_title || title,
          description: s.description ?? null,
          extract: s.extract ?? null,
          thumbnail_url: s.thumbnail_url ?? null,
        }))
        .catch(() => null)
        .finally(() => this.summary_inflight.delete(title));
      this.summary_inflight.set(title, inflight);
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), wait_ms);
      timer.unref?.();
    });
    return Promise.race([inflight, timeout]).finally(() => clearTimeout(timer));
  }

  /**
   * Start and target summaries of a match: cached on the row at creation; otherwise fetched within a short wait (bare
   * titles on timeout) and stored on the row once known, so a poll never hangs on knowledge_service.
   */
  private async match_summaries(match: match_row): Promise<[article_summary_view, article_summary_view]> {
    const bare = (title: string): article_summary_view => ({ title, display_title: title, description: null, extract: null, thumbnail_url: null });
    if (match.start_summary && match.target_summary) return [match.start_summary, match.target_summary];
    const [start, target] = await Promise.all([
      match.start_summary ?? this.summary_within(match.start_title, SUMMARY_WAIT_MS),
      match.target_summary ?? this.summary_within(match.target_title, SUMMARY_WAIT_MS),
    ]);
    if ((start && !match.start_summary) || (target && !match.target_summary)) {
      void this.store.save_summaries(match.match_id, start, target).catch(() => undefined);
    }
    return [start ?? bare(match.start_title), target ?? bare(match.target_title)];
  }

  async build_state(match: match_row, players: player_row[], viewer_id: string): Promise<arena_match_state> {
    const humans = players.filter((p) => p.user_id).map((p) => p.user_id as string);
    const [[start, target], cards, ratings] = await Promise.all([
      this.match_summaries(match),
      this.cards.cards(humans),
      this.store.find_ratings(humans),
    ]);
    const finished = match.status === 'finished';
    const views: arena_player_view[] = [];
    for (const player of players) {
      views.push(await this.player_view(match, player, players, cards, ratings, viewer_id));
    }
    const me = players.find((p) => p.user_id === viewer_id) ?? null;
    let result: arena_match_state['result'] = null;
    if (finished && me) {
      const routes = await this.routes(match, players);
      const featured = await this.featured_position(me.display_after ?? 0, me.placement_after ?? 0);
      result = {
        winner_slot: match.winner_slot,
        reason: match.result_reason ?? 'draw',
        my_result: me.result ?? result_for_slot(me.slot, match.winner_slot),
        my_delta: me.delta ?? 0,
        rated: match.rated,
        my_rank_before: rank_view(me.display_before ?? 0, me.placement_before ?? 0),
        my_rank_after: rank_view(me.display_after ?? 0, me.placement_after ?? 0, featured),
        routes,
      };
    }
    return {
      id: match.match_id,
      kind: match.kind,
      status: match.status,
      theme: match.theme,
      server_now: this.time.now().toISOString(),
      rated: match.rated,
      starts_at: match.starts_at.toISOString(),
      ends_at: match.ends_at.toISOString(),
      start,
      target,
      shortest_hops: match.shortest_hops,
      my_attempt_id: me?.attempt_id ?? null,
      players: views,
      result,
    };
  }

  private async featured_position(display: number, placement_left: number): Promise<number | null> {
    if (placement_left > 0 || rank_view(display, 0).rank_id !== 'featured') return null;
    const position = await this.store.display_position(display);
    return position <= FEATURED_TOP ? position : null;
  }

  private async player_view(
    match: match_row,
    player: player_row,
    players: player_row[],
    cards: Map<string, player_card>,
    ratings: Map<string, rating_row>,
    viewer_id: string,
  ): Promise<arena_player_view> {
    const base = {
      slot: player.slot,
      kind: player.kind,
      clicks: player.clicks,
      proximity: player.proximity,
      arrived_at: player.arrived_at ? player.arrived_at.toISOString() : null,
      is_me: player.user_id !== null && player.user_id === viewer_id,
    };
    if (player.kind === 'bot' || !player.user_id) {
      // WikiBot's strength is derived from its opponent: rating + offset, rd 60
      const human = players.find((p) => p.slot !== player.slot);
      const human_rating =
        human?.rating_before ?? (human?.user_id ? ratings.get(human.user_id)?.rating : undefined) ?? START_RATING.rating;
      const bot = bot_rating(human_rating, match.bot_offset ?? 0);
      return {
        ...base,
        nickname: BOT_NICKNAME,
        display_name: BOT_DISPLAY_NAME,
        avatar_url: BOT_AVATAR_URL,
        accent: null,
        country: null,
        rank: rank_view(display_rating(bot.rating, bot.rd), 0),
      };
    }
    const card = cards.get(player.user_id);
    const rating = ratings.get(player.user_id);
    const display = player.display_after ?? rating?.display_rating ?? display_rating(START_RATING.rating, START_RATING.rd);
    const placement = player.placement_after ?? rating?.placement_left ?? PLACEMENT_MATCHES;
    return {
      ...base,
      nickname: player.nickname ?? card?.nickname ?? 'player',
      display_name: card?.display_name || player.nickname || 'player',
      avatar_url: card?.avatar_url ?? null,
      accent: card?.accent_color ?? null,
      country: card?.country_code ?? player.country_code ?? null,
      rank: rank_view(display, placement, await this.featured_position(display, placement)),
    };
  }

  private async routes(match: match_row, players: player_row[]): Promise<Array<{ slot: number; titles: string[] }>> {
    const moves = await this.store.human_moves(players.filter((p) => p.attempt_id).map((p) => p.attempt_id as string));
    const bot_moves = match.kind === 'bot' ? await this.store.bot_moves(match.match_id) : [];
    return players.map((p) => ({
      slot: p.slot,
      titles: [
        match.start_title,
        ...(p.kind === 'bot' ? bot_moves.map((m) => m.to_title) : moves.filter((m) => m.attempt_id === p.attempt_id).map((m) => m.to_title)),
      ],
    }));
  }

  async get_replay(match_id: string) {
    const match = await this.store.find_match(match_id);
    if (!match) throw new NotFoundException('match not found');
    if (match.status !== 'finished') throw new ConflictException('the match is still being played');
    const players = await this.store.find_players(match_id);
    const humans = players.filter((p) => p.user_id).map((p) => p.user_id as string);
    const [[start, target], cards, moves, bot_moves] = await Promise.all([
      this.match_summaries(match),
      this.cards.cards(humans),
      this.store.human_moves(players.filter((p) => p.attempt_id).map((p) => p.attempt_id as string)),
      match.kind === 'bot' ? this.store.bot_moves(match_id) : Promise.resolve([]),
    ]);
    const offset = (at: Date) => Math.max(0, at.getTime() - match.starts_at.getTime());
    return {
      match_id: match.match_id,
      kind: match.kind,
      start,
      target,
      starts_at: match.starts_at.toISOString(),
      players: players.map((p) => {
        const card = p.user_id ? cards.get(p.user_id) : undefined;
        const is_bot = p.kind === 'bot';
        return {
          slot: p.slot,
          kind: p.kind,
          nickname: is_bot ? BOT_NICKNAME : (p.nickname ?? 'player'),
          display_name: is_bot ? BOT_DISPLAY_NAME : card?.display_name || p.nickname || 'player',
          avatar_url: is_bot ? BOT_AVATAR_URL : (card?.avatar_url ?? null),
          result: p.result ?? result_for_slot(p.slot, match.winner_slot),
          moves: is_bot
            ? bot_moves.map((m) => ({ seq: m.seq, from_title: m.from_title, to_title: m.to_title, offset_ms: offset(m.accepted_at), reason: m.reason }))
            : moves
                .filter((m) => m.attempt_id === p.attempt_id)
                .map((m) => ({ seq: m.sequence, from_title: m.from_title, to_title: m.to_title, offset_ms: offset(m.accepted_at) })),
        };
      }),
    };
  }

  // ---------------------------------------------------------------- profiles, leaderboard, history
  async profile_of(user_id: string, nickname: string) {
    const [rating, recent] = await Promise.all([this.store.find_rating(user_id), this.store.recent_results(user_id, RECENT_LIMIT)]);
    const r = rating ?? {
      display_rating: display_rating(START_RATING.rating, START_RATING.rd),
      placement_left: PLACEMENT_MATCHES,
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      best_display_rating: 0,
    };
    return {
      nickname,
      rank: rank_view(r.display_rating, r.placement_left, await this.featured_position(r.display_rating, r.placement_left)),
      games: r.games,
      wins: r.wins,
      losses: r.losses,
      draws: r.draws,
      win_rate: r.games ? Math.round((r.wins / r.games) * 10000) / 10000 : 0,
      best_display_rating: r.best_display_rating,
      recent,
    };
  }

  async my_profile(user: auth_user) {
    const found = await this.store.find_user(user.user_id);
    return this.profile_of(user.user_id, found?.nickname ?? user.nickname);
  }

  async public_profile(nickname: string) {
    const user = await this.store.find_user_by_nickname(nickname);
    if (!user) throw new NotFoundException('player not found');
    return this.profile_of(user.user_id, user.nickname);
  }

  async leaderboard(limit: number) {
    const rows = await this.store.leaderboard(limit);
    const cards = await this.cards.cards(rows.map((r) => r.user_id));
    return {
      items: rows.map((row, index) => {
        const card = cards.get(row.user_id);
        const position = index + 1;
        return {
          position,
          nickname: row.nickname,
          display_name: card?.display_name || row.nickname,
          avatar_url: card?.avatar_url ?? null,
          accent: card?.accent_color ?? null,
          country: card?.country_code ?? row.country_code ?? null,
          rank: rank_view(row.display_rating, 0, position <= FEATURED_TOP ? position : null),
          games: row.games,
          wins: row.wins,
        };
      }),
    };
  }

  async history(viewer: auth_user | undefined, nickname: string | undefined, limit: number) {
    let user_id: string;
    if (nickname) {
      const user = await this.store.find_user_by_nickname(nickname);
      if (!user) throw new NotFoundException('player not found');
      user_id = user.user_id;
    } else if (viewer) {
      user_id = viewer.user_id;
    } else {
      throw new BadRequestException('nickname is required without a token');
    }
    const rows = await this.store.history(user_id, limit);
    const cards = await this.cards.cards(rows.filter((r) => r.opponent_user_id).map((r) => r.opponent_user_id as string));
    return {
      items: rows.map((row) => {
        const is_bot = row.opponent_kind === 'bot';
        const card = row.opponent_user_id ? cards.get(row.opponent_user_id) : undefined;
        return {
          match_id: row.match_id,
          finished_at: row.finished_at.toISOString(),
          kind: row.kind,
          opponent: {
            nickname: is_bot ? BOT_NICKNAME : (row.opponent_nickname ?? 'player'),
            display_name: is_bot ? BOT_DISPLAY_NAME : card?.display_name || row.opponent_nickname || 'player',
            avatar_url: is_bot ? BOT_AVATAR_URL : (card?.avatar_url ?? null),
            kind: row.opponent_kind,
          },
          result: row.result ?? 'draw',
          delta: row.delta ?? 0,
          placement: row.placement,
          rated: row.rated,
          reason: row.reason,
          clicks: row.clicks,
          opponent_clicks: row.opponent_clicks,
          start_title: row.start_title,
          target_title: row.target_title,
        };
      }),
    };
  }
}
