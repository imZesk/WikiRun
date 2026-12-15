import { BadGatewayException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { normalize_title, title_path_segment } from '../common/wiki_title.js';
import type {
  arena_bot_move,
  arena_pair,
  generated_challenge,
  hint_result,
  knowledge_article,
  knowledge_health,
  knowledge_summary,
  validate_link_result,
} from './knowledge_types.js';

const CACHE_LIMIT = 5000;
const SUMMARY_TTL_MS = 60 * 60 * 1000;

interface request_options {
  body?: unknown;
  retries?: number;
  timeout_ms?: number;
}

// Bounded insertion-ordered map used as a small LRU-ish cache.
class bounded_cache<value_type> {
  private readonly entries = new Map<string, value_type>();
  constructor(private readonly limit: number) {}
  get(key: string): value_type | undefined {
    return this.entries.get(key);
  }
  set(key: string, value: value_type): void {
    if (this.entries.has(key)) this.entries.delete(key);
    else if (this.entries.size >= this.limit) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, value);
  }
}

// HTTP client for the private knowledge_service.
// - every call has a timeout (AbortSignal.timeout); slow calls get a longer one
// - network errors, timeouts and 5xx are mapped to 503 so callers abort before touching state
// - summaries are cached for an hour; (title, utc_date) -> revision_id pins are cached forever
@Injectable()
export class knowledge_client {
  private readonly logger = new Logger('knowledge_client');
  private readonly summary_cache = new bounded_cache<{ summary: knowledge_summary; expires_at: number }>(CACHE_LIMIT);
  private readonly pin_cache = new bounded_cache<{ revision_id: number; display_title: string }>(CACHE_LIMIT);
  private readonly base_url: string;
  private readonly timeout_ms: number;
  private readonly article_timeout_ms: number;
  private readonly generate_timeout_ms: number;

  constructor(@Inject(APP_CONFIG) config: app_config) {
    this.base_url = config.knowledge_service_url;
    this.timeout_ms = config.knowledge_timeout_ms;
    this.article_timeout_ms = config.knowledge_article_timeout_ms ?? 20000;
    this.generate_timeout_ms = config.knowledge_generate_timeout_ms ?? 60000;
  }

  private async request<result_type>(method: 'GET' | 'POST', path: string, options: request_options = {}): Promise<result_type> {
    const { body, retries = 0, timeout_ms = this.timeout_ms } = options;
    const url = `${this.base_url}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeout_ms),
      });
    } catch (err) {
      if (retries > 0) return this.request<result_type>(method, path, { ...options, retries: retries - 1 });
      this.logger.warn({ message: 'knowledge_service unreachable', method, path, error: String((err as Error)?.message ?? err) });
      throw new ServiceUnavailableException('knowledge_service is unavailable, try again shortly');
    }

    if (response.status >= 500) {
      if (retries > 0) return this.request<result_type>(method, path, { ...options, retries: retries - 1 });
      this.logger.warn({ message: 'knowledge_service error', method, path, status_code: response.status });
      throw new ServiceUnavailableException(await upstream_message(response, 'knowledge_service is unavailable, try again shortly'));
    }
    if (response.status === 404) {
      throw new NotFoundException(await upstream_message(response, `knowledge_service: not found (${path.split('?')[0]})`));
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      this.logger.warn({ message: 'knowledge_service rejected request', method, path, status_code: response.status, body: text.slice(0, 300) });
      throw new BadGatewayException('knowledge_service rejected the request');
    }
    try {
      return (await response.json()) as result_type;
    } catch {
      throw new BadGatewayException('knowledge_service returned an invalid response');
    }
  }

  health(): Promise<knowledge_health> {
    return this.request<knowledge_health>('GET', '/internal/health');
  }

  // Full sanitised article HTML, pinned to the revision of utc_date.
  async get_article(title: string, utc_date: string): Promise<knowledge_article> {
    const article = await this.request<knowledge_article>(
      'GET',
      `/internal/articles/${title_path_segment(title)}?utc_date=${encodeURIComponent(utc_date)}`,
      { retries: 1, timeout_ms: this.article_timeout_ms },
    );
    const pin = { revision_id: article.revision_id, display_title: article.display_title };
    this.pin_cache.set(pin_key(title, utc_date), pin);
    this.pin_cache.set(pin_key(article.title, utc_date), pin);
    return article;
  }

  // Pinned revision id already seen for (title, utc_date), without any I/O.
  known_pin(title: string, utc_date: string): { revision_id: number; display_title: string } | null {
    return this.pin_cache.get(pin_key(title, utc_date)) ?? null;
  }

  async get_summary(title: string): Promise<knowledge_summary> {
    const key = normalize_title(title);
    const cached = this.summary_cache.get(key);
    if (cached && cached.expires_at > Date.now()) return cached.summary;
    const summary = await this.request<knowledge_summary>('GET', `/internal/articles/${title_path_segment(title)}/summary`, {
      retries: 1,
      timeout_ms: this.article_timeout_ms,
    });
    this.summary_cache.set(key, { summary, expires_at: Date.now() + SUMMARY_TTL_MS });
    return summary;
  }

  // Summary that never throws: decoration for states, lists and the today card.
  async get_summary_or_fallback(title: string): Promise<knowledge_summary> {
    try {
      return await this.get_summary(title);
    } catch {
      return { title, display_title: title, description: null, extract: null, thumbnail_url: null };
    }
  }

  validate_link(from_title: string, to_title: string, utc_date: string): Promise<validate_link_result> {
    return this.request<validate_link_result>('POST', '/internal/validate_link', {
      body: { from_title, to_title, utc_date },
      timeout_ms: this.article_timeout_ms,
    });
  }

  // allow_live=false: pick from the theme's verified pairs only (fast fallback, no Wikipedia traffic).
  generate_challenge(seed: string, min_hops: number, max_hops: number, theme = 'general', allow_live = true): Promise<generated_challenge> {
    return this.request<generated_challenge>('POST', '/internal/generate_challenge', {
      body: { seed, min_hops, max_hops, theme, allow_live },
      timeout_ms: allow_live ? this.generate_timeout_ms : this.article_timeout_ms,
    });
  }

  // ---------------------------------------------------------------- arena
  /** Random verified pair (theme null = any); knowledge_service warms the target's backlinks for proximity. */
  arena_pair(theme: string | null, utc_date: string): Promise<arena_pair> {
    return this.request<arena_pair>('POST', '/internal/arena/pair', { body: { theme, utc_date, warm: true }, retries: 1 });
  }

  async arena_proximity(title: string, target: string, utc_date: string): Promise<'far' | 'two_clicks' | 'one_click' | 'arrived'> {
    const result = await this.request<{ proximity: 'far' | 'two_clicks' | 'one_click' | 'arrived' }>('POST', '/internal/arena/proximity', {
      body: { title, target, utc_date },
      timeout_ms: this.article_timeout_ms,
    });
    return result.proximity;
  }

  arena_bot_move(input: {
    current_title: string;
    target_title: string;
    target_description: string | null;
    visited: string[];
    skill: number;
    utc_date: string;
  }): Promise<arena_bot_move> {
    return this.request<arena_bot_move>('POST', '/internal/arena/bot_move', { body: input, timeout_ms: this.article_timeout_ms + 10000 });
  }

  hint(current_title: string, target_title: string, route_titles: string[], utc_date: string): Promise<hint_result> {
    return this.request<hint_result>('POST', '/internal/hint', {
      body: { current_title, target_title, route_titles, utc_date },
      timeout_ms: this.article_timeout_ms,
    });
  }
}

function pin_key(title: string, utc_date: string): string {
  return `${utc_date}|${normalize_title(title)}`;
}

// Passes knowledge_service's own {message} through when it sent the shared error shape.
async function upstream_message(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    return typeof body?.message === 'string' && body.message ? body.message : fallback;
  } catch {
    return fallback;
  }
}
