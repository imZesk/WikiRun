import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type app_config } from '../config/app_config.js';

export interface player_card {
  user_id: string;
  nickname: string;
  display_name: string;
  avatar_url: string | null;
  accent_color: string | null;
  country_code: string | null;
}

const CARD_TTL_MS = 60_000;
const CARD_TIMEOUT_MS = 1500;

/**
 * Profile decoration (display name, avatar, accent, country) for arena player cards, read from social_service
 * GET /internal/players/cards. Cached for a minute; when social_service is slow or down the caller falls back to
 * the nickname and the registration country stored in game_db, so arena never depends on it.
 */
@Injectable()
export class arena_cards_client {
  private readonly logger = new Logger('arena_cards_client');
  private readonly cache = new Map<string, { card: player_card | null; expires_at: number }>();

  constructor(@Inject(APP_CONFIG) private readonly config: app_config) {}

  async cards(user_ids: string[]): Promise<Map<string, player_card>> {
    const now = Date.now();
    const result = new Map<string, player_card>();
    const missing: string[] = [];
    for (const user_id of new Set(user_ids)) {
      const cached = this.cache.get(user_id);
      if (cached && cached.expires_at > now) {
        if (cached.card) result.set(user_id, cached.card);
      } else {
        missing.push(user_id);
      }
    }
    if (missing.length === 0) return result;
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (this.config.internal_api_token) headers['X-Internal-Token'] = this.config.internal_api_token;
      const url = `${this.config.social_service_url}/internal/players/cards?user_ids=${encodeURIComponent(missing.slice(0, 100).join(','))}`;
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(CARD_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const body = (await response.json()) as { items?: player_card[] };
      const found = new Map((body.items ?? []).map((card) => [card.user_id, card]));
      if (this.cache.size > 5000) this.cache.clear();
      for (const user_id of missing) {
        const card = found.get(user_id) ?? null;
        this.cache.set(user_id, { card, expires_at: now + CARD_TTL_MS });
        if (card) result.set(user_id, card);
      }
    } catch (err) {
      this.logger.warn({ message: 'player cards unavailable, using nicknames', error: String((err as Error)?.message ?? err) });
    }
    return result;
  }
}
