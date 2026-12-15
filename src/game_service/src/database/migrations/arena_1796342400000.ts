import { MigrationInterface, QueryRunner } from 'typeorm';

// Arena (1v1 ranked + WikiBot): hidden Glicko-2 ratings, matchmaking queue, matches, per-player match rows and
// WikiBot moves. Human players race with a regular attempt of mode 'duel' (moves go through the attempt pipeline);
// WikiBot has no account, so its clicks live in arena_bot_move.
export class arena_1796342400000 implements MigrationInterface {
  name = 'arena_1796342400000';

  async up(query_runner: QueryRunner): Promise<void> {
    // mode 'duel' for challenges and attempts (inline CHECKs of the initial schema got Postgres default names)
    await query_runner.query(`ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_mode_check`);
    await query_runner.query(`ALTER TABLE challenge ADD CONSTRAINT ck_challenge_mode CHECK (mode IN ('daily', 'practice', 'duel'))`);
    await query_runner.query(`ALTER TABLE attempt DROP CONSTRAINT IF EXISTS attempt_mode_check`);
    await query_runner.query(`ALTER TABLE attempt ADD CONSTRAINT ck_attempt_mode CHECK (mode IN ('daily', 'practice', 'duel'))`);

    await query_runner.query(`
      CREATE TABLE arena_rating (
        user_id uuid PRIMARY KEY REFERENCES app_user(user_id) ON DELETE CASCADE,
        rating double precision NOT NULL DEFAULT 1200,
        rd double precision NOT NULL DEFAULT 350,
        vol double precision NOT NULL DEFAULT 0.06,
        display_rating int NOT NULL DEFAULT 500,
        best_display_rating int NOT NULL DEFAULT 0,
        games int NOT NULL DEFAULT 0,
        wins int NOT NULL DEFAULT 0,
        losses int NOT NULL DEFAULT 0,
        draws int NOT NULL DEFAULT 0,
        placement_left int NOT NULL DEFAULT 5 CHECK (placement_left >= 0),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
    await query_runner.query(`CREATE INDEX ix_arena_rating_leaderboard ON arena_rating (display_rating DESC) WHERE placement_left = 0`);

    await query_runner.query(`
      CREATE TABLE arena_queue_entry (
        user_id uuid PRIMARY KEY REFERENCES app_user(user_id) ON DELETE CASCADE,
        theme varchar(32) NULL,
        rating double precision NOT NULL,
        joined_at timestamptz NOT NULL DEFAULT now(),
        last_poll_at timestamptz NOT NULL DEFAULT now()
      )`);

    await query_runner.query(`
      CREATE TABLE arena_match (
        match_id uuid PRIMARY KEY,
        kind varchar(8) NOT NULL CHECK (kind IN ('human', 'bot')),
        theme varchar(32) NULL,
        challenge_id uuid NOT NULL REFERENCES challenge(challenge_id),
        start_title varchar(512) NOT NULL,
        target_title varchar(512) NOT NULL,
        start_revision bigint NULL,
        target_revision bigint NULL,
        shortest_hops int NULL,
        pin_date date NOT NULL,
        status varchar(16) NOT NULL CHECK (status IN ('countdown', 'live', 'finished')),
        starts_at timestamptz NOT NULL,
        ends_at timestamptz NOT NULL,
        finished_at timestamptz NULL,
        winner_slot smallint NULL,
        winner_user_id uuid NULL,
        result_reason varchar(16) NULL CHECK (result_reason IS NULL OR result_reason IN ('arrived', 'time', 'forfeit', 'draw')),
        bot_skill double precision NULL,
        bot_offset int NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await query_runner.query(`CREATE INDEX ix_arena_match_open ON arena_match (status, starts_at) WHERE status <> 'finished'`);

    await query_runner.query(`
      CREATE TABLE arena_match_player (
        match_id uuid NOT NULL REFERENCES arena_match(match_id) ON DELETE CASCADE,
        slot smallint NOT NULL CHECK (slot IN (0, 1)),
        user_id uuid NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
        kind varchar(8) NOT NULL CHECK (kind IN ('human', 'bot')),
        attempt_id uuid NULL REFERENCES attempt(attempt_id) ON DELETE SET NULL,
        current_title varchar(512) NOT NULL,
        clicks int NOT NULL DEFAULT 0,
        proximity varchar(16) NOT NULL DEFAULT 'far' CHECK (proximity IN ('far', 'two_clicks', 'one_click', 'arrived')),
        arrived_at timestamptz NULL,
        last_seen_at timestamptz NOT NULL DEFAULT now(),
        rating_before double precision NULL,
        rating_after double precision NULL,
        display_before int NULL,
        display_after int NULL,
        placement_before int NULL,
        placement_after int NULL,
        delta int NULL,
        result varchar(8) NULL CHECK (result IS NULL OR result IN ('win', 'loss', 'draw')),
        PRIMARY KEY (match_id, slot),
        CONSTRAINT ck_arena_match_player_kind CHECK ((kind = 'bot') = (user_id IS NULL))
      )`);
    await query_runner.query(`CREATE INDEX ix_arena_match_player_user ON arena_match_player (user_id, match_id)`);

    await query_runner.query(`
      CREATE TABLE arena_bot_move (
        match_id uuid NOT NULL REFERENCES arena_match(match_id) ON DELETE CASCADE,
        seq int NOT NULL,
        from_title varchar(512) NOT NULL,
        to_title varchar(512) NOT NULL,
        to_display_title varchar(1024) NOT NULL,
        reason varchar(240) NOT NULL DEFAULT '',
        source varchar(16) NOT NULL,
        accepted_at timestamptz NOT NULL,
        PRIMARY KEY (match_id, seq)
      )`);
  }

  async down(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`DROP TABLE IF EXISTS arena_bot_move`);
    await query_runner.query(`DROP TABLE IF EXISTS arena_match_player`);
    await query_runner.query(`DROP TABLE IF EXISTS arena_match`);
    await query_runner.query(`DROP TABLE IF EXISTS arena_queue_entry`);
    await query_runner.query(`DROP TABLE IF EXISTS arena_rating`);
    await query_runner.query(`ALTER TABLE attempt DROP CONSTRAINT IF EXISTS ck_attempt_mode`);
    await query_runner.query(`ALTER TABLE attempt ADD CONSTRAINT attempt_mode_check CHECK (mode IN ('daily', 'practice'))`);
    await query_runner.query(`ALTER TABLE challenge DROP CONSTRAINT IF EXISTS ck_challenge_mode`);
    await query_runner.query(`ALTER TABLE challenge ADD CONSTRAINT challenge_mode_check CHECK (mode IN ('daily', 'practice'))`);
  }
}
