import { MigrationInterface, QueryRunner } from 'typeorm';

// v3 social layer: "where are you from" on app_user, hints_used per attempt and the
// transactional outbox towards social_service. Existing v2 data is backfilled into the
// outbox (user_registered for every account, attempt_finished for every finished attempt)
// so a fresh social_db catches up automatically.
export class social_layer_1796169600000 implements MigrationInterface {
  name = 'social_layer_1796169600000';

  async up(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`
      ALTER TABLE app_user
        ADD COLUMN country_code varchar(2) NULL,
        ADD COLUMN region_code varchar(6) NULL,
        ADD CONSTRAINT ck_app_user_country_code CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
        ADD CONSTRAINT ck_app_user_region_only_es CHECK (region_code IS NULL OR (COALESCE(country_code, '') = 'ES' AND region_code ~ '^ES-[A-Z]{2}$'))`);
    await query_runner.query(`ALTER TABLE attempt ADD COLUMN hints_used int NOT NULL DEFAULT 0 CHECK (hints_used >= 0)`);
    await query_runner.query(`
      CREATE TABLE outbox_event (
        event_id uuid PRIMARY KEY,
        seq bigserial NOT NULL,
        event_type varchar(64) NOT NULL,
        payload jsonb NOT NULL,
        occurred_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        delivered_at timestamptz NULL,
        attempts int NOT NULL DEFAULT 0,
        next_attempt_at timestamptz NOT NULL DEFAULT now(),
        last_error text NULL,
        CONSTRAINT uq_outbox_event_seq UNIQUE (seq)
      )`);
    await query_runner.query(`CREATE INDEX ix_outbox_event_pending ON outbox_event (next_attempt_at, seq) WHERE delivered_at IS NULL`);

    // ---- backfill (ordered: every user_registered before any attempt_finished)
    await query_runner.query(`
      INSERT INTO outbox_event (event_id, event_type, payload, occurred_at)
      SELECT gen_random_uuid(), 'user_registered',
             jsonb_build_object(
               'user_id', u.user_id,
               'nickname', u.nickname,
               'country_code', u.country_code,
               'region_code', u.region_code,
               'registered_at', to_char(u.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
             u.created_at
        FROM app_user u
       ORDER BY u.created_at, u.user_id`);
    await query_runner.query(`
      INSERT INTO outbox_event (event_id, event_type, payload, occurred_at)
      SELECT gen_random_uuid(), 'attempt_finished',
             jsonb_build_object(
               'attempt_id', a.attempt_id,
               'user_id', a.user_id,
               'nickname', u.nickname,
               'mode', a.mode,
               'status', a.status,
               'score', COALESCE(a.score, 0),
               'hops', a.hops,
               'elapsed_ms', COALESCE(a.elapsed_ms, 0),
               'hints_used', a.hints_used,
               'utc_date', to_char(COALESCE(c.utc_date, (a.started_at AT TIME ZONE 'UTC')::date), 'YYYY-MM-DD'),
               'start_title', c.start_title,
               'target_title', c.target_title,
               'route_titles', jsonb_build_array(c.start_title) || COALESCE(
                   (SELECT jsonb_agg(m.to_title ORDER BY m.sequence) FROM move m WHERE m.attempt_id = a.attempt_id), '[]'::jsonb),
               'finished_at', to_char(a.finished_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'shortest_hops', c.shortest_hops),
             a.finished_at
        FROM attempt a
        JOIN challenge c ON c.challenge_id = a.challenge_id
        JOIN app_user u ON u.user_id = a.user_id
       WHERE a.status <> 'active' AND a.finished_at IS NOT NULL
       ORDER BY a.finished_at, a.attempt_id`);
  }

  async down(query_runner: QueryRunner): Promise<void> {
    await query_runner.query(`DROP TABLE IF EXISTS outbox_event`);
    await query_runner.query(`ALTER TABLE attempt DROP COLUMN IF EXISTS hints_used`);
    await query_runner.query(`ALTER TABLE app_user DROP CONSTRAINT IF EXISTS ck_app_user_region_only_es`);
    await query_runner.query(`ALTER TABLE app_user DROP CONSTRAINT IF EXISTS ck_app_user_country_code`);
    await query_runner.query(`ALTER TABLE app_user DROP COLUMN IF EXISTS region_code`);
    await query_runner.query(`ALTER TABLE app_user DROP COLUMN IF EXISTS country_code`);
  }
}
