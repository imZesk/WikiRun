import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface pending_outbox_event {
  event_id: string;
  seq: number;
  event_type: string;
  payload: Record<string, unknown>;
  occurred_at: Date;
  attempts: number;
}

export interface replay_outbox_event {
  seq: number;
  event_id: string;
  event_type: string;
  occurred_at: string;
  payload: Record<string, unknown>;
}

function to_pending(row: Record<string, unknown>): pending_outbox_event {
  return {
    event_id: String(row.event_id),
    seq: Number(row.seq),
    event_type: String(row.event_type),
    payload: row.payload as Record<string, unknown>,
    occurred_at: new Date(row.occurred_at as string | Date),
    attempts: Number(row.attempts),
  };
}

// Persistence for the outbox dispatcher (mocked in unit tests).
@Injectable()
export class outbox_store {
  constructor(@InjectDataSource() private readonly data_source: DataSource) {}

  /**
   * Claims up to `limit` due events by pushing their next_attempt_at `lease_ms` into the future.
   * SKIP LOCKED makes several game_service replicas safe; a crashed claimer's lease simply expires.
   */
  async claim_due(limit: number, lease_ms: number): Promise<pending_outbox_event[]> {
    const rows = (await this.data_source.query(
      `UPDATE outbox_event o
          SET next_attempt_at = now() + make_interval(secs => $2::double precision / 1000)
        WHERE o.event_id IN (
              SELECT event_id FROM outbox_event
               WHERE delivered_at IS NULL AND next_attempt_at <= now()
               ORDER BY seq
               LIMIT $1
               FOR UPDATE SKIP LOCKED)
        RETURNING o.event_id, o.seq, o.event_type, o.payload, o.occurred_at, o.attempts`,
      [limit, lease_ms],
    )) as unknown;
    // node-postgres returns [rows, count] for UPDATE ... RETURNING through TypeORM
    const list = (Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows) as Array<Record<string, unknown>>;
    return list.map(to_pending).sort((a, b) => a.seq - b.seq);
  }

  async mark_delivered(event_id: string): Promise<void> {
    await this.data_source.query(
      `UPDATE outbox_event SET delivered_at = now(), attempts = attempts + 1, last_error = NULL WHERE event_id = $1`,
      [event_id],
    );
  }

  /**
   * Records a failed delivery. `dead` parks the event (next_attempt_at = 'infinity', never claimed again; it stays
   * undelivered with its last_error, and can be re-queued by setting next_attempt_at = now()).
   */
  async mark_failed(event_id: string, retry_in_ms: number, error: string, dead = false): Promise<void> {
    await this.data_source.query(
      `UPDATE outbox_event
          SET attempts = attempts + 1,
              next_attempt_at = CASE WHEN $4::boolean THEN 'infinity'::timestamptz
                                     ELSE now() + make_interval(secs => $2::double precision / 1000) END,
              last_error = $3
        WHERE event_id = $1`,
      [event_id, retry_in_ms, error.slice(0, 1000), dead],
    );
  }

  /** Moves claimed-but-untried events to the same retry time as the failed one (no attempt counted). */
  async reschedule(event_ids: string[], retry_in_ms: number): Promise<void> {
    await this.data_source.query(
      `UPDATE outbox_event SET next_attempt_at = now() + make_interval(secs => $2::double precision / 1000)
        WHERE event_id = ANY($1::uuid[]) AND delivered_at IS NULL`,
      [event_ids, retry_in_ms],
    );
  }

  async stats(): Promise<{ pending: number; oldest_pending_at: string | null; dead_letters: number }> {
    const rows = (await this.data_source.query(
      `SELECT count(*) FILTER (WHERE next_attempt_at <> 'infinity')::int AS pending,
              min(created_at) FILTER (WHERE next_attempt_at <> 'infinity') AS oldest,
              count(*) FILTER (WHERE next_attempt_at = 'infinity')::int AS dead_letters
         FROM outbox_event WHERE delivered_at IS NULL`,
    )) as Array<{ pending: number; oldest: Date | null; dead_letters: number }>;
    const row = rows[0];
    return {
      pending: Number(row?.pending ?? 0),
      oldest_pending_at: row?.oldest ? new Date(row.oldest).toISOString() : null,
      dead_letters: Number(row?.dead_letters ?? 0),
    };
  }

  /** Every event (delivered or not) after `after_seq`, for social_service backfill / replay. */
  async list_after(after_seq: number, limit: number): Promise<replay_outbox_event[]> {
    const rows = (await this.data_source.query(
      `SELECT seq, event_id, event_type, occurred_at, payload FROM outbox_event WHERE seq > $1 ORDER BY seq LIMIT $2`,
      [after_seq, limit],
    )) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      seq: Number(row.seq),
      event_id: String(row.event_id),
      event_type: String(row.event_type),
      occurred_at: new Date(row.occurred_at as string | Date).toISOString(),
      payload: row.payload as Record<string, unknown>,
    }));
  }
}
