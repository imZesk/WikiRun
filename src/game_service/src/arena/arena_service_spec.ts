import type { clock } from '../common/clock.js';
import type { app_config } from '../config/app_config.js';
import type { knowledge_client } from '../knowledge/knowledge_client.js';
import type { outbox_dispatcher } from '../outbox/outbox_dispatcher.js';
import type { arena_match_finished_payload, new_outbox_event } from '../outbox/outbox_events.js';
import { duel_hooks } from '../attempts/duel_hooks.js';
import type { attempt_entity } from '../attempts/attempt_entity.js';
import type { arena_cards_client } from './arena_cards_client.js';
import { bot_offset, bot_rating, bot_skill, rate_player } from './arena_rules.js';
import { arena_service } from './arena_service.js';
import type { arena_store, match_row, new_match, player_row, queue_row, rating_row } from './arena_store.js';

const unique_violation = () => Object.assign(new Error('duplicate key value violates unique constraint "arena_open_seat_pkey"'), { code: '23505' });

const A = { user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', nickname: 'alice' };
const B = { user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', nickname: 'bob' };
const NICKS: Record<string, string> = { [A.user_id]: A.nickname, [B.user_id]: B.nickname };

function default_rating(user_id: string): rating_row {
  return { user_id, rating: 1200, rd: 350, vol: 0.06, display_rating: 500, best_display_rating: 0, games: 0, wins: 0, losses: 0, draws: 0, placement_left: 5 };
}

// In-memory arena_store (no transactional rollback needed for these tests).
class fake_arena_store {
  matches = new Map<string, match_row>();
  players: player_row[] = [];
  ratings = new Map<string, rating_row>();
  queue = new Map<string, queue_row>();
  outbox: new_outbox_event[] = [];
  attempts = new Map<string, { status: string; hops: number; finished_at: Date | null }>();
  seats = new Map<string, string>();
  upcoming_dailies: Array<[string, string]> = [];
  saved_summaries = 0;
  bot_match_count = 0;
  bot_move_rows: Array<{ match_id: string; seq: number; from_title: string; to_title: string; to_display_title: string; reason: string; source: string; accepted_at: Date }> = [];

  private tx() {
    return {
      lock_queue: async () => undefined,
      take_queue_entries: async (ids: string[]) => {
        if (!ids.every((id) => this.queue.has(id))) return false;
        ids.forEach((id) => this.queue.delete(id));
        return true;
      },
      delete_queue_entries: async (ids: string[]) => ids.forEach((id) => this.queue.delete(id)),
      seated_users: async (ids: string[]) => ids.filter((id) => this.seats.has(id)),
      count_rated_bot_matches: async (user_id: string, since: Date) =>
        [...this.matches.values()].filter(
          (m) => m.kind === 'bot' && m.rated && m.created_at >= since && this.players.some((p) => p.match_id === m.match_id && p.user_id === user_id),
        ).length,
      duel_attempts: async (ids: string[]) => this.duel_attempts(ids),
      close_as_lost: async (attempt_id: string, finished_at: Date) => {
        const a = this.attempts.get(attempt_id);
        if (a && (a.status === 'active' || a.status === 'won')) Object.assign(a, { status: 'lost', finished_at: a.finished_at ?? finished_at });
      },
      insert_match: async (input: new_match) => {
        // arena_open_seat primary key
        if (input.players.some((p) => p.user_id && this.seats.has(p.user_id))) throw unique_violation();
        for (const p of input.players) if (p.user_id) this.seats.set(p.user_id, input.match.match_id);
        if (input.match.kind === 'bot') this.bot_match_count += 1;
        const created_at = (input.match as Partial<match_row>).created_at ?? new Date();
        this.matches.set(input.match.match_id, { ...input.match, finished_at: null, winner_slot: null, winner_user_id: null, result_reason: null, created_at });
        for (const p of input.players) {
          if (p.attempt_id) this.attempts.set(p.attempt_id, { status: 'active', hops: 0, finished_at: null });
          this.players.push({
            match_id: input.match.match_id, slot: p.slot, user_id: p.user_id, kind: p.kind, attempt_id: p.attempt_id,
            current_title: input.match.start_title, clicks: 0, proximity: 'far', arrived_at: null, last_seen_at: input.match.starts_at,
            rating_before: null, rating_after: null, display_before: null, display_after: null, placement_before: null, placement_after: null,
            delta: null, result: null, nickname: p.user_id ? NICKS[p.user_id] : null, country_code: p.user_id ? 'ES' : null,
          });
        }
      },
      lock_ratings: async (ids: string[]) => {
        for (const id of ids) if (!this.ratings.has(id)) this.ratings.set(id, default_rating(id));
        return new Map(ids.map((id) => [id, { ...this.ratings.get(id)! }]));
      },
      lock_match: async (id: string) => (this.matches.has(id) ? { ...this.matches.get(id)! } : null),
      players: async (id: string) => this.players.filter((p) => p.match_id === id).map((p) => ({ ...p })),
      save_rating: async (row: rating_row) => void this.ratings.set(row.user_id, { ...row }),
      save_player_result: async (match_id: string, slot: number, fields: Partial<player_row>) => {
        Object.assign(this.player(match_id, slot), fields);
      },
      close_attempt: async (attempt_id: string, status: string) => {
        const a = this.attempts.get(attempt_id);
        if (a && a.status === 'active') a.status = status;
      },
      finish_match: async (match_id: string, now: Date, winner_slot: 0 | 1 | null, winner_user_id: string | null, reason: match_row['result_reason'], rated: boolean) => {
        Object.assign(this.matches.get(match_id)!, { status: 'finished', finished_at: now, winner_slot, winner_user_id, result_reason: reason, rated });
        for (const [user_id, id] of this.seats) if (id === match_id) this.seats.delete(user_id);
      },
      insert_outbox_event: async (e: new_outbox_event) => void this.outbox.push(e),
    };
  }
  duel_attempts(ids: string[]) {
    return ids.filter((id) => this.attempts.has(id)).map((id) => ({ attempt_id: id, ...this.attempts.get(id)! }));
  }
  async save_summaries() {
    this.saved_summaries += 1;
  }
  async is_upcoming_daily_pair(start: string, target: string) {
    return this.upcoming_dailies.some(([a, b]) => a === start && b === target);
  }
  player(match_id: string, slot: number) {
    return this.players.find((p) => p.match_id === match_id && p.slot === slot)!;
  }
  async with_transaction<result_type>(work: (tx: any) => Promise<result_type>): Promise<result_type> {
    return work(this.tx());
  }
  async find_open_match_id(user_id: string) {
    return this.players.find((p) => p.user_id === user_id && this.matches.get(p.match_id)?.status !== 'finished')?.match_id ?? null;
  }
  async find_rating(user_id: string) {
    return this.ratings.get(user_id) ?? null;
  }
  async find_ratings(ids: string[]) {
    return new Map(ids.filter((id) => this.ratings.has(id)).map((id) => [id, this.ratings.get(id)!]));
  }
  async upsert_queue_entry(user_id: string, theme: string | null, rating: number, now: Date) {
    const prior = this.queue.get(user_id);
    this.queue.set(user_id, { user_id, theme, rating, joined_at: prior?.joined_at ?? now, last_poll_at: now });
  }
  async find_queue_entry(user_id: string) {
    return this.queue.get(user_id) ?? null;
  }
  async touch_queue_entry(user_id: string, now: Date) {
    const e = this.queue.get(user_id);
    if (e) e.last_poll_at = now;
  }
  async delete_queue_entry(user_id: string) {
    this.queue.delete(user_id);
  }
  async delete_stale_queue_entries(cutoff: Date) {
    for (const [id, e] of this.queue) if (e.last_poll_at < cutoff) this.queue.delete(id);
  }
  async list_queue() {
    return [...this.queue.values()];
  }
  async count_queue() {
    return this.queue.size;
  }
  async find_match(id: string) {
    return this.matches.has(id) ? { ...this.matches.get(id)! } : null;
  }
  async list_open_matches() {
    return [...this.matches.values()].filter((m) => m.status !== 'finished').map((m) => ({ ...m }));
  }
  async set_live(id: string) {
    const m = this.matches.get(id)!;
    if (m.status === 'countdown') m.status = 'live';
  }
  async set_revisions() {}
  async find_players(id: string) {
    return this.players.filter((p) => p.match_id === id).map((p) => ({ ...p }));
  }
  async touch_player(match_id: string, user_id: string, now: Date) {
    const p = this.players.find((x) => x.match_id === match_id && x.user_id === user_id)!;
    if (now > p.last_seen_at) p.last_seen_at = now;
  }
  async record_human_move(match_id: string, slot: number, clicks: number, title: string) {
    const p = this.player(match_id, slot);
    if (p.clicks < clicks) Object.assign(p, { clicks, current_title: title, proximity: 'far' });
  }
  async set_proximity(match_id: string, slot: number, clicks: number, value: player_row['proximity'], arrived_at: Date | null) {
    const p = this.player(match_id, slot);
    if (p.clicks === clicks) Object.assign(p, { proximity: value, arrived_at: p.arrived_at ?? arrived_at });
  }
  async find_player_by_attempt(attempt_id: string) {
    return this.players.find((p) => p.attempt_id === attempt_id) ?? null;
  }
  async display_position() {
    return 1;
  }
  async human_moves() {
    return [];
  }
  async bot_moves(match_id: string) {
    return this.bot_move_rows.filter((m) => m.match_id === match_id);
  }
}

class fake_clock {
  current = new Date('2026-12-02T10:00:00.000Z');
  now() {
    return new Date(this.current);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

function setup(options: { boot_at?: Date } = {}) {
  const store = new fake_arena_store();
  const time = new fake_clock();
  if (options.boot_at) time.current = new Date(options.boot_at);
  const proximity_calls: string[] = [];
  const summary_calls: string[] = [];
  const knowledge = {
    pair_calls: 0,
    pairs: [] as Array<{ start_title: string; target_title: string }>,
    pair_gate: null as Promise<void> | null,
    pair_down: false,
    summary_gate: null as Promise<void> | null,
    async arena_pair(theme: string | null) {
      this.pair_calls += 1;
      if (this.pair_gate) await this.pair_gate;
      if (this.pair_down) throw new Error('knowledge_service is unavailable');
      const next = this.pairs.shift() ?? { start_title: 'Minecraft', target_title: 'Japan' };
      return { ...next, shortest_hops: 2, shortest_path: [next.start_title, 'Nintendo Switch', next.target_title], theme: theme ?? 'general' };
    },
    get_article: async (title: string) => ({ title, revision_id: 1 }),
    async get_summary(title: string) {
      summary_calls.push(title);
      if (this.summary_gate) await this.summary_gate;
      return { title, display_title: `<i>${title}</i>`, description: `about ${title}`, extract: null, thumbnail_url: null };
    },
    get_summary_or_fallback: async (title: string) => ({ title, display_title: title, description: null, extract: null, thumbnail_url: null }),
    arena_proximity: async (title: string) => {
      proximity_calls.push(title);
      return title === 'Nintendo Switch' ? 'one_click' : 'far';
    },
  };
  const cards = { cards: async () => new Map() };
  const outbox = { nudges: 0, nudge() { this.nudges += 1; } };
  const hooks = new duel_hooks();
  const config = { arena_loop_enabled: false, wiki_lang: 'en', arena_bot_think_scale: 1 } as app_config;
  const service = new arena_service(
    store as unknown as arena_store,
    knowledge as unknown as knowledge_client,
    cards as unknown as arena_cards_client,
    time as unknown as clock,
    outbox as unknown as outbox_dispatcher,
    hooks,
    config,
  );
  return { service, store, time, outbox, hooks, proximity_calls, summary_calls, knowledge };
}

/** A promise plus its resolver (holds a fake knowledge_service call open). */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

const payloads = (store: fake_arena_store) => store.outbox.map((e) => e.payload as arena_match_finished_payload);

async function paired(setup_result: ReturnType<typeof setup>) {
  const { service, store } = setup_result;
  await service.join_queue(A, null);
  const state = await service.join_queue(B, null);
  expect(state.status).toBe('matched');
  const match_id = state.match_id!;
  return { match_id, players: store.players.filter((p) => p.match_id === match_id) };
}

/** Commits a duel move the way attempts_service would (attempt row first), then runs the hook. */
async function duel_move(s: ReturnType<typeof setup>, player: player_row, hops: number, title: string, won = false, at?: Date) {
  const attempt = s.store.attempts.get(player.attempt_id!)!;
  Object.assign(attempt, { hops, status: won ? 'won' : 'active', finished_at: won ? (at ?? s.time.now()) : null });
  await s.hooks.after_move(duel_attempt(player, { hops, current_title: title, status: won ? 'won' : 'active' }));
}

function duel_attempt(player: player_row, fields: Partial<attempt_entity>): attempt_entity {
  return {
    attempt_id: player.attempt_id!, user_id: player.user_id!, challenge_id: 'c', mode: 'duel', current_title: 'Minecraft', status: 'active',
    started_at: new Date(), finished_at: null, elapsed_ms: null, hops: 0, score: null, version: 0, hints_used: 0, ...fields,
  };
}

describe('arena_service', () => {
  it('queues, pairs two players and returns the match to both', async () => {
    const s = setup();
    const first = await s.service.join_queue(A, 'video_games');
    expect(first).toMatchObject({ status: 'searching', waited_s: 0, bot_offer: false, players_searching: 1 });
    s.time.advance(21_000);
    expect(await s.service.poll_queue(A)).toMatchObject({ status: 'searching', bot_offer: true, waited_s: 21 });
    const second = await s.service.join_queue(B, null);
    expect(second.status).toBe('matched');
    expect(await s.service.poll_queue(A)).toMatchObject({ status: 'matched', match_id: second.match_id });
    const match = s.store.matches.get(second.match_id!)!;
    expect(match).toMatchObject({ kind: 'human', theme: 'video_games', status: 'countdown', start_title: 'Minecraft', target_title: 'Japan', pin_date: '2026-12-02' });
    expect(match.ends_at.getTime() - match.starts_at.getTime()).toBe(300_000);
    expect(match.starts_at.getTime() - s.time.now().getTime()).toBe(5_000);
    expect(s.store.queue.size).toBe(0);
    // already in a match: joining returns it instead of queueing
    expect(await s.service.join_queue(A, null)).toMatchObject({ status: 'matched', match_id: second.match_id });
    await s.service.leave_queue(A);
    expect(await s.service.poll_queue(B)).toMatchObject({ status: 'matched' });
  });

  it('drops queue entries that stopped polling', async () => {
    const s = setup();
    await s.service.join_queue(A, null);
    s.time.advance(16_000);
    await s.service.join_queue(B, null);
    expect(s.store.queue.has(A.user_id)).toBe(false);
    expect(await s.service.poll_queue(A)).toMatchObject({ status: 'idle' });
  });

  it('goes live after the countdown, ends by arrival and rates both players (Glicko-2, one period)', async () => {
    const s = setup();
    const { match_id, players } = await paired(s);
    const view = await s.service.get_match(A, match_id);
    expect(view).toMatchObject({ status: 'countdown', my_attempt_id: players[0].attempt_id, result: null });
    expect(view.players.map((p) => [p.nickname, p.is_me, p.rank.rank_id])).toEqual([
      ['alice', true, 'unranked'],
      ['bob', false, 'unranked'],
    ]);
    s.time.advance(6000);
    expect((await s.service.get_match(A, match_id)).status).toBe('live');

    await s.hooks.after_move(duel_attempt(players[1], { hops: 1, current_title: 'Nintendo Switch' }));
    await new Promise((resolve) => setImmediate(resolve));
    expect(s.store.player(match_id, 1)).toMatchObject({ clicks: 1, proximity: 'one_click' });
    await s.hooks.after_move(duel_attempt(players[1], { hops: 2, current_title: 'Japan', status: 'won' }));

    const done = await s.service.get_match(B, match_id);
    expect(done.status).toBe('finished');
    expect(done.result).toMatchObject({ winner_slot: 1, reason: 'arrived', my_result: 'win' });
    expect(done.result!.my_delta).toBeGreaterThan(0);
    expect(done.result!.my_rank_after.label).toBe('Placement 1/5');
    expect(done.result!.routes).toHaveLength(2);
    expect(s.store.attempts.get(players[0].attempt_id!)!.status).toBe('lost');

    const expected = rate_player({ rating: 1200, rd: 350, vol: 0.06 }, { rating: 1200, rd: 350, vol: 0.06 }, 'win', false);
    expect(s.store.ratings.get(B.user_id)).toMatchObject({ games: 1, wins: 1, placement_left: 4, rating: expected.after.rating });
    expect(s.store.ratings.get(A.user_id)).toMatchObject({ games: 1, losses: 1, placement_left: 4 });

    expect(payloads(s.store)).toEqual([
      expect.objectContaining({ user_id: A.user_id, nickname: 'alice', result: 'loss', opponent_kind: 'human', opponent_nickname: 'bob', reason: 'arrived', rank_id: 'unranked' }),
      expect.objectContaining({ user_id: B.user_id, result: 'win', opponent_nickname: 'alice', clicks: 2, delta: expected.delta }),
    ]);
    expect(s.outbox.nudges).toBe(1);
    // finishing again is a no-op
    expect(await s.service.finish(match_id, { kind: 'time' })).toBe(false);
  });

  it('time end: better proximity wins, equal is a draw', async () => {
    const s = setup();
    const { match_id } = await paired(s);
    Object.assign(s.store.player(match_id, 0), { proximity: 'two_clicks', clicks: 2 });
    s.store.player(match_id, 1).clicks = 1;
    s.time.advance(306_000);
    await s.service.tick();
    let match = s.store.matches.get(match_id)!;
    expect(match).toMatchObject({ status: 'finished', winner_slot: 0, result_reason: 'time' });

    const s2 = setup();
    const second = await paired(s2);
    s2.store.player(second.match_id, 0).clicks = 3;
    s2.store.player(second.match_id, 1).clicks = 1;
    s2.time.advance(306_000);
    const view = await s2.service.get_match(A, second.match_id);
    match = s2.store.matches.get(second.match_id)!;
    expect(match).toMatchObject({ winner_slot: null, result_reason: 'draw' });
    expect(view.result).toMatchObject({ my_result: 'draw', reason: 'draw', winner_slot: null });
    expect(payloads(s2.store).map((p) => p.result)).toEqual(['draw', 'draw']);
  });

  it('forfeits a player whose heartbeat stopped for 30 s, and on request', async () => {
    const s = setup();
    const { match_id, players } = await paired(s);
    s.time.advance(5000);
    await duel_move(s, players[0], 1, 'Nintendo Switch');
    for (let i = 0; i < 4; i += 1) {
      s.time.advance(10_000);
      await s.service.get_match(A, match_id); // only alice keeps polling
    }
    await s.service.tick();
    expect(s.store.matches.get(match_id)).toMatchObject({ status: 'finished', winner_slot: 0, result_reason: 'forfeit' });
    expect(s.store.attempts.get(players[1].attempt_id!)!.status).toBe('abandoned');
    expect(s.store.attempts.get(players[0].attempt_id!)!.status).toBe('expired');

    const s2 = setup();
    const m2 = await paired(s2);
    s2.time.advance(6000);
    await duel_move(s2, m2.players[1], 1, 'Nintendo Switch');
    const state = await s2.service.forfeit(A, m2.match_id);
    expect(state.result).toMatchObject({ my_result: 'loss', reason: 'forfeit', winner_slot: 1, rated: true });
    expect(state.result!.my_delta).toBeLessThan(0);
  });

  it('bot match: labelled WikiBot, half-weight rating change, events with opponent_kind bot', async () => {
    const s = setup();
    const scheduled: string[] = [];
    s.service.set_bot_listener({ schedule_match: (m) => scheduled.push(m.match_id) });
    await s.service.join_queue(A, 'pop_culture');
    const state = await s.service.start_bot_match(A, null);
    expect(scheduled).toEqual([state.id]);
    expect(s.store.queue.size).toBe(0);
    expect(state).toMatchObject({ kind: 'bot', theme: 'pop_culture' });
    const bot = state.players[1];
    expect(bot).toMatchObject({ kind: 'bot', nickname: 'wikibot', display_name: 'WikiBot', avatar_url: '/images/wikibot.svg', is_me: false });
    const skill = bot_skill(1200);
    expect(s.store.matches.get(state.id)).toMatchObject({ bot_skill: skill, bot_offset: bot_offset(skill) });
    expect(bot.rank.display_rating).toBe(1200 + bot_offset(skill) - 120);

    s.time.advance(10_000);
    Object.assign(s.store.player(state.id, 1), { proximity: 'one_click', clicks: 1 });
    await s.service.forfeit(A, state.id);
    const expected = rate_player({ rating: 1200, rd: 350, vol: 0.06 }, bot_rating(1200, bot_offset(skill)), 'loss', true);
    const full = rate_player({ rating: 1200, rd: 350, vol: 0.06 }, bot_rating(1200, bot_offset(skill)), 'loss', false);
    const rating = s.store.ratings.get(A.user_id)!;
    expect(rating.rating).toBeCloseTo(expected.after.rating, 9);
    expect(1200 - rating.rating).toBeCloseTo((1200 - full.after.rating) / 2, 9);
    expect(payloads(s.store)).toEqual([expect.objectContaining({ result: 'loss', opponent_kind: 'bot', opponent_nickname: 'wikibot', opponent_user_id: null })]);
    expect(s.store.player(state.id, 1).result).toBe('win');
  });

  it('a duel abandon through the attempt endpoint forfeits the match', async () => {
    const s = setup();
    const { match_id, players } = await paired(s);
    s.time.advance(6000);
    await duel_move(s, players[1], 1, 'Nintendo Switch');
    await s.hooks.after_abandon(duel_attempt(players[0], { status: 'abandoned' }));
    expect(s.store.matches.get(match_id)).toMatchObject({ status: 'finished', winner_slot: 1, result_reason: 'forfeit', rated: true });
  });

  it('only participants can see a match', async () => {
    const s = setup();
    const { match_id } = await paired(s);
    await expect(s.service.get_match({ user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nickname: 'eve' }, match_id)).rejects.toThrow('match not found');
  });

  // ---------------------------------------------------------------- review fixes (2026-12-02)
  it('A1: a poll while the pair is being fetched still answers searching, then matched (entries taken with the match)', async () => {
    const s = setup();
    await s.service.join_queue(A, null);
    const hold = gate();
    s.knowledge.pair_gate = hold.promise;
    const joining = s.service.join_queue(B, null);
    await flush();
    expect(s.knowledge.pair_calls).toBe(1);
    expect(s.store.queue.size).toBe(2); // nothing taken yet
    expect(await s.service.poll_queue(A)).toMatchObject({ status: 'searching' });
    hold.open();
    const second = await joining;
    expect(second.status).toBe('matched');
    expect(await s.service.poll_queue(A)).toMatchObject({ status: 'matched', match_id: second.match_id });
    expect(s.store.queue.size).toBe(0);
  });

  it('A2: five concurrent WikiBot starts create one match; a start during a pairing returns the paired match', async () => {
    const s = setup();
    const states = await Promise.all([1, 2, 3, 4, 5].map(() => s.service.start_bot_match(A, null)));
    expect(new Set(states.map((st) => st.id)).size).toBe(1);
    expect(s.store.bot_match_count).toBe(1);
    expect(s.knowledge.pair_calls).toBe(1);

    const s2 = setup();
    await s2.service.join_queue(A, null);
    const hold = gate();
    s2.knowledge.pair_gate = hold.promise;
    const joining = s2.service.join_queue(B, null); // pairing waits on knowledge_service
    const bot_start = s2.service.start_bot_match(A, null); // and so does A's WikiBot start
    await flush();
    hold.open();
    const [queued, bot_state] = await Promise.all([joining, bot_start]);
    const open = [...s2.store.matches.values()].filter((m) => m.status !== 'finished');
    expect(open).toHaveLength(1);
    expect(bot_state.id).toBe(open[0].match_id);
    if (open[0].kind === 'bot') {
      // the WikiBot match won: B stays queued (A's entry is gone), no second match for A
      expect(queued.status).toBe('searching');
      expect(s2.store.queue.has(B.user_id)).toBe(true);
    } else {
      expect(queued).toMatchObject({ status: 'matched', match_id: open[0].match_id });
    }
  });

  it('A3: simultaneous arrival goes to the earlier real arrival, and the later attempt is turned into a loss', async () => {
    const s = setup();
    const { match_id, players } = await paired(s);
    s.time.advance(10_000);
    const early = new Date(s.time.now().getTime() - 300);
    // bob's move committed first (300 ms earlier), but alice's hook grabs the match lock first
    Object.assign(s.store.attempts.get(players[1].attempt_id!)!, { hops: 3, status: 'won', finished_at: early });
    await duel_move(s, players[0], 4, 'Japan', true);
    const match = s.store.matches.get(match_id)!;
    expect(match).toMatchObject({ status: 'finished', winner_slot: 1, winner_user_id: B.user_id, result_reason: 'arrived' });
    expect(s.store.attempts.get(players[0].attempt_id!)!.status).toBe('lost');
    expect(s.store.attempts.get(players[1].attempt_id!)!.status).toBe('won');
    expect(payloads(s.store).find((p) => p.user_id === A.user_id)).toMatchObject({ result: 'loss' });
  });

  it('A4: a pair whose entry vanished before the take writes nothing and keeps the other player queued', async () => {
    const s = setup();
    await s.service.join_queue(A, null);
    const hold = gate();
    s.knowledge.pair_gate = hold.promise;
    const joining = s.service.join_queue(B, null);
    await flush();
    await s.service.leave_queue(A); // A leaves while the pair is fetched
    hold.open();
    expect((await joining).status).toBe('searching');
    expect(s.store.matches.size).toBe(0);
    expect(s.store.queue.has(B.user_id)).toBe(true);
  });

  it('A5a: summaries are stored on the match at creation, and a slow knowledge_service never holds a poll', async () => {
    const s = setup();
    const { match_id } = await paired(s);
    expect(s.store.matches.get(match_id)!.target_summary).toMatchObject({ title: 'Japan', display_title: '<i>Japan</i>' });
    const calls = s.summary_calls.length;
    const view = await s.service.get_match(A, match_id);
    expect(view.target).toMatchObject({ display_title: '<i>Japan</i>', description: 'about Japan' });
    expect(s.summary_calls.length).toBe(calls); // served from the row

    const s2 = setup();
    const hold = gate();
    s2.knowledge.summary_gate = hold.promise;
    const second = await paired(s2); // created with null summaries after the short wait
    expect(s2.store.matches.get(second.match_id)!.start_summary).toBeNull();
    const started = Date.now();
    const slow = await s2.service.get_match(A, second.match_id);
    expect(Date.now() - started).toBeLessThan(2500);
    expect(slow.start).toMatchObject({ title: 'Minecraft', display_title: 'Minecraft' });
    hold.open();
    await flush();
    await s2.service.get_match(A, second.match_id);
    expect(s2.store.saved_summaries).toBeGreaterThan(0);
  }, 10_000);

  it('A5b: heartbeats from before a restart are not held against players', async () => {
    const s = setup();
    const { match_id, players } = await paired(s);
    s.time.advance(6000);
    await duel_move(s, players[0], 1, 'Nintendo Switch');
    // the process restarts 40 s later: nobody could poll in between
    s.time.advance(40_000);
    const rebooted = new arena_service(
      s.store as unknown as arena_store,
      s.knowledge as unknown as knowledge_client,
      { cards: async () => new Map() } as unknown as arena_cards_client,
      s.time as unknown as clock,
      { nudge() {} } as unknown as outbox_dispatcher,
      new duel_hooks(),
      { arena_loop_enabled: false, wiki_lang: 'en', arena_bot_think_scale: 1 } as app_config,
    );
    await rebooted.tick();
    expect(s.store.matches.get(match_id)!.status).toBe('live');
    // still nobody polling 30 s after the restart: now it is a forfeit
    s.time.advance(31_000);
    await rebooted.tick();
    expect(s.store.matches.get(match_id)!.status).toBe('finished');
  });

  it('A6: the tick finishes a match whose duel hook failed (won attempt -> arrival, abandoned -> forfeit)', async () => {
    const s = setup();
    const { match_id, players } = await paired(s);
    s.time.advance(8000);
    Object.assign(s.store.attempts.get(players[1].attempt_id!)!, { hops: 2, status: 'won', finished_at: s.time.now() });
    s.store.player(match_id, 1).clicks = 2;
    await s.service.tick();
    expect(s.store.matches.get(match_id)).toMatchObject({ status: 'finished', winner_slot: 1, result_reason: 'arrived' });

    const s2 = setup();
    const m2 = await paired(s2);
    s2.time.advance(8000);
    await duel_move(s2, m2.players[1], 1, 'Nintendo Switch');
    s2.store.attempts.get(m2.players[0].attempt_id!)!.status = 'abandoned';
    await s2.service.tick();
    expect(s2.store.matches.get(m2.match_id)).toMatchObject({ status: 'finished', winner_slot: 1, result_reason: 'forfeit' });
  });

  it('A7: a move resets the stale proximity; at time end a player who never clicked loses to one who tried', async () => {
    const s = setup();
    const { match_id, players } = await paired(s);
    s.time.advance(6000);
    await duel_move(s, players[0], 1, 'Nintendo Switch');
    await flush();
    expect(s.store.player(match_id, 0).proximity).toBe('one_click');
    s.knowledge.arena_proximity = (() => new Promise(() => undefined)) as never; // next measurement never arrives
    await duel_move(s, players[0], 2, 'Tokyo Tower');
    expect(s.store.player(match_id, 0)).toMatchObject({ clicks: 2, proximity: 'far' });
    s.time.advance(300_000);
    await s.service.tick();
    expect(s.store.matches.get(match_id)).toMatchObject({ status: 'finished', winner_slot: 0, result_reason: 'time' });
  });

  it('A8: a knowledge outage keeps the players queued (pairing and WikiBot start)', async () => {
    const s = setup();
    s.knowledge.pair_down = true;
    await s.service.join_queue(A, 'general');
    expect((await s.service.join_queue(B, null)).status).toBe('searching');
    expect(s.store.queue.size).toBe(2);
    await expect(s.service.start_bot_match(A, null)).rejects.toThrow('unavailable');
    expect(s.store.queue.get(A.user_id)).toMatchObject({ theme: 'general' });
    s.knowledge.pair_down = false;
    s.time.advance(1000);
    expect((await s.service.poll_queue(B)).status).toBe('matched');
  });

  it('A10: the lifecycle tick does not wait for pairing', async () => {
    const s = setup();
    await s.service.join_queue(A, null);
    s.knowledge.pair_gate = new Promise(() => undefined); // knowledge_service hangs forever
    await s.store.upsert_queue_entry(B.user_id, null, 1200, s.time.now());
    await s.service.tick();
    await s.service.tick(); // even tick: pairing starts in the background
    await s.service.tick();
    expect(s.knowledge.pair_calls).toBe(1);
  });

  it('A11a: a forfeit during the countdown or before anybody clicked is an unrated no contest', async () => {
    const s = setup();
    const { match_id } = await paired(s);
    const state = await s.service.forfeit(A, match_id);
    expect(state).toMatchObject({ status: 'finished', rated: false });
    expect(state.result).toMatchObject({ reason: 'cancelled', my_result: 'draw', my_delta: 0, winner_slot: null, rated: false });
    expect(state.result!.my_rank_after.label).toBe('Placement 0/5');
    expect(s.store.ratings.get(A.user_id)).toMatchObject({ games: 0, placement_left: 5, rating: 1200 });
    expect(s.store.ratings.get(B.user_id)).toMatchObject({ games: 0, placement_left: 5 });
    expect(s.store.outbox).toHaveLength(0);
    expect(s.store.seats.size).toBe(0);

    const s2 = setup();
    const m2 = await paired(s2);
    s2.time.advance(9000); // live, nobody clicked yet
    await s2.service.forfeit(B, m2.match_id);
    expect(s2.store.matches.get(m2.match_id)).toMatchObject({ result_reason: 'cancelled', rated: false, winner_slot: null });
    expect(s2.store.outbox).toHaveLength(0);
  });

  it('A11b: after 20 rated WikiBot matches in a UTC day the next ones are played unrated', async () => {
    const s = setup();
    for (let i = 0; i < 20; i += 1) {
      const st = await s.service.start_bot_match(A, null);
      expect(st.rated).toBe(true);
      s.store.matches.get(st.id)!.status = 'finished';
      s.store.seats.clear();
    }
    const capped = await s.service.start_bot_match(A, null);
    expect(capped.rated).toBe(false);
    const before = { ...s.store.ratings.get(A.user_id)! };
    s.time.advance(10_000);
    s.store.player(capped.id, 1).clicks = 1;
    const done = await s.service.forfeit(A, capped.id);
    expect(done.result).toMatchObject({ reason: 'forfeit', my_result: 'loss', my_delta: 0, rated: false });
    expect(s.store.ratings.get(A.user_id)).toEqual(before);
    expect(payloads(s.store)).toEqual([expect.objectContaining({ result: 'loss', rated: false, delta: 0 })]);
    // a new UTC day resets the cap
    s.time.current = new Date('2026-12-03T00:00:05.000Z');
    expect((await s.service.start_bot_match(A, null)).rated).toBe(true);
  });

  it("A12: never pairs on today's (or a future) daily: draws again, and gives up after three dailies", async () => {
    const s = setup();
    s.store.upcoming_dailies = [['Minecraft', 'Japan']];
    s.knowledge.pairs = [
      { start_title: 'Minecraft', target_title: 'Japan' },
      { start_title: 'Pac-Man', target_title: 'Rembrandt' },
    ];
    const st = await s.service.start_bot_match(A, null);
    expect(st.start.title).toBe('Pac-Man');
    expect(s.knowledge.pair_calls).toBe(2);
    await expect(s.service.start_bot_match(B, null)).rejects.toThrow('no arena race available');
    expect(s.knowledge.pair_calls).toBe(5);
  });
});
