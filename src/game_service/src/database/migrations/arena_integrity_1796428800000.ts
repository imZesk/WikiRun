import { MigrationInterface, QueryRunner } from 'typeorm';

// Arena integrity fixes (review 2026-12-02):
// - arena_open_seat: one unfinished match per user, enforced by the primary key. A seat is inserted with the match
//   and deleted when the match is settled. Backfilled from the matches that are still open (the newest per user).
// - arena_match.rated: false for WikiBot matches over the daily cap and for "no contest" matches (forfeit during the
//   countdown or before anybody moved), which never change ratings. Existing rows are rated.
// - arena_match.start_summary / target_summary: article summaries cached at creation so match polls never wait on
//   knowledge_service (a slow poll looked like a missing heartbeat).
// - result_reason 'cancelled' for no-contest matches.
export class arena_integrity_1796428800000 implements MigrationInterface {
  name = 'arena_integrity_1796428800000';

  async up(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`ALTER TABLE arena_match ADD COLUMN IF NOT EXISTS rated boolean NOT NULL DEFAULT true`);
    await query_runner.query(`ALTER TABLE arena_match ADD COLUMN IF NOT EXISTS start_summary jsonb NULL`);
    await query_runner.query(`ALTER TABLE arena_match ADD COLUMN IF NOT EXISTS target_summary jsonb NULL`);

    // the inline CHECK of arena_1796342400000 got a Postgres default name
    await query_runner.query(`ALTER TABLE arena_match DROP CONSTRAINT IF EXISTS arena_match_result_reason_check`);
    await query_runner.query(`
      ALTER TABLE arena_match ADD CONSTRAINT ck_arena_match_result_reason
        CHECK (result_reason IS NULL OR result_reason IN ('arrived', 'time', 'forfeit', 'draw', 'cancelled'))`);

    await query_runner.query(`
      CREATE TABLE arena_open_seat (
        user_id uuid PRIMARY KEY REFERENCES app_user(user_id) ON DELETE CASCADE,
        match_id uuid NOT NULL REFERENCES arena_match(match_id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await query_runner.query(`CREATE INDEX ix_arena_open_seat_match ON arena_open_seat (match_id)`);
    await query_runner.query(`
      INSERT INTO arena_open_seat (user_id, match_id, created_at)
      SELECT DISTINCT ON (p.user_id) p.user_id, m.match_id, m.created_at
        FROM arena_match m JOIN arena_match_player p ON p.match_id = m.match_id
       WHERE m.status <> 'finished' AND p.user_id IS NOT NULL
       ORDER BY p.user_id, m.created_at DESC`);

    // rated WikiBot matches per user and day (daily cap)
    await query_runner.query(`CREATE INDEX ix_arena_match_bot_created ON arena_match (created_at) WHERE kind = 'bot'`);
  }

  async down(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`DROP INDEX IF EXISTS ix_arena_match_bot_created`);
    await query_runner.query(`DROP TABLE IF EXISTS arena_open_seat`);
    await query_runner.query(`UPDATE arena_match SET result_reason = 'forfeit' WHERE result_reason = 'cancelled'`);
    await query_runner.query(`ALTER TABLE arena_match DROP CONSTRAINT IF EXISTS ck_arena_match_result_reason`);
    await query_runner.query(`
      ALTER TABLE arena_match ADD CONSTRAINT arena_match_result_reason_check
        CHECK (result_reason IS NULL OR result_reason IN ('arrived', 'time', 'forfeit', 'draw'))`);
    await query_runner.query(`ALTER TABLE arena_match DROP COLUMN IF EXISTS target_summary`);
    await query_runner.query(`ALTER TABLE arena_match DROP COLUMN IF EXISTS start_summary`);
    await query_runner.query(`ALTER TABLE arena_match DROP COLUMN IF EXISTS rated`);
  }
}
