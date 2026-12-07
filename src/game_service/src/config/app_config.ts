// Central, typed access to environment variables. Every value has a localhost
// default so the service can run natively without a .env file.
export interface app_config {
  port: number;
  game_db_url: string;
  knowledge_service_url: string;
  knowledge_timeout_ms: number;
  knowledge_article_timeout_ms: number;
  knowledge_generate_timeout_ms: number;
  wiki_lang: string;
  jwt_secret: string;
  jwt_expires_in: string;
  bcrypt_rounds: number;
  run_migrations: boolean;
  log_level: string;
  social_service_url: string;
  social_events_timeout_ms: number;
  internal_api_token: string;
  outbox_enabled: boolean;
  outbox_poll_interval_ms: number;
  outbox_batch_size: number;
  outbox_base_backoff_ms: number;
  outbox_max_backoff_ms: number;
  /** After this many permanent rejections (4xx) an event is parked (dead letter) instead of retried forever. */
  outbox_max_permanent_attempts: number;
}

function read_int(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw === undefined || raw === '' ? NaN : Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function load_app_config(): app_config {
  return {
    port: read_int('PORT', 3001),
    game_db_url: process.env.GAME_DB_URL || 'postgresql://wikirun:wikirun_dev_password@localhost:5432/game_db',
    knowledge_service_url: (process.env.KNOWLEDGE_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, ''),
    knowledge_timeout_ms: read_int('KNOWLEDGE_TIMEOUT_MS', 4000),
    // article fetch / link validation / hints may hit Wikipedia or the LLM on a cold cache
    knowledge_article_timeout_ms: read_int('KNOWLEDGE_ARTICLE_TIMEOUT_MS', 20000),
    // challenge generation runs a bounded bidirectional BFS against Wikipedia
    knowledge_generate_timeout_ms: read_int('KNOWLEDGE_GENERATE_TIMEOUT_MS', 60000),
    wiki_lang: (process.env.WIKI_LANG || 'en').toLowerCase(),
    jwt_secret: process.env.JWT_SECRET || 'change_me_to_a_long_random_secret',
    jwt_expires_in: process.env.JWT_EXPIRES_IN || '7d',
    bcrypt_rounds: read_int('BCRYPT_ROUNDS', 10),
    run_migrations: (process.env.RUN_MIGRATIONS || 'true').toLowerCase() !== 'false',
    log_level: (process.env.LOG_LEVEL || 'info').toLowerCase(),
    // outbox -> social_service POST /internal/events
    social_service_url: (process.env.SOCIAL_SERVICE_URL || 'http://localhost:8100').replace(/\/+$/, ''),
    social_events_timeout_ms: read_int('SOCIAL_EVENTS_TIMEOUT_MS', 5000),
    // INTERNAL_API_TOKEN: shared secret sent as X-Internal-Token (same env name as social_service); also required by GET /internal/events when set
    internal_api_token: process.env.INTERNAL_API_TOKEN || '',
    outbox_enabled: (process.env.OUTBOX_ENABLED || 'true').toLowerCase() !== 'false',
    outbox_poll_interval_ms: Math.max(100, read_int('OUTBOX_POLL_INTERVAL_MS', 1000)),
    outbox_batch_size: Math.min(500, Math.max(1, read_int('OUTBOX_BATCH_SIZE', 50))),
    outbox_base_backoff_ms: Math.max(100, read_int('OUTBOX_BASE_BACKOFF_MS', 1000)),
    outbox_max_backoff_ms: Math.max(1000, read_int('OUTBOX_MAX_BACKOFF_MS', 300000)),
    outbox_max_permanent_attempts: Math.max(1, read_int('OUTBOX_MAX_PERMANENT_ATTEMPTS', 10)),
  };
}

export const APP_CONFIG = 'APP_CONFIG';
