import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { auth_user } from '../auth/auth_types.js';
import type { challenge_entity } from '../challenges/challenge_entity.js';
import { clock } from '../common/clock.js';
import { normalize_title, same_title } from '../common/wiki_title.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import type { attempt_entity } from '../attempts/attempt_entity.js';
import { attempts_service } from '../attempts/attempts_service.js';
import { attempts_store } from '../attempts/attempts_store.js';
import type { article_ref, attempt_article } from '../attempts/dto/attempt_dtos.js';
import { is_expired, pin_date_for, utc_date_of } from '../attempts/game_rules.js';
import type { move_entity } from '../attempts/move_entity.js';
import { DEFAULT_THEME, theme_label, theme_or_default } from '../themes/themes.js';
import type { replay } from './replay_dtos.js';

export const SPOILER_MESSAGE = "Finish today's daily to watch today's replays";

/** The spoiler rule is per theme: the message names the theme a viewer has to finish. */
export function spoiler_message(theme: string | null | undefined): string {
  const key = theme_or_default(theme);
  return key === DEFAULT_THEME ? SPOILER_MESSAGE : `Finish today's daily (${theme_label(key)}) to watch today's ${theme_label(key)} replays`;
}

/**
 * Public, read-only replays of finished attempts (won, lost, expired or abandoned).
 * Spoiler rule (per theme): a daily attempt of TODAY's challenge of theme T (UTC) is visible only to its owner and to
 * logged-in players who already finished their own today's daily of theme T. Practice and past dailies are public.
 */
@Injectable()
export class replays_service {
  constructor(
    private readonly attempts: attempts_service,
    private readonly store: attempts_store,
    private readonly knowledge: knowledge_client,
    private readonly time: clock,
  ) {}

  async get_replay(viewer: auth_user | undefined, attempt_id: string): Promise<replay> {
    const { attempt, challenge } = await this.load_viewable(viewer, attempt_id);
    const [moves, nickname] = await Promise.all([this.store.find_moves(attempt_id), this.store.find_user_nickname(attempt.user_id)]);
    const started = attempt.started_at.getTime();
    const shortest_path = Array.isArray(challenge.shortest_path) ? challenge.shortest_path : [];
    return {
      attempt_id: attempt.attempt_id,
      mode: attempt.mode,
      theme: theme_or_default(challenge.theme),
      theme_label: theme_label(challenge.theme),
      status: attempt.status,
      score: attempt.score ?? 0,
      hops: attempt.hops,
      elapsed_ms: attempt.elapsed_ms ?? 0,
      utc_date: pin_date_for(challenge.utc_date, attempt.started_at),
      started_at: attempt.started_at.toISOString(),
      finished_at: attempt.finished_at ? attempt.finished_at.toISOString() : null,
      player: { user_id: attempt.user_id, nickname: nickname ?? 'unknown' },
      challenge: {
        challenge_id: challenge.challenge_id,
        start: { title: challenge.start_title, display_title: challenge.start_title },
        target: { title: challenge.target_title, display_title: challenge.target_title },
      },
      steps: moves.map((move) => ({
        sequence: move.sequence,
        from_title: move.from_title,
        to_title: move.to_title,
        display_title: move.to_display_title || move.to_title,
        offset_ms: Math.max(0, new Date(move.accepted_at).getTime() - started),
      })),
      shortest_route: shortest_path.map((title): article_ref => ({ title, display_title: title })),
      shortest_hops: challenge.shortest_hops,
    };
  }

  /** The pinned, sanitised article of one title of the replayed route (start or any clicked title). */
  async get_replay_article(viewer: auth_user | undefined, attempt_id: string, title: string): Promise<attempt_article> {
    const { attempt, challenge } = await this.load_viewable(viewer, attempt_id);
    const moves = await this.store.find_moves(attempt_id);
    const wanted = normalize_title(title);
    const match = route_titles(challenge, moves).find((candidate) => wanted !== '' && same_title(candidate, wanted));
    if (!match) throw new NotFoundException(`"${wanted}" is not part of this replay`);
    const article = await this.knowledge.get_article(match, pin_date_for(challenge.utc_date, attempt.started_at));
    return {
      title: article.title,
      display_title: article.display_title,
      revision_id: article.revision_id,
      html: article.html,
      source_url: article.source_url,
      license: article.license,
    };
  }

  private async load_viewable(viewer: auth_user | undefined, attempt_id: string): Promise<{ attempt: attempt_entity; challenge: challenge_entity }> {
    let loaded: { attempt: attempt_entity; challenge: challenge_entity };
    try {
      loaded = await this.attempts.load_any(attempt_id);
    } catch (err) {
      if (err instanceof NotFoundException) throw new NotFoundException('replay not found');
      throw err;
    }
    // a race that is still running has no replay yet (and must not leak its route)
    if (loaded.attempt.status === 'active') throw new NotFoundException('replay not found (the race is still running)');
    await this.assert_spoiler_free(viewer, loaded.attempt, loaded.challenge);
    return loaded;
  }

  private async assert_spoiler_free(viewer: auth_user | undefined, attempt: attempt_entity, challenge: challenge_entity): Promise<void> {
    const now = this.time.now();
    if (!is_live_daily(attempt, challenge, now)) return;
    if (viewer?.user_id === attempt.user_id) return;
    if (viewer) {
      const own = await this.store.find_daily_attempt(viewer.user_id, challenge.challenge_id);
      if (own && unlocks_daily_replays(own, challenge, now)) return;
    }
    throw new ForbiddenException(spoiler_message(challenge.theme));
  }
}

/**
 * Whether the viewer's own attempt of today's daily unlocks its replays: won, lost or expired (also an active one
 * past its deadline), or abandoned after at least one move. Abandoning with 0 moves only to peek does not count.
 */
export function unlocks_daily_replays(
  own: Pick<attempt_entity, 'status' | 'hops' | 'started_at'>,
  challenge: Pick<challenge_entity, 'duration_s'>,
  now: Date,
): boolean {
  switch (own.status) {
    case 'won':
    case 'lost':
    case 'expired':
      return true;
    case 'abandoned':
      return own.hops >= 1;
    case 'active':
      return is_expired(own.started_at, challenge.duration_s, now);
    default:
      return false;
  }
}

/** Today's (or a future) daily: its routes are spoilers until the UTC day is over. */
export function is_live_daily(attempt: Pick<attempt_entity, 'mode'>, challenge: Pick<challenge_entity, 'utc_date'>, now: Date): boolean {
  return attempt.mode === 'daily' && challenge.utc_date !== null && String(challenge.utc_date) >= utc_date_of(now);
}

function route_titles(challenge: challenge_entity, moves: move_entity[]): string[] {
  return [challenge.start_title, ...moves.map((move) => move.to_title)];
}
