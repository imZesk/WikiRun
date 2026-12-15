import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { challenge_entity } from '../challenges/challenge_entity.js';
import { attempt_entity } from './attempt_entity.js';
import { move_entity } from './move_entity.js';
import { ATTEMPT_FINISHED_PAYLOAD_SQL, insert_outbox_event, type new_outbox_event } from '../outbox/outbox_events.js';

// Operations available inside one database transaction.
export interface attempts_tx {
  lock_attempt(attempt_id: string): Promise<attempt_entity | null>;
  find_challenge(challenge_id: string): Promise<challenge_entity | null>;
  find_moves(attempt_id: string): Promise<move_entity[]>;
  find_move_by_request_id(request_id: string): Promise<move_entity | null>;
  insert_move(move: move_entity): Promise<void>;
  save_attempt(attempt: attempt_entity): Promise<void>;
  /** Writes a domain event in this transaction (transactional outbox). */
  insert_outbox_event(event: new_outbox_event): Promise<void>;
}

export interface history_row {
  attempt_id: string;
  mode: string;
  status: string;
  score: number | null;
  hops: number;
  utc_date: string | null;
  started_at: Date;
  start_title: string;
  target_title: string;
  theme: string;
}

export interface leaderboard_row {
  attempt_id: string;
  nickname: string;
  score: number;
  hops: number;
  elapsed_ms: number;
}

class typeorm_attempts_tx implements attempts_tx {
  constructor(private readonly manager: EntityManager) {}

  lock_attempt(attempt_id: string): Promise<attempt_entity | null> {
    return this.manager
      .getRepository(attempt_entity)
      .createQueryBuilder('a')
      .setLock('pessimistic_write')
      .where('a.attempt_id = :attempt_id', { attempt_id })
      .getOne();
  }
  find_challenge(challenge_id: string): Promise<challenge_entity | null> {
    return this.manager.getRepository(challenge_entity).findOne({ where: { challenge_id } });
  }
  find_moves(attempt_id: string): Promise<move_entity[]> {
    return this.manager.getRepository(move_entity).find({ where: { attempt_id }, order: { sequence: 'ASC' } });
  }
  find_move_by_request_id(request_id: string): Promise<move_entity | null> {
    return this.manager.getRepository(move_entity).findOne({ where: { request_id } });
  }
  async insert_move(move: move_entity): Promise<void> {
    await this.manager.getRepository(move_entity).insert(move);
  }
  async save_attempt(attempt: attempt_entity): Promise<void> {
    const { attempt_id, ...fields } = attempt;
    await this.manager.getRepository(attempt_entity).update({ attempt_id }, fields);
  }
  insert_outbox_event(event: new_outbox_event): Promise<void> {
    return insert_outbox_event(this.manager, event);
  }
}

/**
 * One statement that flips overdue active attempts to expired AND writes their
 * attempt_finished outbox rows (a data-modifying CTE is atomic). Returns the number expired.
 */
function expire_with_outbox_sql(set_finished: string, set_elapsed: string, where_extra: string): string {
  return `
    WITH expired AS (
      UPDATE attempt a
         SET status = 'expired', score = 0, version = a.version + 1,
             finished_at = ${set_finished}, elapsed_ms = ${set_elapsed}
        FROM challenge c
       WHERE c.challenge_id = a.challenge_id AND a.status = 'active'${where_extra}
   RETURNING a.attempt_id, a.user_id, a.mode, a.status, a.score, a.hops, a.elapsed_ms, a.hints_used,
             a.started_at, a.finished_at, c.utc_date AS c_utc_date, c.start_title, c.target_title, c.shortest_hops,
             c.theme AS c_theme
    ), emitted AS (
      INSERT INTO outbox_event (event_id, event_type, payload, occurred_at)
      SELECT gen_random_uuid(), 'attempt_finished', ${ATTEMPT_FINISHED_PAYLOAD_SQL}, e.finished_at
        FROM expired e JOIN app_user u ON u.user_id = e.user_id
       WHERE e.mode <> 'duel' -- arena attempts are reported as arena_match_finished by the arena module
      RETURNING 1
    )
    SELECT (SELECT count(*) FROM expired)::int AS expired_count, (SELECT count(*) FROM emitted)::int AS emitted_count`;
}

// Persistence boundary for the attempts module (mocked in unit tests).
@Injectable()
export class attempts_store {
  constructor(@InjectDataSource() private readonly data_source: DataSource) {}

  with_transaction<result_type>(work: (tx: attempts_tx) => Promise<result_type>): Promise<result_type> {
    return this.data_source.transaction('READ COMMITTED', (manager) => work(new typeorm_attempts_tx(manager)));
  }

  find_attempt(attempt_id: string): Promise<attempt_entity | null> {
    return this.data_source.getRepository(attempt_entity).findOne({ where: { attempt_id } });
  }

  find_challenge(challenge_id: string): Promise<challenge_entity | null> {
    return this.data_source.getRepository(challenge_entity).findOne({ where: { challenge_id } });
  }

  find_moves(attempt_id: string): Promise<move_entity[]> {
    return this.data_source.getRepository(move_entity).find({ where: { attempt_id }, order: { sequence: 'ASC' } });
  }

  find_move_by_request_id(request_id: string): Promise<move_entity | null> {
    return this.data_source.getRepository(move_entity).findOne({ where: { request_id } });
  }

  find_daily_attempt(user_id: string, challenge_id: string): Promise<attempt_entity | null> {
    return this.data_source.getRepository(attempt_entity).findOne({ where: { user_id, challenge_id, mode: 'daily' } });
  }

  /** Public nickname of an account (replays show who played). */
  async find_user_nickname(user_id: string): Promise<string | null> {
    const rows = (await this.data_source.query('SELECT nickname FROM app_user WHERE user_id = $1', [user_id])) as Array<{ nickname: string }>;
    return rows[0]?.nickname ?? null;
  }

  async insert_attempt(attempt: attempt_entity): Promise<void> {
    await this.data_source.getRepository(attempt_entity).insert(attempt);
  }

  // Lazy expiry: flips one overdue active attempt to expired. Conditional on
  // status='active' and the version so it never overwrites a concurrent move.
  // Also writes the attempt_finished outbox event in the same statement.
  async expire_attempt(attempt: attempt_entity, finished_at: Date, elapsed_ms: number): Promise<boolean> {
    const rows = (await this.data_source.query(
      expire_with_outbox_sql('$3::timestamptz', '$4::int', ' AND a.attempt_id = $1 AND a.version = $2'),
      [attempt.attempt_id, attempt.version, finished_at, elapsed_ms],
    )) as Array<{ expired_count: number }>;
    return Number(rows[0]?.expired_count ?? 0) > 0;
  }

  /** +1 hint on an attempt (only while active). */
  async increment_hints_used(attempt_id: string): Promise<void> {
    await this.data_source.query(`UPDATE attempt SET hints_used = hints_used + 1 WHERE attempt_id = $1 AND status = 'active'`, [
      attempt_id,
    ]);
  }

  // Bulk lazy expiry before listing (leaderboard / history), emitting attempt_finished events.
  async expire_overdue(filter: { challenge_id?: string; user_id?: string }): Promise<number> {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (filter.challenge_id) {
      params.push(filter.challenge_id);
      conditions.push('a.challenge_id = $' + params.length);
    }
    if (filter.user_id) {
      params.push(filter.user_id);
      conditions.push('a.user_id = $' + params.length);
    }
    const extra =
      ' AND now() > a.started_at + make_interval(secs => c.duration_s)' + conditions.map((c) => ' AND ' + c).join('');
    const rows = (await this.data_source.query(
      expire_with_outbox_sql('a.started_at + make_interval(secs => c.duration_s)', 'c.duration_s * 1000', extra),
      params,
    )) as Array<{ expired_count: number }>;
    return Number(rows[0]?.expired_count ?? 0);
  }

  async list_user_attempts(user_id: string, limit: number): Promise<history_row[]> {
    const rows = await this.data_source.query(
      `SELECT a.attempt_id, a.mode, a.status, a.score, a.hops, c.utc_date, a.started_at,
              c.start_title, c.target_title, c.theme
         FROM attempt a JOIN challenge c ON c.challenge_id = a.challenge_id
        WHERE a.user_id = $1 AND a.mode <> 'duel'
        ORDER BY a.started_at DESC
        LIMIT $2`,
      [user_id, limit],
    );
    return rows as history_row[];
  }

  // Finished daily attempts only; ties: score desc, elapsed asc, finished_at asc.
  async leaderboard(challenge_id: string, limit: number): Promise<leaderboard_row[]> {
    const rows = await this.data_source.query(
      `SELECT a.attempt_id, u.nickname, COALESCE(a.score, 0) AS score, a.hops, COALESCE(a.elapsed_ms, 0) AS elapsed_ms
         FROM attempt a JOIN app_user u ON u.user_id = a.user_id
        WHERE a.challenge_id = $1 AND a.mode = 'daily' AND a.status <> 'active'
        ORDER BY COALESCE(a.score, 0) DESC, a.elapsed_ms ASC NULLS LAST, a.finished_at ASC NULLS LAST, a.attempt_id ASC
        LIMIT $2`,
      [challenge_id, limit],
    );
    return (rows as Array<Record<string, unknown>>).map((r) => ({
      attempt_id: String(r.attempt_id),
      nickname: String(r.nickname),
      score: Number(r.score),
      hops: Number(r.hops),
      elapsed_ms: Number(r.elapsed_ms),
    }));
  }

  /** Players who finished (won, lost or ran out of time, overdue active ones included) a daily challenge; abandons do not count. */
  async count_finishers(challenge_id: string): Promise<number> {
    const rows = (await this.data_source.query(
      `SELECT count(*)::int AS finishers
         FROM attempt a JOIN challenge c ON c.challenge_id = a.challenge_id
        WHERE a.challenge_id = $1 AND a.mode = 'daily'
          AND (a.status IN ('won', 'lost', 'expired') OR (a.status = 'active' AND now() > a.started_at + make_interval(secs => c.duration_s)))`,
      [challenge_id],
    )) as Array<{ finishers: number }>;
    return Number(rows[0]?.finishers ?? 0);
  }

  async ping(): Promise<void> {
    await this.data_source.query('SELECT 1');
  }
}
