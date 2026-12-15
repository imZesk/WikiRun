import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { insert_outbox_event, type new_outbox_event } from '../outbox/outbox_events.js';
import type { proximity, result_reason } from './arena_rules.js';

// Raw-SQL persistence of the arena tables (migrations arena_1796342400000, arena_integrity_1796428800000). Mocked in unit tests.

/** Article summary cached on the match row at creation (same shape as the match state's start/target). */
export interface stored_summary {
  title: string;
  display_title: string;
  description: string | null;
  extract: string | null;
  thumbnail_url: string | null;
}

export interface match_row {
  match_id: string;
  kind: 'human' | 'bot';
  theme: string | null;
  challenge_id: string;
  start_title: string;
  target_title: string;
  start_revision: number | null;
  target_revision: number | null;
  shortest_hops: number | null;
  pin_date: string;
  status: 'countdown' | 'live' | 'finished';
  starts_at: Date;
  ends_at: Date;
  finished_at: Date | null;
  winner_slot: 0 | 1 | null;
  winner_user_id: string | null;
  result_reason: result_reason | null;
  bot_skill: number | null;
  bot_offset: number | null;
  /** false: WikiBot match over the daily cap, or a no-contest match; never changes ratings */
  rated: boolean;
  start_summary: stored_summary | null;
  target_summary: stored_summary | null;
  created_at: Date;
}

/** What the arena needs to know about a human's duel attempt (repairs and arrival order). */
export interface duel_attempt_row {
  attempt_id: string;
  status: string;
  hops: number;
  finished_at: Date | null;
}

export interface player_row {
  match_id: string;
  slot: 0 | 1;
  user_id: string | null;
  kind: 'human' | 'bot';
  attempt_id: string | null;
  current_title: string;
  clicks: number;
  proximity: proximity;
  arrived_at: Date | null;
  last_seen_at: Date;
  rating_before: number | null;
  rating_after: number | null;
  display_before: number | null;
  display_after: number | null;
  placement_before: number | null;
  placement_after: number | null;
  delta: number | null;
  result: 'win' | 'loss' | 'draw' | null;
  // joined from app_user (null for the bot)
  nickname: string | null;
  country_code: string | null;
}

export interface rating_row {
  user_id: string;
  rating: number;
  rd: number;
  vol: number;
  display_rating: number;
  best_display_rating: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  placement_left: number;
}

export interface queue_row {
  user_id: string;
  theme: string | null;
  rating: number;
  joined_at: Date;
  last_poll_at: Date;
}

export interface bot_move_row {
  match_id: string;
  seq: number;
  from_title: string;
  to_title: string;
  to_display_title: string;
  reason: string;
  source: string;
  accepted_at: Date;
}

export interface human_move_row {
  attempt_id: string;
  sequence: number;
  from_title: string;
  to_title: string;
  accepted_at: Date;
}

export interface leaderboard_db_row extends rating_row {
  nickname: string;
  country_code: string | null;
}

export interface history_db_row {
  match_id: string;
  kind: 'human' | 'bot';
  finished_at: Date;
  start_title: string;
  target_title: string;
  result: 'win' | 'loss' | 'draw' | null;
  delta: number | null;
  placement: boolean;
  rated: boolean;
  reason: result_reason | null;
  clicks: number;
  opponent_kind: 'human' | 'bot';
  opponent_user_id: string | null;
  opponent_nickname: string | null;
  opponent_clicks: number;
}

export interface new_match {
  match: Omit<match_row, 'finished_at' | 'winner_slot' | 'winner_user_id' | 'result_reason' | 'created_at'>;
  challenge: {
    challenge_id: string;
    theme: string;
    wiki_lang: string;
    start_title: string;
    target_title: string;
    rules_version: number;
    duration_s: number;
    shortest_hops: number;
    shortest_path: string[];
  };
  players: Array<{ slot: 0 | 1; user_id: string | null; kind: 'human' | 'bot'; attempt_id: string | null }>;
}

type runner = Pick<DataSource, 'query'> | Pick<EntityManager, 'query'>;

const PLAYER_SELECT = `
  SELECT p.*, u.nickname, u.country_code
    FROM arena_match_player p LEFT JOIN app_user u ON u.user_id = p.user_id`;

function to_match(row: Record<string, unknown>): match_row {
  return {
    match_id: String(row.match_id),
    kind: row.kind as match_row['kind'],
    theme: (row.theme as string | null) ?? null,
    challenge_id: String(row.challenge_id),
    start_title: String(row.start_title),
    target_title: String(row.target_title),
    start_revision: row.start_revision === null ? null : Number(row.start_revision),
    target_revision: row.target_revision === null ? null : Number(row.target_revision),
    shortest_hops: row.shortest_hops === null ? null : Number(row.shortest_hops),
    pin_date: String(row.pin_date),
    status: row.status as match_row['status'],
    starts_at: new Date(row.starts_at as string),
    ends_at: new Date(row.ends_at as string),
    finished_at: row.finished_at ? new Date(row.finished_at as string) : null,
    winner_slot: row.winner_slot === null ? null : (Number(row.winner_slot) as 0 | 1),
    winner_user_id: (row.winner_user_id as string | null) ?? null,
    result_reason: (row.result_reason as result_reason | null) ?? null,
    bot_skill: row.bot_skill === null ? null : Number(row.bot_skill),
    bot_offset: row.bot_offset === null ? null : Number(row.bot_offset),
    rated: row.rated === undefined || row.rated === null ? true : Boolean(row.rated),
    start_summary: to_summary(row.start_summary),
    target_summary: to_summary(row.target_summary),
    created_at: new Date(row.created_at as string),
  };
}

function to_summary(value: unknown): stored_summary | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.title !== 'string') return null;
  const text = (x: unknown) => (typeof x === 'string' ? x : null);
  return { title: v.title, display_title: text(v.display_title) || v.title, description: text(v.description), extract: text(v.extract), thumbnail_url: text(v.thumbnail_url) };
}

function to_duel_attempt(row: Record<string, unknown>): duel_attempt_row {
  return {
    attempt_id: String(row.attempt_id),
    status: String(row.status),
    hops: Number(row.hops ?? 0),
    finished_at: row.finished_at ? new Date(row.finished_at as string) : null,
  };
}

const num_or_null = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

function to_player(row: Record<string, unknown>): player_row {
  return {
    match_id: String(row.match_id),
    slot: Number(row.slot) as 0 | 1,
    user_id: (row.user_id as string | null) ?? null,
    kind: row.kind as player_row['kind'],
    attempt_id: (row.attempt_id as string | null) ?? null,
    current_title: String(row.current_title),
    clicks: Number(row.clicks),
    proximity: row.proximity as proximity,
    arrived_at: row.arrived_at ? new Date(row.arrived_at as string) : null,
    last_seen_at: new Date(row.last_seen_at as string),
    rating_before: num_or_null(row.rating_before),
    rating_after: num_or_null(row.rating_after),
    display_before: num_or_null(row.display_before),
    display_after: num_or_null(row.display_after),
    placement_before: num_or_null(row.placement_before),
    placement_after: num_or_null(row.placement_after),
    delta: num_or_null(row.delta),
    result: (row.result as player_row['result']) ?? null,
    nickname: (row.nickname as string | null) ?? null,
    country_code: (row.country_code as string | null) ?? null,
  };
}

function to_rating(row: Record<string, unknown>): rating_row {
  return {
    user_id: String(row.user_id),
    rating: Number(row.rating),
    rd: Number(row.rd),
    vol: Number(row.vol),
    display_rating: Number(row.display_rating),
    best_display_rating: Number(row.best_display_rating),
    games: Number(row.games),
    wins: Number(row.wins),
    losses: Number(row.losses),
    draws: Number(row.draws),
    placement_left: Number(row.placement_left),
  };
}

/** Operations available inside one arena transaction. */
export class arena_tx {
  constructor(private readonly manager: EntityManager) {}

  async lock_match(match_id: string): Promise<match_row | null> {
    const rows = (await this.manager.query('SELECT * FROM arena_match WHERE match_id = $1 FOR UPDATE', [match_id])) as Record<string, unknown>[];
    return rows[0] ? to_match(rows[0]) : null;
  }

  async players(match_id: string): Promise<player_row[]> {
    const rows = (await this.manager.query(`${PLAYER_SELECT} WHERE p.match_id = $1 ORDER BY p.slot`, [match_id])) as Record<string, unknown>[];
    return rows.map(to_player);
  }

  /** Locks (creating with defaults when missing) the rating rows of the given users, in user_id order. */
  async lock_ratings(user_ids: string[]): Promise<Map<string, rating_row>> {
    const ids = [...new Set(user_ids)].sort();
    if (ids.length === 0) return new Map();
    await this.manager.query(
      `INSERT INTO arena_rating (user_id) SELECT unnest($1::uuid[]) ON CONFLICT (user_id) DO NOTHING`,
      [ids],
    );
    const rows = (await this.manager.query(
      'SELECT * FROM arena_rating WHERE user_id = ANY($1::uuid[]) ORDER BY user_id FOR UPDATE',
      [ids],
    )) as Record<string, unknown>[];
    return new Map(rows.map((row) => [String(row.user_id), to_rating(row)]));
  }

  async save_rating(row: rating_row, now: Date): Promise<void> {
    await this.manager.query(
      `UPDATE arena_rating SET rating = $2, rd = $3, vol = $4, display_rating = $5, best_display_rating = $6, games = $7,
              wins = $8, losses = $9, draws = $10, placement_left = $11, updated_at = $12
        WHERE user_id = $1`,
      [row.user_id, row.rating, row.rd, row.vol, row.display_rating, row.best_display_rating, row.games, row.wins, row.losses,
        row.draws, row.placement_left, now],
    );
  }

  async save_player_result(
    match_id: string,
    slot: number,
    fields: Pick<player_row, 'rating_before' | 'rating_after' | 'display_before' | 'display_after' | 'placement_before' | 'placement_after' | 'delta' | 'result'>,
  ): Promise<void> {
    await this.manager.query(
      `UPDATE arena_match_player SET rating_before = $3, rating_after = $4, display_before = $5, display_after = $6,
              placement_before = $7, placement_after = $8, delta = $9, result = $10
        WHERE match_id = $1 AND slot = $2`,
      [match_id, slot, fields.rating_before, fields.rating_after, fields.display_before, fields.display_after,
        fields.placement_before, fields.placement_after, fields.delta, fields.result],
    );
  }

  /** Finishes the match and frees both players' open seats (same transaction). */
  async finish_match(match_id: string, now: Date, winner_slot: number | null, winner_user_id: string | null, reason: result_reason, rated: boolean): Promise<void> {
    await this.manager.query(
      `UPDATE arena_match SET status = 'finished', finished_at = $2, winner_slot = $3, winner_user_id = $4, result_reason = $5, rated = $6
        WHERE match_id = $1`,
      [match_id, now, winner_slot, winner_user_id, reason, rated],
    );
    await this.manager.query('DELETE FROM arena_open_seat WHERE match_id = $1', [match_id]);
  }

  /**
   * Duel attempts of the given ids, locked inside the match transaction: a move that is being committed right now is
   * waited for, so arrival order and click counts are the committed ones.
   */
  async duel_attempts(attempt_ids: string[]): Promise<duel_attempt_row[]> {
    if (attempt_ids.length === 0) return [];
    const rows = (await this.manager.query(
      'SELECT attempt_id, status, hops, finished_at FROM attempt WHERE attempt_id = ANY($1::uuid[]) ORDER BY attempt_id FOR UPDATE',
      [attempt_ids],
    )) as Record<string, unknown>[];
    return rows.map(to_duel_attempt);
  }

  /**
   * The loser of an arrival: an active attempt is closed as lost, and one that also reached the target (it arrived
   * second) is turned into a loss too, keeping its own finish time.
   */
  async close_as_lost(attempt_id: string, finished_at: Date, elapsed_ms: number): Promise<void> {
    await this.manager.query(
      `UPDATE attempt SET status = 'lost', score = 0,
              finished_at = CASE WHEN status = 'active' THEN $2 ELSE finished_at END,
              elapsed_ms = CASE WHEN status = 'active' THEN $3 ELSE elapsed_ms END,
              version = version + 1
        WHERE attempt_id = $1 AND status IN ('active', 'won')`,
      [attempt_id, finished_at, elapsed_ms],
    );
  }

  /** Rated WikiBot matches the user started since `since` (daily cap; open ones count too). */
  async count_rated_bot_matches(user_id: string, since: Date): Promise<number> {
    const rows = (await this.manager.query(
      `SELECT count(*)::int AS n FROM arena_match m JOIN arena_match_player p ON p.match_id = m.match_id
        WHERE m.kind = 'bot' AND m.rated AND m.created_at >= $2 AND p.user_id = $1`,
      [user_id, since],
    )) as Array<{ n: number }>;
    return Number(rows[0]?.n ?? 0);
  }
  /** Closes a still-active duel attempt (no attempt_finished event: duel attempts are reported by the arena). */
  async close_attempt(attempt_id: string, status: 'lost' | 'expired' | 'abandoned', finished_at: Date, elapsed_ms: number): Promise<void> {
    await this.manager.query(
      `UPDATE attempt SET status = $2, score = 0, finished_at = $3, elapsed_ms = $4, version = version + 1
        WHERE attempt_id = $1 AND status = 'active'`,
      [attempt_id, status, finished_at, elapsed_ms],
    );
  }

  async insert_bot_move(move: bot_move_row): Promise<void> {
    await this.manager.query(
      `INSERT INTO arena_bot_move (match_id, seq, from_title, to_title, to_display_title, reason, source, accepted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [move.match_id, move.seq, move.from_title, move.to_title, move.to_display_title.slice(0, 1024), move.reason.slice(0, 240), move.source,
        move.accepted_at],
    );
  }

  async update_progress(match_id: string, slot: number, fields: { clicks: number; current_title: string; proximity?: proximity; arrived_at?: Date | null }): Promise<void> {
    await this.manager.query(
      `UPDATE arena_match_player SET clicks = $3, current_title = $4, proximity = COALESCE($5, proximity), arrived_at = COALESCE($6, arrived_at)
        WHERE match_id = $1 AND slot = $2`,
      [match_id, slot, fields.clicks, fields.current_title, fields.proximity ?? null, fields.arrived_at ?? null],
    );
  }

  insert_outbox_event(event: new_outbox_event): Promise<void> {
    return insert_outbox_event(this.manager, event);
  }

  /**
   * Pairing: locks the queue entries and removes them only when all of them are still there. False (nothing removed)
   * when one of them is gone (left, went stale or was paired elsewhere).
   */
  async take_queue_entries(user_ids: string[]): Promise<boolean> {
    const ids = [...new Set(user_ids)].sort();
    const present = (await this.manager.query('SELECT user_id FROM arena_queue_entry WHERE user_id = ANY($1::uuid[]) ORDER BY user_id FOR UPDATE', [
      ids,
    ])) as unknown[];
    if (present.length !== ids.length) return false;
    await this.manager.query('DELETE FROM arena_queue_entry WHERE user_id = ANY($1::uuid[])', [ids]);
    return true;
  }

  async delete_queue_entries(user_ids: string[]): Promise<void> {
    if (user_ids.length === 0) return;
    await this.manager.query('DELETE FROM arena_queue_entry WHERE user_id = ANY($1::uuid[])', [user_ids]);
  }

  /** Users among the given ones that already sit in an unfinished match. */
  async seated_users(user_ids: string[]): Promise<string[]> {
    if (user_ids.length === 0) return [];
    const rows = (await this.manager.query('SELECT user_id FROM arena_open_seat WHERE user_id = ANY($1::uuid[])', [user_ids])) as Array<{
      user_id: string;
    }>;
    return rows.map((row) => String(row.user_id));
  }

  async lock_queue(): Promise<void> {
    // one pairing round at a time across replicas
    await this.manager.query('SELECT pg_advisory_xact_lock(724601)');
  }

  /**
   * Inserts the duel challenge, the human attempts, the match, its players and one open seat per human. The seat's
   * primary key makes a second unfinished match for the same user fail with a unique violation (arena_open_seat_pkey).
   */
  async insert_match(input: new_match): Promise<void> {
    const c = input.challenge;

    await this.manager.query(
      `INSERT INTO challenge (challenge_id, utc_date, mode, theme, wiki_lang, start_title, target_title, rules_version, duration_s,
                              shortest_hops, shortest_path, created_at)
       VALUES ($1, NULL, 'duel', $2, $3, $4, $5, $6, $7, $8, $9::jsonb, now())`,
      [c.challenge_id, c.theme, c.wiki_lang, c.start_title, c.target_title, c.rules_version, c.duration_s, c.shortest_hops,
        JSON.stringify(c.shortest_path)],
    );
    const m = input.match;
    for (const p of input.players) {
      if (p.attempt_id && p.user_id) {
        await this.manager.query(
          `INSERT INTO attempt (attempt_id, user_id, challenge_id, mode, current_title, status, started_at, hops, version, hints_used)
           VALUES ($1, $2, $3, 'duel', $4, 'active', $5, 0, 0, 0)`,
          [p.attempt_id, p.user_id, c.challenge_id, c.start_title, m.starts_at],
        );
      }
    }
    await this.manager.query(
      `INSERT INTO arena_match (match_id, kind, theme, challenge_id, start_title, target_title, start_revision, target_revision,
                                shortest_hops, pin_date, status, starts_at, ends_at, bot_skill, bot_offset, rated, start_summary,
                                target_summary)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::jsonb, $18::jsonb)`,
      [m.match_id, m.kind, m.theme, m.challenge_id, m.start_title, m.target_title, m.start_revision, m.target_revision, m.shortest_hops,
        m.pin_date, m.status, m.starts_at, m.ends_at, m.bot_skill, m.bot_offset, m.rated,
        m.start_summary ? JSON.stringify(m.start_summary) : null, m.target_summary ? JSON.stringify(m.target_summary) : null],
    );
    for (const p of input.players) {
      // a user who already sits in an unfinished match fails here (unique violation): the whole transaction rolls back
      if (p.user_id) await this.manager.query('INSERT INTO arena_open_seat (user_id, match_id) VALUES ($1, $2)', [p.user_id, m.match_id]);
    }
    for (const p of input.players) {
      await this.manager.query(
        `INSERT INTO arena_match_player (match_id, slot, user_id, kind, attempt_id, current_title, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [m.match_id, p.slot, p.user_id, p.kind, p.attempt_id, m.start_title, m.starts_at],
      );
    }
  }
}

@Injectable()
export class arena_store {
  constructor(@InjectDataSource() private readonly data_source: DataSource) {}

  with_transaction<result_type>(work: (tx: arena_tx) => Promise<result_type>): Promise<result_type> {
    return this.data_source.transaction('READ COMMITTED', (manager) => work(new arena_tx(manager)));
  }

  private get db(): runner {
    return this.data_source;
  }

  async find_match(match_id: string): Promise<match_row | null> {
    const rows = (await this.db.query('SELECT * FROM arena_match WHERE match_id = $1', [match_id])) as Record<string, unknown>[];
    return rows[0] ? to_match(rows[0]) : null;
  }

  async find_players(match_id: string): Promise<player_row[]> {
    const rows = (await this.db.query(`${PLAYER_SELECT} WHERE p.match_id = $1 ORDER BY p.slot`, [match_id])) as Record<string, unknown>[];
    return rows.map(to_player);
  }

  async find_open_match_id(user_id: string): Promise<string | null> {
    const rows = (await this.db.query(
      `SELECT m.match_id FROM arena_match m JOIN arena_match_player p ON p.match_id = m.match_id
        WHERE p.user_id = $1 AND m.status <> 'finished' ORDER BY m.created_at DESC LIMIT 1`,
      [user_id],
    )) as Array<{ match_id: string }>;
    return rows[0]?.match_id ?? null;
  }

  async list_open_matches(): Promise<match_row[]> {
    const rows = (await this.db.query(`SELECT * FROM arena_match WHERE status <> 'finished' ORDER BY starts_at`)) as Record<string, unknown>[];
    return rows.map(to_match);
  }

  async set_live(match_id: string): Promise<void> {
    await this.db.query(`UPDATE arena_match SET status = 'live' WHERE match_id = $1 AND status = 'countdown'`, [match_id]);
  }

  async set_revisions(match_id: string, start_revision: number | null, target_revision: number | null): Promise<void> {
    await this.db.query(
      'UPDATE arena_match SET start_revision = COALESCE($2, start_revision), target_revision = COALESCE($3, target_revision) WHERE match_id = $1',
      [match_id, start_revision, target_revision],
    );
  }

  async touch_player(match_id: string, user_id: string, now: Date): Promise<void> {
    await this.db.query('UPDATE arena_match_player SET last_seen_at = GREATEST(last_seen_at, $3) WHERE match_id = $1 AND user_id = $2', [
      match_id,
      user_id,
      now,
    ]);
  }

  /**
   * Progress of a human player after a committed move (ignored if a later move already landed). The proximity of the
   * previous article no longer applies: it drops to 'far' until update_proximity measures the new one.
   */
  async record_human_move(match_id: string, slot: number, clicks: number, current_title: string, now: Date): Promise<void> {
    await this.db.query(
      `UPDATE arena_match_player SET clicks = $3, current_title = $4, proximity = 'far', last_seen_at = GREATEST(last_seen_at, $5)
        WHERE match_id = $1 AND slot = $2 AND clicks < $3`,
      [match_id, slot, clicks, current_title, now],
    );
  }

  /** Stores a proximity only while it still describes the player's latest click. */
  async set_proximity(match_id: string, slot: number, clicks: number, value: proximity, arrived_at: Date | null = null): Promise<void> {
    await this.db.query(
      `UPDATE arena_match_player SET proximity = $4, arrived_at = COALESCE(arrived_at, $5)
        WHERE match_id = $1 AND slot = $2 AND clicks = $3`,
      [match_id, slot, clicks, value, arrived_at],
    );
  }

  async save_summaries(match_id: string, start: stored_summary | null, target: stored_summary | null): Promise<void> {
    await this.db.query(
      `UPDATE arena_match SET start_summary = COALESCE(start_summary, $2::jsonb), target_summary = COALESCE(target_summary, $3::jsonb)
        WHERE match_id = $1`,
      [match_id, start ? JSON.stringify(start) : null, target ? JSON.stringify(target) : null],
    );
  }

  /** Duel attempts of the given ids (the tick repairs matches whose duel hooks failed). */
  async duel_attempts(attempt_ids: string[]): Promise<duel_attempt_row[]> {
    if (attempt_ids.length === 0) return [];
    const rows = (await this.db.query('SELECT attempt_id, status, hops, finished_at FROM attempt WHERE attempt_id = ANY($1::uuid[])', [
      attempt_ids,
    ])) as Record<string, unknown>[];
    return rows.map(to_duel_attempt);
  }

  /** True when (start, target) is the pair of a daily dated `from_date` or later: never offered in the arena. */
  async is_upcoming_daily_pair(start_title: string, target_title: string, from_date: string): Promise<boolean> {
    const rows = (await this.db.query(
      `SELECT 1 FROM challenge WHERE mode = 'daily' AND utc_date >= $3::date AND start_title = $1 AND target_title = $2 LIMIT 1`,
      [start_title, target_title, from_date],
    )) as unknown[];
    return rows.length > 0;
  }

  async find_player_by_attempt(attempt_id: string): Promise<player_row | null> {
    const rows = (await this.db.query(`${PLAYER_SELECT} WHERE p.attempt_id = $1`, [attempt_id])) as Record<string, unknown>[];
    return rows[0] ? to_player(rows[0]) : null;
  }

  async bot_moves(match_id: string): Promise<bot_move_row[]> {
    const rows = (await this.db.query('SELECT * FROM arena_bot_move WHERE match_id = $1 ORDER BY seq', [match_id])) as Record<string, unknown>[];
    return rows.map((row) => ({
      match_id: String(row.match_id),
      seq: Number(row.seq),
      from_title: String(row.from_title),
      to_title: String(row.to_title),
      to_display_title: String(row.to_display_title),
      reason: String(row.reason ?? ''),
      source: String(row.source),
      accepted_at: new Date(row.accepted_at as string),
    }));
  }

  async human_moves(attempt_ids: string[]): Promise<human_move_row[]> {
    if (attempt_ids.length === 0) return [];
    const rows = (await this.db.query(
      'SELECT attempt_id, sequence, from_title, to_title, accepted_at FROM move WHERE attempt_id = ANY($1::uuid[]) ORDER BY attempt_id, sequence',
      [attempt_ids],
    )) as Record<string, unknown>[];
    return rows.map((row) => ({
      attempt_id: String(row.attempt_id),
      sequence: Number(row.sequence),
      from_title: String(row.from_title),
      to_title: String(row.to_title),
      accepted_at: new Date(row.accepted_at as string),
    }));
  }

  // ---------------------------------------------------------------- ratings / profiles

  async find_rating(user_id: string): Promise<rating_row | null> {
    const rows = (await this.db.query('SELECT * FROM arena_rating WHERE user_id = $1', [user_id])) as Record<string, unknown>[];
    return rows[0] ? to_rating(rows[0]) : null;
  }

  async find_ratings(user_ids: string[]): Promise<Map<string, rating_row>> {
    if (user_ids.length === 0) return new Map();
    const rows = (await this.db.query('SELECT * FROM arena_rating WHERE user_id = ANY($1::uuid[])', [user_ids])) as Record<string, unknown>[];
    return new Map(rows.map((row) => [String(row.user_id), to_rating(row)]));
  }

  /** 1-based position among placed players by display rating (ties share the better position). */
  async display_position(display: number): Promise<number> {
    const rows = (await this.db.query('SELECT count(*)::int AS above FROM arena_rating WHERE placement_left = 0 AND display_rating > $1', [
      display,
    ])) as Array<{ above: number }>;
    return Number(rows[0]?.above ?? 0) + 1;
  }

  async find_user_by_nickname(nickname: string): Promise<{ user_id: string; nickname: string; country_code: string | null } | null> {
    const rows = (await this.db.query('SELECT user_id, nickname, country_code FROM app_user WHERE lower(nickname) = lower($1)', [nickname])) as Array<{
      user_id: string;
      nickname: string;
      country_code: string | null;
    }>;
    return rows[0] ?? null;
  }

  async find_user(user_id: string): Promise<{ user_id: string; nickname: string; country_code: string | null } | null> {
    const rows = (await this.db.query('SELECT user_id, nickname, country_code FROM app_user WHERE user_id = $1', [user_id])) as Array<{
      user_id: string;
      nickname: string;
      country_code: string | null;
    }>;
    return rows[0] ?? null;
  }

  async recent_results(user_id: string, limit: number): Promise<Array<'win' | 'loss' | 'draw'>> {
    const rows = (await this.db.query(
      `SELECT p.result FROM arena_match_player p JOIN arena_match m ON m.match_id = p.match_id
        WHERE p.user_id = $1 AND m.status = 'finished' AND m.rated AND p.result IS NOT NULL
        ORDER BY m.finished_at DESC LIMIT $2`,
      [user_id, limit],
    )) as Array<{ result: 'win' | 'loss' | 'draw' }>;
    return rows.map((row) => row.result);
  }

  async leaderboard(limit: number): Promise<leaderboard_db_row[]> {
    const rows = (await this.db.query(
      `SELECT r.*, u.nickname, u.country_code FROM arena_rating r JOIN app_user u ON u.user_id = r.user_id
        WHERE r.placement_left = 0 AND r.games > 0
        ORDER BY r.display_rating DESC, r.games DESC, u.nickname ASC
        LIMIT $1`,
      [limit],
    )) as Record<string, unknown>[];
    return rows.map((row) => ({ ...to_rating(row), nickname: String(row.nickname), country_code: (row.country_code as string | null) ?? null }));
  }

  async history(user_id: string, limit: number): Promise<history_db_row[]> {
    const rows = (await this.db.query(
      `SELECT m.match_id, m.kind, m.finished_at, m.start_title, m.target_title, m.rated, m.result_reason, me.result, me.delta,
              me.placement_before, me.clicks,
              op.kind AS opponent_kind, op.user_id AS opponent_user_id, ou.nickname AS opponent_nickname, op.clicks AS opponent_clicks
         FROM arena_match_player me
         JOIN arena_match m ON m.match_id = me.match_id
         JOIN arena_match_player op ON op.match_id = me.match_id AND op.slot <> me.slot
         LEFT JOIN app_user ou ON ou.user_id = op.user_id
        WHERE me.user_id = $1 AND m.status = 'finished'
        ORDER BY m.finished_at DESC
        LIMIT $2`,
      [user_id, limit],
    )) as Record<string, unknown>[];
    return rows.map((row) => ({
      match_id: String(row.match_id),
      kind: row.kind as 'human' | 'bot',
      finished_at: new Date(row.finished_at as string),
      start_title: String(row.start_title),
      target_title: String(row.target_title),
      result: (row.result as history_db_row['result']) ?? null,
      delta: num_or_null(row.delta),
      placement: row.rated !== false && Number(row.placement_before ?? 0) > 0,
      rated: row.rated !== false,
      reason: (row.result_reason as result_reason | null) ?? null,
      clicks: Number(row.clicks),
      opponent_kind: row.opponent_kind as 'human' | 'bot',
      opponent_user_id: (row.opponent_user_id as string | null) ?? null,
      opponent_nickname: (row.opponent_nickname as string | null) ?? null,
      opponent_clicks: Number(row.opponent_clicks),
    }));
  }

  // ---------------------------------------------------------------- queue

  async find_queue_entry(user_id: string): Promise<queue_row | null> {
    const rows = (await this.db.query('SELECT * FROM arena_queue_entry WHERE user_id = $1', [user_id])) as Record<string, unknown>[];
    return rows[0] ? to_queue(rows[0]) : null;
  }

  /** Joins (or re-joins keeping the original joined_at, updating theme/rating). */
  async upsert_queue_entry(user_id: string, theme: string | null, rating: number, now: Date): Promise<void> {
    await this.db.query(
      `INSERT INTO arena_queue_entry (user_id, theme, rating, joined_at, last_poll_at) VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (user_id) DO UPDATE SET theme = EXCLUDED.theme, rating = EXCLUDED.rating, last_poll_at = EXCLUDED.last_poll_at`,
      [user_id, theme, rating, now],
    );
  }

  async touch_queue_entry(user_id: string, now: Date): Promise<void> {
    await this.db.query('UPDATE arena_queue_entry SET last_poll_at = $2 WHERE user_id = $1', [user_id, now]);
  }

  async delete_queue_entry(user_id: string): Promise<void> {
    await this.db.query('DELETE FROM arena_queue_entry WHERE user_id = $1', [user_id]);
  }

  async delete_stale_queue_entries(cutoff: Date): Promise<void> {
    await this.db.query('DELETE FROM arena_queue_entry WHERE last_poll_at < $1', [cutoff]);
  }

  async list_queue(): Promise<queue_row[]> {
    const rows = (await this.db.query('SELECT * FROM arena_queue_entry ORDER BY joined_at, user_id')) as Record<string, unknown>[];
    return rows.map(to_queue);
  }

  async count_queue(): Promise<number> {
    const rows = (await this.db.query('SELECT count(*)::int AS n FROM arena_queue_entry')) as Array<{ n: number }>;
    return Number(rows[0]?.n ?? 0);
  }
}

function to_queue(row: Record<string, unknown>): queue_row {
  return {
    user_id: String(row.user_id),
    theme: (row.theme as string | null) ?? null,
    rating: Number(row.rating),
    joined_at: new Date(row.joined_at as string),
    last_poll_at: new Date(row.last_poll_at as string),
  };
}
