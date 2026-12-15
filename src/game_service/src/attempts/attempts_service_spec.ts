import {
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { challenge_entity } from '../challenges/challenge_entity.js';
import type { challenges_service } from '../challenges/challenges_service.js';
import type { clock } from '../common/clock.js';
import { normalize_title } from '../common/wiki_title.js';
import type { knowledge_client } from '../knowledge/knowledge_client.js';
import type { attempt_entity } from './attempt_entity.js';
import type { attempts_store, attempts_tx } from './attempts_store.js';
import { attempts_service } from './attempts_service.js';
import type { move_entity } from './move_entity.js';
import type { outbox_dispatcher } from '../outbox/outbox_dispatcher.js';
import type { duel_hooks } from './duel_hooks.js';
import type { attempt_finished_payload, new_outbox_event } from '../outbox/outbox_events.js';

// ---------------------------------------------------------------- fakes
// Rendered link sets of the pinned revisions (keys: canonical titles).
// Minecraft -> Mojang Studios -> Sweden -> Japan (target); "Nippon" redirects to Japan.
const LINKS: Record<string, string[]> = {
  Minecraft: ['Mojang Studios', 'Sweden', 'Nowhere'],
  'Mojang Studios': ['Sweden', 'Minecraft'],
  Sweden: ['Nippon', 'Minecraft'],
  Nowhere: [],
};
const REDIRECTS: Record<string, string> = { Nippon: 'Japan' };
const DISPLAY: Record<string, string> = { Minecraft: '<i>Minecraft</i>' };

class fake_knowledge {
  down = false;
  validate_calls: Array<{ from_title: string; to_title: string; utc_date: string }> = [];
  article_calls: Array<{ title: string; utc_date: string }> = [];
  hint_calls: unknown[] = [];
  pins = new Map<string, number>();

  private guard() {
    if (this.down) throw new ServiceUnavailableException('knowledge_service is unavailable');
  }
  async validate_link(from_title: string, to_title: string, utc_date: string) {
    this.guard();
    this.validate_calls.push({ from_title, to_title, utc_date });
    const links = LINKS[from_title] ?? [];
    const norm = normalize_title(to_title);
    if (!links.includes(norm)) return { valid: false, reason: `"${norm}" is not a link in "${from_title}"` };
    const canonical = REDIRECTS[norm] ?? norm;
    return { valid: true, canonical_title: canonical, display_title: DISPLAY[canonical] ?? canonical };
  }
  async get_article(title: string, utc_date: string) {
    this.guard();
    this.article_calls.push({ title, utc_date });
    this.pins.set(`${utc_date}|${title}`, 1000 + title.length);
    return {
      title,
      display_title: DISPLAY[title] ?? title,
      revision_id: 1000 + title.length,
      html: `<section><p>${title}</p></section>`,
      link_count: (LINKS[title] ?? []).length,
      source_url: `https://en.wikipedia.org/w/index.php?title=${title}&oldid=${1000 + title.length}`,
      license: 'CC BY-SA 4.0',
    };
  }
  known_pin(title: string, utc_date: string) {
    const revision_id = this.pins.get(`${utc_date}|${title}`);
    return revision_id ? { revision_id, display_title: title } : null;
  }
  async get_summary_or_fallback(title: string) {
    if (this.down) return { title, display_title: title, description: null, extract: null, thumbnail_url: null };
    return {
      title,
      display_title: DISPLAY[title] ?? title,
      description: title === 'Japan' ? 'Island country in East Asia' : null,
      extract: title === 'Japan' ? 'Japan is an island country...' : null,
      thumbnail_url: title === 'Japan' ? 'https://upload.wikimedia.org/x.png' : null,
    };
  }
  async hint(current_title: string, target_title: string, route_titles: string[], utc_date: string) {
    this.guard();
    this.hint_calls.push({ current_title, target_title, route_titles, utc_date });
    return { hint_text: 'Look at the country this studio is based in.', source: 'heuristic' as const };
  }
}

// In-memory store with transactional semantics: writes inside with_transaction
// are applied only when the callback resolves (a throw rolls everything back).
class fake_store {
  attempts = new Map<string, attempt_entity>();
  challenges = new Map<string, challenge_entity>();
  moves: move_entity[] = [];
  outbox: new_outbox_event[] = [];
  insert_move_calls = 0;

  async with_transaction<result_type>(work: (tx: attempts_tx) => Promise<result_type>): Promise<result_type> {
    const staged_attempts = new Map<string, attempt_entity>();
    const staged_moves: move_entity[] = [];
    const staged_events: new_outbox_event[] = [];
    const tx: attempts_tx = {
      lock_attempt: async (id) => (this.attempts.has(id) ? { ...this.attempts.get(id)! } : null),
      find_challenge: async (id) => this.challenges.get(id) ?? null,
      find_moves: async (id) => this.moves.filter((m) => m.attempt_id === id).sort((a, b) => a.sequence - b.sequence),
      find_move_by_request_id: async (rid) => this.moves.find((m) => m.request_id === rid) ?? null,
      insert_move: async (m) => {
        this.insert_move_calls += 1;
        staged_moves.push({ ...m });
      },
      save_attempt: async (a) => {
        staged_attempts.set(a.attempt_id, { ...a });
      },
      insert_outbox_event: async (e) => {
        staged_events.push(e);
      },
    };
    const result = await work(tx);
    for (const [id, a] of staged_attempts) this.attempts.set(id, a);
    this.moves.push(...staged_moves);
    this.outbox.push(...staged_events);
    return result;
  }
  async find_attempt(id: string) {
    return this.attempts.has(id) ? { ...this.attempts.get(id)! } : null;
  }
  async find_challenge(id: string) {
    return this.challenges.get(id) ?? null;
  }
  async find_moves(id: string) {
    return this.moves.filter((m) => m.attempt_id === id).sort((a, b) => a.sequence - b.sequence);
  }
  async find_move_by_request_id(rid: string) {
    return this.moves.find((m) => m.request_id === rid) ?? null;
  }
  async find_daily_attempt(user_id: string, challenge_id: string) {
    return [...this.attempts.values()].find((a) => a.user_id === user_id && a.challenge_id === challenge_id && a.mode === 'daily') ?? null;
  }
  async insert_attempt(a: attempt_entity) {
    this.attempts.set(a.attempt_id, { ...a });
  }
  async expire_attempt(a: attempt_entity, finished_at: Date, elapsed_ms: number) {
    const cur = this.attempts.get(a.attempt_id);
    if (!cur || cur.status !== 'active' || cur.version !== a.version) return false;
    this.attempts.set(a.attempt_id, { ...cur, status: 'expired', score: 0, finished_at, elapsed_ms, version: cur.version + 1 });
    this.expire_attempt_calls += 1; // the real store writes the outbox row in the same SQL statement
    return true;
  }
  expire_attempt_calls = 0;
  hints_incremented: string[] = [];
  async increment_hints_used(id: string) {
    this.hints_incremented.push(id);
    const cur = this.attempts.get(id);
    if (cur && cur.status === 'active') this.attempts.set(id, { ...cur, hints_used: cur.hints_used + 1 });
  }
}

class fake_clock {
  current = new Date('2026-12-01T10:00:00.000Z');
  now() {
    return new Date(this.current);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

const USER = { user_id: '11111111-1111-4111-8111-111111111111', nickname: 'marco' };
const OTHER = { user_id: '22222222-2222-4222-8222-222222222222', nickname: 'other' };

function make_challenge(mode: 'daily' | 'practice', id: string, theme = 'general'): challenge_entity {
  return {
    challenge_id: id,
    utc_date: mode === 'daily' ? '2026-12-01' : null,
    mode,
    theme,
    wiki_lang: 'en',
    start_title: 'Minecraft',
    target_title: 'Japan',
    rules_version: 2,
    duration_s: 300,
    shortest_hops: 3,
    shortest_path: ['Minecraft', 'Sweden', 'Japan'],
    created_at: new Date('2026-12-01T00:00:00Z'),
  };
}

function setup() {
  const store = new fake_store();
  const knowledge = new fake_knowledge();
  const time = new fake_clock();
  const dailies = new Map<string, challenge_entity>();
  const outbox = { nudges: 0, nudge() { this.nudges += 1; } };
  const hooks = {
    moves: [] as attempt_entity[],
    abandons: [] as attempt_entity[],
    async after_move(a: attempt_entity) { if (a.mode === 'duel') this.moves.push(a); },
    async after_abandon(a: attempt_entity) { if (a.mode === 'duel') this.abandons.push(a); },
  };
  let practice_counter = 0;
  const practice_themes: string[] = [];
  const challenges = {
    get_or_create_daily: async (_now: Date, theme = 'general') => {
      const daily = dailies.get(theme) ?? make_challenge('daily', theme === 'general' ? 'c_daily' : `c_daily_${theme}`, theme);
      dailies.set(theme, daily);
      store.challenges.set(daily.challenge_id, daily);
      return daily;
    },
    create_practice: async (theme = 'general') => {
      practice_themes.push(theme);
      const c = make_challenge('practice', `c_practice_${++practice_counter}`, theme);
      store.challenges.set(c.challenge_id, c);
      return c;
    },
  };
  const service = new attempts_service(
    store as unknown as attempts_store,
    knowledge as unknown as knowledge_client,
    challenges as unknown as challenges_service,
    time as unknown as clock,
    outbox as unknown as outbox_dispatcher,
    hooks as unknown as duel_hooks,
  );
  return { service, store, knowledge, time, outbox, practice_themes, hooks };
}

const rid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const move = (to_title: string, n: number, expected_version: number) => ({ to_title, request_id: rid(n), expected_version });

// ---------------------------------------------------------------- tests
describe('attempts_service (v2)', () => {
  describe('create_attempt', () => {
    it('starts on the start article with 300 s and the target card', async () => {
      const { service } = setup();
      const state = await service.create_attempt(USER, 'daily');
      expect(state).toMatchObject({ status: 'active', version: 0, hops: 0, remaining_ms: 300_000, score: null });
      expect(state.current).toEqual({ title: 'Minecraft', display_title: '<i>Minecraft</i>', revision_id: null });
      expect(state.route).toEqual([{ title: 'Minecraft', display_title: '<i>Minecraft</i>' }]);
      expect(state.challenge.target).toEqual({
        title: 'Japan',
        display_title: 'Japan',
        description: 'Island country in East Asia',
        extract: 'Japan is an island country...',
        thumbnail_url: 'https://upload.wikimedia.org/x.png',
      });
      expect(state.challenge.duration_s).toBe(300);
    });

    it('allows only one daily attempt per account (409)', async () => {
      const { service } = setup();
      await service.create_attempt(USER, 'daily');
      await expect(service.create_attempt(USER, 'daily')).rejects.toBeInstanceOf(ConflictException);
      await expect(service.create_attempt(OTHER, 'daily')).resolves.toBeDefined();
    });

    it('allows one ranked daily per theme: another theme the same day is fine, the same theme again is 409', async () => {
      const { service } = setup();
      const general = await service.create_attempt(USER, 'daily');
      const games = await service.create_attempt(USER, 'daily', 'video_games');
      expect(general).toMatchObject({ theme: 'general', theme_label: 'General' });
      expect(games).toMatchObject({ theme: 'video_games', theme_label: 'Video games' });
      expect(games.challenge.challenge_id).not.toBe(general.challenge.challenge_id);
      await expect(service.create_attempt(USER, 'daily', 'video_games')).rejects.toThrow(/Video games/);
      await expect(service.create_attempt(USER, 'daily', 'pop_culture')).resolves.toMatchObject({ theme: 'pop_culture' });
    });

    it('passes the theme to practice races (unranked)', async () => {
      const { service, practice_themes } = setup();
      const state = await service.create_attempt(USER, 'practice', 'science_nature');
      expect(state).toMatchObject({ mode: 'practice', theme: 'science_nature', theme_label: 'Science & nature' });
      expect(practice_themes).toEqual(['science_nature']);
    });

    it('allows unlimited practice attempts', async () => {
      const { service } = setup();
      const a = await service.create_attempt(USER, 'practice');
      const b = await service.create_attempt(USER, 'practice');
      expect(a.challenge.challenge_id).not.toBe(b.challenge.challenge_id);
    });

    it('maps a token for a deleted account (FK violation) to 401, not 500', async () => {
      const { service, store } = setup();
      store.insert_attempt = async () => {
        throw Object.assign(new Error('violates foreign key constraint'), { code: '23503' });
      };
      await expect(service.create_attempt(USER, 'practice')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('get_current_article', () => {
    it('proxies the current article pinned to the daily date and exposes the revision in the state', async () => {
      const { service, knowledge, time } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      time.advance(10_000);
      const article = await service.get_current_article(USER, s0.attempt_id);
      expect(article).toMatchObject({ title: 'Minecraft', revision_id: 1009, license: 'CC BY-SA 4.0' });
      expect(article.html).toContain('<p>Minecraft</p>');
      expect(knowledge.article_calls).toEqual([{ title: 'Minecraft', utc_date: '2026-12-01' }]);
      const state = await service.get_attempt_state(USER, s0.attempt_id);
      expect(state.current.revision_id).toBe(1009);
    });

    it('pins practice articles to the attempt start date', async () => {
      const { service, knowledge, time } = setup();
      time.current = new Date('2026-12-02T23:59:00.000Z');
      const s0 = await service.create_attempt(USER, 'practice');
      time.advance(90_000); // crosses midnight
      await service.get_current_article(USER, s0.attempt_id);
      expect(knowledge.article_calls[0].utc_date).toBe('2026-12-02');
    });

    it('is owner only (404) and gone once finished (410)', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      await expect(service.get_current_article(OTHER, s0.attempt_id)).rejects.toBeInstanceOf(NotFoundException);
      await service.abandon(USER, s0.attempt_id);
      await expect(service.get_current_article(USER, s0.attempt_id)).rejects.toBeInstanceOf(GoneException);
    });

    it('maps a knowledge outage to 503', async () => {
      const { service, knowledge } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      knowledge.down = true;
      await expect(service.get_current_article(USER, s0.attempt_id)).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('submit_move', () => {
    it('accepts a link of the current article, normalising the title, and bumps the version', async () => {
      const { service, knowledge, time } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      time.advance(5_000);
      const s1 = await service.submit_move(USER, s0.attempt_id, move('mojang_Studios', 1, 0));
      expect(s1).toMatchObject({ version: 1, hops: 1, status: 'active' });
      expect(s1.current.title).toBe('Mojang Studios');
      expect(s1.route.map((r) => r.title)).toEqual(['Minecraft', 'Mojang Studios']);
      expect(knowledge.validate_calls[0]).toEqual({ from_title: 'Minecraft', to_title: 'Mojang Studios', utc_date: '2026-12-01' });
    });

    it('allows revisiting articles; every accepted click is one hop', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      await service.submit_move(USER, s0.attempt_id, move('Mojang Studios', 1, 0));
      const back = await service.submit_move(USER, s0.attempt_id, move('Minecraft', 2, 1));
      expect(back.current.title).toBe('Minecraft');
      expect(back.hops).toBe(2);
      expect(back.route.map((r) => r.title)).toEqual(['Minecraft', 'Mojang Studios', 'Minecraft']);
      expect(back.route[2].display_title).toBe('<i>Minecraft</i>');
    });

    it('has no hop limit', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      let state = s0;
      for (let i = 0; i < 12; i++) {
        state = await service.submit_move(USER, s0.attempt_id, move(i % 2 === 0 ? 'Mojang Studios' : 'Minecraft', i + 1, i));
      }
      expect(state.hops).toBe(12);
      expect(state.status).toBe('active');
    });

    it('rejects a title that is not a link in the current article (422) without changing state', async () => {
      const { service, store } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await expect(service.submit_move(USER, s0.attempt_id, move('Japan', 1, 0))).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(store.attempts.get(s0.attempt_id)).toMatchObject({ hops: 0, version: 0, current_title: 'Minecraft' });
      expect(store.moves).toHaveLength(0);
    });

    it('wins when the canonical title (redirect resolved) equals the target and scores 1000 - 50*hops - floor(s)', async () => {
      const { service, time } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      time.advance(10_000);
      await service.submit_move(USER, s0.attempt_id, move('Mojang Studios', 1, 0));
      time.advance(10_000);
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 2, 1));
      time.advance(22_400);
      const won = await service.submit_move(USER, s0.attempt_id, move('Nippon', 3, 2));
      expect(won.status).toBe('won');
      expect(won.current.title).toBe('Japan');
      expect(won.elapsed_ms).toBe(42_400);
      expect(won.score).toBe(1000 - 150 - 42);
      expect(won.remaining_ms).toBe(0);
    });

    it('is idempotent by request_id: a retry never double-applies', async () => {
      const { service, store, knowledge } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      const first = await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      const retry = await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      expect(retry.version).toBe(first.version);
      expect(retry.hops).toBe(1);
      expect(store.moves).toHaveLength(1);
      expect(store.insert_move_calls).toBe(1);
      expect(knowledge.validate_calls).toHaveLength(1);
    });

    it('rejects a request_id reused on a different attempt (409)', async () => {
      const { service } = setup();
      const a = await service.create_attempt(USER, 'practice');
      const b = await service.create_attempt(USER, 'practice');
      await service.submit_move(USER, a.attempt_id, move('Sweden', 7, 0));
      await expect(service.submit_move(USER, b.attempt_id, move('Sweden', 7, 0))).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects a stale expected_version (409) without applying it', async () => {
      const { service, store } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      await expect(service.submit_move(USER, s0.attempt_id, move('Nippon', 2, 0))).rejects.toBeInstanceOf(ConflictException);
      expect(store.moves).toHaveLength(1);
    });

    it('returns 410 and marks the attempt expired after 300 s', async () => {
      const { service, store, time } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      time.advance(300_001);
      await expect(service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0))).rejects.toBeInstanceOf(GoneException);
      expect(store.attempts.get(s0.attempt_id)).toMatchObject({ status: 'expired', score: 0, elapsed_ms: 300_000 });
      expect(store.moves).toHaveLength(0);
    });

    it('returns 410 for a finished attempt', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      await service.abandon(USER, s0.attempt_id);
      await expect(service.submit_move(USER, s0.attempt_id, move('Sweden', 2, 1))).rejects.toBeInstanceOf(GoneException);
    });

    it('hides other users attempts (404)', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await expect(service.submit_move(OTHER, s0.attempt_id, move('Sweden', 1, 0))).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.get_attempt_state(OTHER, s0.attempt_id)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('maps a knowledge_service outage to 503 without corrupting state, and the same request can be retried', async () => {
      const { service, store, knowledge } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      knowledge.down = true;
      await expect(service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0))).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(store.attempts.get(s0.attempt_id)).toMatchObject({ status: 'active', hops: 0, version: 0, current_title: 'Minecraft' });
      expect(store.moves).toHaveLength(0);
      knowledge.down = false;
      const ok = await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      expect(ok.version).toBe(1);
    });
  });

  describe('abandon', () => {
    it('gives up with score 0 and bumps the version', async () => {
      const { service, time } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      time.advance(12_345);
      const gave_up = await service.abandon(USER, s0.attempt_id);
      expect(gave_up).toMatchObject({ status: 'abandoned', score: 0, version: 2, hops: 1, elapsed_ms: 12_345, remaining_ms: 0 });
      await expect(service.abandon(USER, s0.attempt_id)).rejects.toBeInstanceOf(GoneException);
    });

    it('is owner only and expires overdue attempts instead (410)', async () => {
      const { service, store, time } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      await expect(service.abandon(OTHER, s0.attempt_id)).rejects.toBeInstanceOf(NotFoundException);
      time.advance(301_000);
      await expect(service.abandon(USER, s0.attempt_id)).rejects.toBeInstanceOf(GoneException);
      expect(store.attempts.get(s0.attempt_id)!.status).toBe('expired');
    });
  });

  describe('lazy expiry on read', () => {
    it('flips an overdue active attempt to expired with score 0', async () => {
      const { service, time } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      time.advance(400_000);
      const state = await service.get_attempt_state(USER, s0.attempt_id);
      expect(state).toMatchObject({ status: 'expired', score: 0, elapsed_ms: 300_000, remaining_ms: 0 });
    });
  });

  describe('get_result', () => {
    it('is only available once the attempt is finished (409 while active)', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await expect(service.get_result(USER, s0.attempt_id)).rejects.toBeInstanceOf(ConflictException);
    });

    it('returns the player route and the stored short route', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await service.submit_move(USER, s0.attempt_id, move('Mojang Studios', 1, 0));
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 2, 1));
      await service.submit_move(USER, s0.attempt_id, move('Nippon', 3, 2));
      const result = await service.get_result(USER, s0.attempt_id);
      expect(result).toMatchObject({ status: 'won', hops: 3, shortest_hops: 3, utc_date: '2026-12-01' });
      expect(result.route.map((r) => r.title)).toEqual(['Minecraft', 'Mojang Studios', 'Sweden', 'Japan']);
      expect(result.shortest_route).toEqual([
        { title: 'Minecraft', display_title: 'Minecraft' },
        { title: 'Sweden', display_title: 'Sweden' },
        { title: 'Japan', display_title: 'Japan' },
      ]);
    });
  });

  describe('get_hint', () => {
    it('is forbidden in daily mode (403)', async () => {
      const { service } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await expect(service.get_hint(USER, s0.attempt_id)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('proxies knowledge_service in practice mode with the route and pin date', async () => {
      const { service, knowledge } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      await service.submit_move(USER, s0.attempt_id, move('Mojang Studios', 1, 0));
      await expect(service.get_hint(USER, s0.attempt_id)).resolves.toEqual({
        hint_text: 'Look at the country this studio is based in.',
        source: 'heuristic',
      });
      expect(knowledge.hint_calls[0]).toEqual({
        current_title: 'Mojang Studios',
        target_title: 'Japan',
        route_titles: ['Minecraft', 'Mojang Studios'],
        utc_date: '2026-12-01',
      });
    });
  });

  describe('outbox (attempt_finished)', () => {
    const payload_of = (e: new_outbox_event) => e.payload as attempt_finished_payload;

    it('writes attempt_finished in the same transaction as the winning move', async () => {
      const { service, store, time, outbox } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await service.submit_move(USER, s0.attempt_id, move('Mojang Studios', 1, 0));
      expect(store.outbox).toHaveLength(0);
      time.advance(20_000);
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 2, 1));
      await service.submit_move(USER, s0.attempt_id, move('Nippon', 3, 2));
      expect(store.outbox).toHaveLength(1);
      const event = store.outbox[0];
      expect(event.event_type).toBe('attempt_finished');
      expect(event.event_id).toMatch(/^[0-9a-f-]{36}$/);
      expect(payload_of(event)).toEqual({
        attempt_id: s0.attempt_id,
        user_id: USER.user_id,
        nickname: 'marco',
        mode: 'daily',
        status: 'won',
        score: 1000 - 150 - 20,
        hops: 3,
        elapsed_ms: 20_000,
        hints_used: 0,
        utc_date: '2026-12-01',
        start_title: 'Minecraft',
        target_title: 'Japan',
        route_titles: ['Minecraft', 'Mojang Studios', 'Sweden', 'Japan'],
        finished_at: '2026-12-01T10:00:20.000Z',
        shortest_hops: 3,
        theme: 'general',
        theme_label: 'General',
      });
      expect(event.occurred_at.toISOString()).toBe('2026-12-01T10:00:20.000Z');
      expect(outbox.nudges).toBeGreaterThan(0);
    });

    it('carries the theme of a themed daily', async () => {
      const { service, store } = setup();
      const s0 = await service.create_attempt(USER, 'daily', 'pop_culture');
      await service.abandon(USER, s0.attempt_id);
      expect(payload_of(store.outbox[0])).toMatchObject({ mode: 'daily', status: 'abandoned', theme: 'pop_culture', theme_label: 'Pop culture' });
      const result = await service.get_result(USER, s0.attempt_id);
      expect(result).toMatchObject({ theme: 'pop_culture', theme_label: 'Pop culture' });
    });

    it('a replayed winning move does not emit twice', async () => {
      const { service, store } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      await service.submit_move(USER, s0.attempt_id, move('Nippon', 2, 1));
      await service.submit_move(USER, s0.attempt_id, move('Nippon', 2, 1));
      expect(store.outbox).toHaveLength(1);
    });

    it('emits nothing when the transaction rolls back (knowledge outage, illegal move)', async () => {
      const { service, store, knowledge } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      await expect(service.submit_move(USER, s0.attempt_id, move('Japan', 1, 0))).rejects.toBeInstanceOf(UnprocessableEntityException);
      knowledge.down = true;
      await expect(service.submit_move(USER, s0.attempt_id, move('Sweden', 2, 0))).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(store.outbox).toHaveLength(0);
    });

    it('emits on abandon with the route so far', async () => {
      const { service, store, time } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      time.advance(5_000);
      await service.abandon(USER, s0.attempt_id);
      expect(store.outbox).toHaveLength(1);
      expect(payload_of(store.outbox[0])).toMatchObject({
        mode: 'practice',
        status: 'abandoned',
        score: 0,
        hops: 1,
        elapsed_ms: 5_000,
        route_titles: ['Minecraft', 'Sweden'],
        utc_date: '2026-12-01',
      });
    });

    it('emits on lazy expiry inside a move or abandon transaction', async () => {
      const { service, store, time } = setup();
      const a = await service.create_attempt(USER, 'practice');
      const b = await service.create_attempt(USER, 'practice');
      time.advance(301_000);
      await expect(service.submit_move(USER, a.attempt_id, move('Sweden', 1, 0))).rejects.toBeInstanceOf(GoneException);
      await expect(service.abandon(USER, b.attempt_id)).rejects.toBeInstanceOf(GoneException);
      expect(store.outbox.map((e) => payload_of(e).status)).toEqual(['expired', 'expired']);
      expect(payload_of(store.outbox[0])).toMatchObject({ score: 0, elapsed_ms: 300_000, finished_at: '2026-12-01T10:05:00.000Z' });
    });

    it('lazy expiry on read goes through the store (atomic UPDATE + outbox INSERT) and nudges the dispatcher', async () => {
      const { service, store, time, outbox } = setup();
      const s0 = await service.create_attempt(USER, 'daily');
      time.advance(400_000);
      const before = outbox.nudges;
      await service.get_attempt_state(USER, s0.attempt_id);
      expect(store.expire_attempt_calls).toBe(1);
      expect(outbox.nudges).toBe(before + 1);
    });

    it('counts served hints and reports them in the event', async () => {
      const { service, store, knowledge } = setup();
      const s0 = await service.create_attempt(USER, 'practice');
      await service.get_hint(USER, s0.attempt_id);
      await service.get_hint(USER, s0.attempt_id);
      knowledge.down = true;
      await expect(service.get_hint(USER, s0.attempt_id)).rejects.toBeInstanceOf(ServiceUnavailableException);
      knowledge.down = false;
      expect(store.attempts.get(s0.attempt_id)!.hints_used).toBe(2);
      await service.submit_move(USER, s0.attempt_id, move('Sweden', 1, 0));
      await service.submit_move(USER, s0.attempt_id, move('Nippon', 2, 1));
      expect(payload_of(store.outbox[0])).toMatchObject({ status: 'won', hints_used: 2, mode: 'practice' });
    });
  });

  describe('duel attempts (arena)', () => {
    // arena_service inserts duel attempts directly; started_at is the match's starts_at (after a 5 s countdown)
    function add_duel(store: fake_store, time: fake_clock, starts_in_ms = 5000): string {
      const challenge = { ...make_challenge('practice', 'c_duel'), mode: 'duel' as const };
      store.challenges.set(challenge.challenge_id, challenge);
      const attempt_id = '33333333-3333-4333-8333-333333333333';
      store.attempts.set(attempt_id, {
        attempt_id, user_id: USER.user_id, challenge_id: 'c_duel', mode: 'duel', current_title: 'Minecraft', status: 'active',
        started_at: new Date(time.now().getTime() + starts_in_ms), finished_at: null, elapsed_ms: null, hops: 0, score: null, version: 0, hints_used: 0,
      });
      return attempt_id;
    }

    it('rejects moves during the countdown (409) and accepts them once the match is live', async () => {
      const { service, store, time, hooks } = setup();
      const id = add_duel(store, time);
      await expect(service.submit_move(USER, id, move('Sweden', 1, 0))).rejects.toBeInstanceOf(ConflictException);
      time.advance(5000);
      const state = await service.submit_move(USER, id, move('Sweden', 2, 0));
      expect(state).toMatchObject({ mode: 'duel', hops: 1 });
      expect(hooks.moves.map((a) => a.hops)).toEqual([1]);
    });

    it('never writes attempt_finished for a duel (win, abandon, expiry) and tells the arena', async () => {
      const { service, store, time, hooks } = setup();
      const id = add_duel(store, time, 0);
      await service.submit_move(USER, id, move('Sweden', 1, 0));
      const won = await service.submit_move(USER, id, move('Nippon', 2, 1));
      expect(won.status).toBe('won');
      expect(hooks.moves.at(-1)?.status).toBe('won');
      expect(store.outbox).toHaveLength(0);

      store.attempts.delete(id);
      const id2 = add_duel(store, time, 0);
      await service.abandon(USER, id2);
      expect(hooks.abandons).toHaveLength(1);
      expect(store.outbox).toHaveLength(0);

      store.attempts.delete(id2);
      const id3 = add_duel(store, time, 0);
      time.advance(301_000);
      await expect(service.submit_move(USER, id3, move('Sweden', 9, 0))).rejects.toBeInstanceOf(GoneException);
      expect(store.outbox).toHaveLength(0);
    });

    it('rejects hints for duel attempts (403)', async () => {
      const { service, store, time, knowledge } = setup();
      const id = add_duel(store, time, 0);
      await expect(service.get_hint(USER, id)).rejects.toBeInstanceOf(ForbiddenException);
      expect(knowledge.hint_calls).toHaveLength(0);
    });
  });
});
