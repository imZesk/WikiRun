/**
 * Gateway configuration, read from environment variables (UPPER_SNAKE_CASE).
 * Every value has a localhost default so the gateway runs natively with `npm run start:dev`.
 */
export interface app_config {
  port: number;
  game_service_url: string;
  knowledge_service_url: string;
  social_service_url: string;
  /** Shared secret sent to social_service as X-Internal-Token (empty = not sent). */
  internal_api_token: string;
  /** Largest avatar/banner file accepted (multipart overhead is allowed on top). */
  upload_max_bytes: number;
  /** Largest media file streamed back from social_service. */
  max_media_bytes: number;
  jwt_secret: string;
  rate_limit_per_minute: number;
  auth_rate_limit_per_minute: number;
  /** Avatar/banner uploads per client per minute (each one is a full image decode + re-encode in social_service). */
  upload_rate_limit_per_minute: number;
  upstream_timeout_ms: number;
  /** Largest upstream response body accepted (article HTML can be several MB). */
  max_upstream_response_bytes: number;
  cors_origins: string[] | true;
  /** Host names of the reverse proxies allowed to set X-Forwarded-For (comma separated env, e.g. web_client). */
  trusted_proxy_hosts: string[];
}

function read_int(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw === undefined || raw === '' ? NaN : Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function strip_trailing_slash(url: string): string {
  return url.replace(/\/+$/, '');
}

/** Known sample values that must never sign real tokens. */
const weak_jwt_secrets = new Set(['change_me_to_a_long_random_secret', 'secret', 'changeme', 'change_me']);

/** JWT_SECRET is required: random, at least 32 characters (openssl rand -hex 32). Unit tests get their own throwaway value. */
export function read_jwt_secret(env: NodeJS.ProcessEnv = process.env): string {
  const value = (env.JWT_SECRET ?? '').trim();
  if (env.NODE_ENV === 'test') return value || 'test_only_jwt_secret_never_used_outside_unit_tests';
  if (value.length < 32 || weak_jwt_secrets.has(value)) {
    throw new Error('JWT_SECRET must be a random value of at least 32 characters (generate one with: openssl rand -hex 32)');
  }
  return value;
}

export function load_app_config(): app_config {
  const rate_limit_per_minute = read_int('RATE_LIMIT_PER_MINUTE', 120);
  const cors_raw = (process.env.CORS_ORIGINS ?? '').trim();
  return {
    port: read_int('PORT', 3000),
    game_service_url: strip_trailing_slash(process.env.GAME_SERVICE_URL || 'http://localhost:3001'),
    knowledge_service_url: strip_trailing_slash(process.env.KNOWLEDGE_SERVICE_URL || 'http://localhost:8000'),
    social_service_url: strip_trailing_slash(process.env.SOCIAL_SERVICE_URL || 'http://localhost:8100'),
    internal_api_token: process.env.INTERNAL_API_TOKEN || '',
    upload_max_bytes: read_int('UPLOAD_MAX_BYTES', 3 * 1024 * 1024),
    max_media_bytes: read_int('MAX_MEDIA_BYTES', 8 * 1024 * 1024),
    jwt_secret: read_jwt_secret(),
    rate_limit_per_minute,
    // auth routes (register/login) are the brute-force target: much stricter budget
    auth_rate_limit_per_minute: read_int(
      'AUTH_RATE_LIMIT_PER_MINUTE',
      Math.max(1, Math.min(10, Math.floor(rate_limit_per_minute / 6))),
    ),
    upload_rate_limit_per_minute: read_int('UPLOAD_RATE_LIMIT_PER_MINUTE', 20),
    // first fetch of an uncached article / practice race generation can hit Wikipedia: allow some slack
    upstream_timeout_ms: read_int('UPSTREAM_TIMEOUT_MS', 20000),
    max_upstream_response_bytes: read_int('MAX_UPSTREAM_RESPONSE_BYTES', 8 * 1024 * 1024),
    cors_origins: cors_raw === '' || cors_raw === '*' ? true : cors_raw.split(',').map((o) => o.trim()),
    trusted_proxy_hosts: (process.env.TRUSTED_PROXY_HOSTS ?? '')
      .split(',')
      .map((host) => host.trim())
      .filter((host) => host !== ''),
  };
}

export const APP_CONFIG = 'APP_CONFIG';
