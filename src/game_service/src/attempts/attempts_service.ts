import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { auth_user } from '../auth/auth_types.js';
import type { challenge_entity } from '../challenges/challenge_entity.js';
import { challenges_service } from '../challenges/challenges_service.js';
import { clock } from '../common/clock.js';
import { is_foreign_key_violation, is_unique_violation } from '../common/pg_errors.js';
import { normalize_title, same_title } from '../common/wiki_title.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import { outbox_dispatcher } from '../outbox/outbox_dispatcher.js';
import { build_attempt_finished_event } from '../outbox/outbox_events.js';
import { DEFAULT_THEME, theme_label, theme_or_default } from '../themes/themes.js';
import type { attempt_entity, attempt_status } from './attempt_entity.js';
import { attempts_store, type attempts_tx } from './attempts_store.js';
import type { article_ref, attempt_article, attempt_result, attempt_state, submit_move_dto } from './dto/attempt_dtos.js';
import { compute_score, deadline_ms, elapsed_ms_between, is_expired, pin_date_for, remaining_ms } from './game_rules.js';
import type { move_entity } from './move_entity.js';
import { duel_hooks } from './duel_hooks.js';

type move_tx_result =
  | { kind: 'applied'; attempt: attempt_entity; challenge: challenge_entity; moves: move_entity[] }
  | { kind: 'replay'; move: move_entity }
  | { kind: 'finished' }
  | { kind: 'expired' };

type finish_tx_result = { kind: 'applied'; attempt: attempt_entity; challenge: challenge_entity } | { kind: 'finished' } | { kind: 'expired' };

@Injectable()
export class attempts_service {
  private readonly logger = new Logger('attempts_service');

  constructor(
    private readonly store: attempts_store,
    private readonly knowledge: knowledge_client,
    private readonly challenges: challenges_service,
    private readonly time: clock,
    private readonly outbox: outbox_dispatcher,
    @Optional() private readonly duels?: duel_hooks,
  ) {}

  // ---------------------------------------------------------------- create
  // daily: the single ranked attempt of today's daily of that theme; practice: random verified pair (of the theme, if given).
  async create_attempt(user: auth_user, mode: 'daily' | 'practice', theme: string = DEFAULT_THEME): Promise<attempt_state> {
    let challenge: challenge_entity;
    if (mode === 'daily') {
      challenge = await this.challenges.get_or_create_daily(this.time.now(), theme);
      const existing = await this.store.find_daily_attempt(user.user_id, challenge.challenge_id);
      if (existing) throw new ConflictException(`${already_played_message(theme)} (attempt ${existing.attempt_id})`);
    } else {
      challenge = await this.challenges.create_practice(theme, this.time.now());
    }

    // started_at is taken after challenge generation, which may take a while on a cold day.
    const attempt: attempt_entity = {
      attempt_id: randomUUID(),
      user_id: user.user_id,
      challenge_id: challenge.challenge_id,
      mode,
      current_title: challenge.start_title,
      status: 'active',
      started_at: this.time.now(),
      finished_at: null,
      elapsed_ms: null,
      hops: 0,
      score: null,
      version: 0,
      hints_used: 0,
    };
    try {
      await this.store.insert_attempt(attempt);
    } catch (err) {
      if (is_unique_violation(err)) throw new ConflictException(already_played_message(theme));
      // validly signed token whose account no longer exists (e.g. database reset)
      if (is_foreign_key_violation(err)) throw new UnauthorizedException('account no longer exists, please log in again');
      throw err;
    }
    this.logger.log({ message: 'attempt started', attempt_id: attempt.attempt_id, mode, theme, challenge_id: challenge.challenge_id });
    return this.build_state(attempt, challenge, []);
  }

  // ---------------------------------------------------------------- read
  async get_attempt_state(user: auth_user, attempt_id: string): Promise<attempt_state> {
    const { attempt, challenge } = await this.load_owned(user, attempt_id);
    const moves = await this.store.find_moves(attempt_id);
    return this.build_state(attempt, challenge, moves);
  }

  // Loads an attempt the user owns and applies lazy expiry.
  async load_owned(user: auth_user, attempt_id: string): Promise<{ attempt: attempt_entity; challenge: challenge_entity }> {
    const attempt = await this.store.find_attempt(attempt_id);
    if (!attempt || attempt.user_id !== user.user_id) throw new NotFoundException('attempt not found');
    return this.with_lazy_expiry(attempt);
  }

  // Loads any attempt (no ownership check: replays decide who may see it) and applies lazy expiry.
  async load_any(attempt_id: string): Promise<{ attempt: attempt_entity; challenge: challenge_entity }> {
    const attempt = await this.store.find_attempt(attempt_id);
    if (!attempt) throw new NotFoundException('attempt not found');
    return this.with_lazy_expiry(attempt);
  }

  private async with_lazy_expiry(loaded: attempt_entity): Promise<{ attempt: attempt_entity; challenge: challenge_entity }> {
    let attempt = loaded;
    const attempt_id = attempt.attempt_id;
    const challenge = await this.store.find_challenge(attempt.challenge_id);
    if (!challenge) throw new NotFoundException('challenge not found');

    const now = this.time.now();
    if (attempt.status === 'active' && is_expired(attempt.started_at, challenge.duration_s, now)) {
      const finished_at = new Date(deadline_ms(attempt.started_at, challenge.duration_s));
      const elapsed = challenge.duration_s * 1000;
      const flipped = await this.store.expire_attempt(attempt, finished_at, elapsed);
      if (flipped) {
        attempt = { ...attempt, status: 'expired', score: 0, finished_at, elapsed_ms: elapsed, version: attempt.version + 1 };
        this.outbox.nudge(); // expire_attempt wrote the attempt_finished event
      } else {
        // a concurrent writer changed it first; read the committed row
        attempt = (await this.store.find_attempt(attempt_id)) ?? attempt;
      }
    }
    return { attempt, challenge };
  }

  // ---------------------------------------------------------------- article
  // The CURRENT article of an active attempt, pinned to the attempt's revision date.
  async get_current_article(user: auth_user, attempt_id: string): Promise<attempt_article> {
    const { attempt, challenge } = await this.load_owned(user, attempt_id);
    if (attempt.status !== 'active') throw new GoneException(`attempt is already finished (${attempt.status})`);
    const article = await this.knowledge.get_article(attempt.current_title, pin_date_for(challenge.utc_date, attempt.started_at));
    return {
      title: article.title,
      display_title: article.display_title,
      revision_id: article.revision_id,
      html: article.html,
      source_url: article.source_url,
      license: article.license,
    };
  }

  // ---------------------------------------------------------------- move
  async submit_move(user: auth_user, attempt_id: string, input: submit_move_dto): Promise<attempt_state> {
    // Fast idempotent path: the request was already applied.
    const prior = await this.store.find_move_by_request_id(input.request_id);
    if (prior) return this.replay(user, attempt_id, prior);

    const to_title = normalize_title(input.to_title);
    if (!to_title) throw new UnprocessableEntityException('illegal move: empty title');

    let result: move_tx_result;
    try {
      result = await this.store.with_transaction(async (tx): Promise<move_tx_result> => {
        const attempt = await tx.lock_attempt(attempt_id); // SELECT ... FOR UPDATE
        if (!attempt || attempt.user_id !== user.user_id) throw new NotFoundException('attempt not found');

        // Re-check under the row lock: a concurrent retry may have just committed.
        const again = await tx.find_move_by_request_id(input.request_id);
        if (again) return { kind: 'replay', move: again };

        if (attempt.status !== 'active') return { kind: 'finished' };

        const challenge = await tx.find_challenge(attempt.challenge_id);
        if (!challenge) throw new NotFoundException('challenge not found');

        const now = this.time.now();
        if (is_expired(attempt.started_at, challenge.duration_s, now)) {
          await this.expire_in_tx(tx, user, attempt, challenge);
          return { kind: 'expired' };
        }

        // arena duels: both attempts start at the match's starts_at, after a countdown
        if (now.getTime() < attempt.started_at.getTime()) throw new ConflictException('the race has not started yet');

        if (attempt.version !== input.expected_version) {
          throw new ConflictException(`version mismatch: expected ${input.expected_version}, current ${attempt.version}`);
        }

        // knowledge_service outages throw 503 here, rolling the transaction back untouched.
        const pin_date = pin_date_for(challenge.utc_date, attempt.started_at);
        const validation = await this.knowledge.validate_link(attempt.current_title, to_title, pin_date);
        if (!validation.valid) {
          throw new UnprocessableEntityException(
            validation.reason ? `illegal move: ${validation.reason}` : `illegal move: "${to_title}" is not linked from "${attempt.current_title}"`,
          );
        }
        const canonical = normalize_title(validation.canonical_title || to_title);
        const hops_after_move = attempt.hops + 1;
        const status: attempt_status = same_title(canonical, challenge.target_title) ? 'won' : 'active';

        const move: move_entity = {
          attempt_id,
          sequence: hops_after_move,
          request_id: input.request_id,
          from_title: attempt.current_title,
          to_title: canonical,
          to_display_title: (validation.display_title || canonical).slice(0, 1024),
          accepted_at: now,
        };
        await tx.insert_move(move);

        const updated: attempt_entity = {
          ...attempt,
          current_title: canonical,
          hops: hops_after_move,
          version: attempt.version + 1,
          status,
        };
        if (status !== 'active') {
          const elapsed = elapsed_ms_between(attempt.started_at, now, challenge.duration_s);
          updated.finished_at = now;
          updated.elapsed_ms = elapsed;
          updated.score = compute_score(status, hops_after_move, elapsed);
        }
        await tx.save_attempt(updated);
        const moves = await tx.find_moves(attempt_id);
        const all_moves = moves.some((m) => m.request_id === move.request_id) ? moves : [...moves, move];
        if (status !== 'active') {
          const route_titles = build_route(challenge, all_moves).map((step) => step.title);
          await emit_finished(tx, updated, challenge, route_titles, user.nickname);
        }
        return { kind: 'applied', attempt: updated, challenge, moves: all_moves };
      });
    } catch (err) {
      // Same request_id raced on another connection, or was used on another attempt.
      if (is_unique_violation(err)) {
        const existing = await this.store.find_move_by_request_id(input.request_id);
        if (existing) return this.replay(user, attempt_id, existing);
      }
      throw err;
    }

    if (result.kind === 'expired' || (result.kind === 'applied' && result.attempt.status !== 'active')) this.outbox.nudge();
    switch (result.kind) {
      case 'replay':
        return this.replay(user, attempt_id, result.move);
      case 'finished':
        throw new GoneException('attempt is already finished');
      case 'expired':
        throw new GoneException('attempt has expired');
      case 'applied':
        if (result.attempt.status !== 'active') this.log_finished(result.attempt);
        if (this.duels) await this.duels.after_move(result.attempt);
        return this.build_state(result.attempt, result.challenge, result.moves);
    }
  }

  private async replay(user: auth_user, attempt_id: string, move: move_entity): Promise<attempt_state> {
    if (move.attempt_id !== attempt_id) throw new ConflictException('request_id was already used for a different attempt');
    return this.get_attempt_state(user, attempt_id);
  }

  // ---------------------------------------------------------------- abandon
  async abandon(user: auth_user, attempt_id: string): Promise<attempt_state> {
    const result = await this.store.with_transaction(async (tx): Promise<finish_tx_result> => {
      const attempt = await tx.lock_attempt(attempt_id);
      if (!attempt || attempt.user_id !== user.user_id) throw new NotFoundException('attempt not found');
      if (attempt.status !== 'active') return { kind: 'finished' };
      const challenge = await tx.find_challenge(attempt.challenge_id);
      if (!challenge) throw new NotFoundException('challenge not found');

      const now = this.time.now();
      if (is_expired(attempt.started_at, challenge.duration_s, now)) {
        await this.expire_in_tx(tx, user, attempt, challenge);
        return { kind: 'expired' };
      }
      const updated: attempt_entity = {
        ...attempt,
        status: 'abandoned',
        score: 0,
        finished_at: now,
        elapsed_ms: elapsed_ms_between(attempt.started_at, now, challenge.duration_s),
        version: attempt.version + 1,
      };
      await tx.save_attempt(updated);
      const moves = await tx.find_moves(attempt_id);
      const route_titles = build_route(challenge, moves).map((step) => step.title);
      await emit_finished(tx, updated, challenge, route_titles, user.nickname);
      return { kind: 'applied', attempt: updated, challenge };
    });

    if (result.kind !== 'finished') this.outbox.nudge();
    if (result.kind === 'finished') throw new GoneException('attempt is already finished');
    if (result.kind === 'expired') throw new GoneException('attempt has expired');
    this.log_finished(result.attempt);
    if (this.duels) await this.duels.after_abandon(result.attempt);
    const moves = await this.store.find_moves(attempt_id);
    return this.build_state(result.attempt, result.challenge, moves);
  }

  // ---------------------------------------------------------------- result
  async get_result(user: auth_user, attempt_id: string): Promise<attempt_result> {
    const { attempt, challenge } = await this.load_owned(user, attempt_id);
    if (attempt.status === 'active') throw new ConflictException('attempt is still active');
    const moves = await this.store.find_moves(attempt_id);
    const route = build_route(challenge, moves);
    const shortest_path = Array.isArray(challenge.shortest_path) ? challenge.shortest_path : [];
    const shortest_route: article_ref[] = shortest_path.map((title) => ({ title, display_title: title }));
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
      challenge: {
        challenge_id: challenge.challenge_id,
        start: { title: challenge.start_title, display_title: route[0].display_title },
        target: { title: challenge.target_title, display_title: challenge.target_title },
      },
      route,
      shortest_route,
      shortest_hops: challenge.shortest_hops,
    };
  }

  // ---------------------------------------------------------------- hint
  async get_hint(user: auth_user, attempt_id: string): Promise<{ hint_text: string; source: 'llm' | 'heuristic' }> {
    const { attempt, challenge } = await this.load_owned(user, attempt_id);
    if (attempt.mode === 'duel') throw new ForbiddenException('hints are not available in ranked matches');
    if (attempt.mode !== 'practice') throw new ForbiddenException('hints are only available in practice races');
    if (attempt.status !== 'active') throw new GoneException('attempt is already finished');
    const moves = await this.store.find_moves(attempt_id);
    const route_titles = build_route(challenge, moves).map((step) => step.title);
    const hint = await this.knowledge.hint(attempt.current_title, challenge.target_title, route_titles, pin_date_for(challenge.utc_date, attempt.started_at));
    // counted only once a hint was actually served (knowledge_service outages do not count)
    await this.store.increment_hints_used(attempt_id);
    return { hint_text: hint.hint_text, source: hint.source };
  }

  // ---------------------------------------------------------------- state assembly
  // Never fails because of knowledge_service: summaries fall back to the bare title.
  async build_state(attempt: attempt_entity, challenge: challenge_entity, moves: move_entity[]): Promise<attempt_state> {
    const route = build_route(challenge, moves);
    const [start, target] = await Promise.all([
      this.knowledge.get_summary_or_fallback(challenge.start_title),
      this.knowledge.get_summary_or_fallback(challenge.target_title),
    ]);
    if (moves.length === 0) route[0] = { title: challenge.start_title, display_title: start.display_title || challenge.start_title };
    const current_ref = route[route.length - 1];
    const pin = this.knowledge.known_pin(attempt.current_title, pin_date_for(challenge.utc_date, attempt.started_at));
    const active = attempt.status === 'active';

    return {
      attempt_id: attempt.attempt_id,
      mode: attempt.mode,
      theme: theme_or_default(challenge.theme),
      theme_label: theme_label(challenge.theme),
      status: attempt.status,
      version: attempt.version,
      hops: attempt.hops,
      started_at: attempt.started_at.toISOString(),
      finished_at: attempt.finished_at ? attempt.finished_at.toISOString() : null,
      elapsed_ms: attempt.elapsed_ms,
      remaining_ms: remaining_ms(attempt.status, attempt.started_at, challenge.duration_s, this.time.now()),
      score: active ? null : (attempt.score ?? 0),
      challenge: {
        challenge_id: challenge.challenge_id,
        utc_date: challenge.utc_date,
        start: { title: challenge.start_title, display_title: start.display_title || challenge.start_title },
        target: {
          title: challenge.target_title,
          display_title: target.display_title || challenge.target_title,
          description: target.description ?? null,
          extract: target.extract ?? null,
          thumbnail_url: target.thumbnail_url ?? null,
        },
        duration_s: challenge.duration_s,
      },
      current: {
        title: attempt.current_title,
        display_title: current_ref?.display_title || attempt.current_title,
        revision_id: pin?.revision_id ?? null,
      },
      route,
    };
  }

  // Expires an overdue attempt inside a transaction and writes its attempt_finished event.
  private async expire_in_tx(tx: attempts_tx, user: auth_user, attempt: attempt_entity, challenge: challenge_entity): Promise<void> {
    const expired = expired_copy(attempt, challenge);
    await tx.save_attempt(expired);
    const moves = await tx.find_moves(attempt.attempt_id);
    const route_titles = build_route(challenge, moves).map((step) => step.title);
    await emit_finished(tx, expired, challenge, route_titles, user.nickname);
  }

  private log_finished(attempt: attempt_entity): void {
    this.logger.log({
      message: 'attempt finished',
      attempt_id: attempt.attempt_id,
      status: attempt.status,
      hops: attempt.hops,
      score: attempt.score,
    });
  }
}

// attempt_finished drives streaks, missions and stats in social_service: arena (duel) attempts never emit it,
// the arena module reports the match as arena_match_finished instead.
async function emit_finished(tx: attempts_tx, attempt: attempt_entity, challenge: challenge_entity, route_titles: string[], nickname: string): Promise<void> {
  if (attempt.mode === 'duel') return;
  await tx.insert_outbox_event(build_attempt_finished_event(attempt, challenge, route_titles, nickname));
}

function already_played_message(theme: string): string {
  return theme === DEFAULT_THEME ? "you already played today's race" : `you already played today's ${theme_label(theme)} race`;
}

export function build_route(challenge: challenge_entity, moves: move_entity[]): article_ref[] {
  return [
    { title: challenge.start_title, display_title: challenge.start_title },
    ...moves.map((m) => ({ title: m.to_title, display_title: m.to_display_title || m.to_title })),
  ];
}

function expired_copy(attempt: attempt_entity, challenge: challenge_entity): attempt_entity {
  return {
    ...attempt,
    status: 'expired',
    score: 0,
    finished_at: new Date(deadline_ms(attempt.started_at, challenge.duration_s)),
    elapsed_ms: challenge.duration_s * 1000,
    version: attempt.version + 1,
  };
}
