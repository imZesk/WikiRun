import { MigrationInterface, QueryRunner } from 'typeorm';

// game_db schema for rules_version 2 (Wikipedia article race). Replaces the v1
// migration: deploy on a fresh volume. TypeORM reads the trailing 13-digit timestamp.
export class initial_schema_1796083200000 implements MigrationInterface {
  name = 'initial_schema_1796083200000';

  async up(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`
      CREATE TABLE app_user (
        user_id uuid PRIMARY KEY,
        nickname varchar(20) NOT NULL,
        password_hash varchar(100) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_app_user_nickname UNIQUE (nickname)
      )`);
    await query_runner.query(`
      CREATE TABLE challenge (
        challenge_id uuid PRIMARY KEY,
        utc_date date NULL,
        mode varchar(16) NOT NULL CHECK (mode IN ('daily', 'practice')),
        wiki_lang varchar(8) NOT NULL DEFAULT 'en',
        start_title varchar(512) NOT NULL,
        target_title varchar(512) NOT NULL,
        rules_version int NOT NULL DEFAULT 2,
        duration_s int NOT NULL DEFAULT 300,
        shortest_hops int NOT NULL,
        shortest_path jsonb NOT NULL DEFAULT '[]'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT ck_challenge_daily_date CHECK ((mode = 'daily') = (utc_date IS NOT NULL))
      )`);
    await query_runner.query(`CREATE UNIQUE INDEX uq_challenge_daily_utc_date ON challenge (utc_date) WHERE mode = 'daily'`);
    await query_runner.query(`
      CREATE TABLE attempt (
        attempt_id uuid PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
        challenge_id uuid NOT NULL REFERENCES challenge(challenge_id),
        mode varchar(16) NOT NULL CHECK (mode IN ('daily', 'practice')),
        current_title varchar(512) NOT NULL,
        status varchar(16) NOT NULL CHECK (status IN ('active', 'won', 'lost', 'expired', 'abandoned')),
        started_at timestamptz NOT NULL,
        finished_at timestamptz NULL,
        elapsed_ms int NULL,
        hops int NOT NULL DEFAULT 0,
        score int NULL,
        version int NOT NULL DEFAULT 0
      )`);
    await query_runner.query(`CREATE UNIQUE INDEX uq_attempt_daily_user_challenge ON attempt (user_id, challenge_id) WHERE mode = 'daily'`);
    await query_runner.query(`CREATE INDEX ix_attempt_user_started ON attempt (user_id, started_at DESC)`);
    await query_runner.query(`CREATE INDEX ix_attempt_leaderboard ON attempt (challenge_id, status, score DESC, elapsed_ms ASC, finished_at ASC)`);
    await query_runner.query(`
      CREATE TABLE move (
        attempt_id uuid NOT NULL REFERENCES attempt(attempt_id) ON DELETE CASCADE,
        sequence int NOT NULL,
        request_id uuid NOT NULL,
        from_title varchar(512) NOT NULL,
        to_title varchar(512) NOT NULL,
        to_display_title varchar(1024) NOT NULL,
        accepted_at timestamptz NOT NULL,
        PRIMARY KEY (attempt_id, sequence),
        CONSTRAINT uq_move_request_id UNIQUE (request_id)
      )`);
  }

  async down(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`DROP TABLE IF EXISTS move`);
    await query_runner.query(`DROP TABLE IF EXISTS attempt`);
    await query_runner.query(`DROP TABLE IF EXISTS challenge`);
    await query_runner.query(`DROP TABLE IF EXISTS app_user`);
  }
}
