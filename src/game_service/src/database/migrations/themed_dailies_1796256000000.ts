import { MigrationInterface, QueryRunner } from 'typeorm';

// Themed daily challenges: one daily per (utc_date, theme). Existing challenges become 'general'.
// A ranked attempt stays unique per (user, challenge), i.e. per (user, utc_date, theme).
export class themed_dailies_1796256000000 implements MigrationInterface {
  name = 'themed_dailies_1796256000000';

  async up(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`
      ALTER TABLE challenge
        ADD COLUMN theme varchar(32) NOT NULL DEFAULT 'general',
        ADD CONSTRAINT ck_challenge_theme CHECK (theme ~ '^[a-z_]{1,32}$')`);
    await query_runner.query(`DROP INDEX IF EXISTS uq_challenge_daily_utc_date`);
    await query_runner.query(`CREATE UNIQUE INDEX uq_challenge_daily_utc_date_theme ON challenge (utc_date, theme) WHERE mode = 'daily'`);
    // unchanged rule, re-stated: one ranked (daily) attempt per user and challenge
    await query_runner.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_attempt_daily_user_challenge ON attempt (user_id, challenge_id) WHERE mode = 'daily'`);
    await query_runner.query(`CREATE INDEX IF NOT EXISTS ix_attempt_challenge_status ON attempt (challenge_id, status)`);
  }

  async down(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`DROP INDEX IF EXISTS ix_attempt_challenge_status`);
    await query_runner.query(`DELETE FROM challenge c WHERE c.mode = 'daily' AND c.theme <> 'general' AND NOT EXISTS (SELECT 1 FROM attempt a WHERE a.challenge_id = c.challenge_id)`);
    await query_runner.query(`DROP INDEX IF EXISTS uq_challenge_daily_utc_date_theme`);
    await query_runner.query(`CREATE UNIQUE INDEX uq_challenge_daily_utc_date ON challenge (utc_date) WHERE mode = 'daily'`);
    await query_runner.query(`ALTER TABLE challenge DROP CONSTRAINT IF EXISTS ck_challenge_theme, DROP COLUMN IF EXISTS theme`);
  }
}
