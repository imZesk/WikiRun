import { ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { challenge_entity } from '../challenges/challenge_entity.js';
import type { challenges_service } from '../challenges/challenges_service.js';
import type { clock } from '../common/clock.js';
import type { knowledge_client } from '../knowledge/knowledge_client.js';
import type { outbox_dispatcher } from '../outbox/outbox_dispatcher.js';
import type { attempt_entity, attempt_status } from '../attempts/attempt_entity.js';
import { attempts_service } from '../attempts/attempts_service.js';
import type { attempts_store } from '../attempts/attempts_store.js';
import type { move_entity } from '../attempts/move_entity.js';
import { is_live_daily, replays_service, spoiler_message, SPOILER_MESSAGE, unlocks_daily_replays } from './replays_service.js';

// ---------------------------------------------------------------- fakes
const NOW = new Date('2026-12-02T12:00:00.000Z');
const OWNER = { user_id: '11111111-1111-4111-8111-111111111111', nickname: 'marco' };
const VIEWER = { user_id: '22222222-2222-4222-8222-222222222222', nickname: 'kenji_t' };

class fake_store {
  attempts = new Map<string, attempt_entity>();
  challenges = new Map<string, challenge_entity>();
  moves: move_entity[] = [];
  nicknames = new Map<string, string>([
    [OWNER.user_id, OWNER.nickname],
    [VIEWER.user_id, VIEWER.nickname],
  ]);
  async find_attempt(id: string) {
    return this.attempts.has(id) ? { ...this.attempts.get(id)! } : null;
  }
  async find_challenge(id: string) {
    return this.challenges.get(id) ?? null;
  }
  async find_moves(id: string) {
    return this.moves.filter((m) => m.attempt_id === id).sort((a, b) => a.sequence - b.sequence);
  }
  async find_user_nickname(id: string) {
    return this.nicknames.get(id) ?? null;
  }
  async find_daily_attempt(user_id: string, challenge_id: string) {
    return [...this.attempts.values()].find((a) => a.user_id === user_id && a.challenge_id === challenge_id && a.mode === 'daily') ?? null;
  }
  async expire_attempt(a: attempt_entity, finished_at: Date, elapsed_ms: number) {
    const cur = this.attempts.get(a.attempt_id);
    if (!cur || cur.status !== 'active' || cur.version !== a.version) return false;
    this.attempts.set(a.attempt_id, { ...cur, status: 'expired', score: 0, finished_at, elapsed_ms, version: cur.version + 1 });
    return true;
  }
}

class fake_knowledge {
  down = false;
  article_calls: Array<{ title: string; utc_date: string }> = [];
  async get_article(title: string, utc_date: string) {
    if (this.down) throw new ServiceUnavailableException('knowledge_service is unavailable');
    this.article_calls.push({ title, utc_date });
    return {
      title,
      display_title: title,
      revision_id: 4242,
      html: `<section><p>${title}</p></section>`,
      link_count: 1,
      source_url: `https://en.wikipedia.org/w/index.php?title=${title}&oldid=4242`,
      license: 'CC BY-SA 4.0',
    };
  }
}

function challenge(id: string, mode: 'daily' | 'practice', utc_date: string | null, theme = 'general'): challenge_entity {
  return {
    challenge_id: id,
    utc_date,
    mode,
    theme,
    wiki_lang: 'en',
    start_title: 'Pac-Man',
    target_title: 'Rembrandt',
    rules_version: 2,
    duration_s: 300,
    shortest_hops: 3,
    shortest_path: ['Pac-Man', 'Netherlands', 'Rembrandt'],
    created_at: new Date('2026-12-01T00:00:00Z'),
  };
}

let counter = 0;
function attempt(user_id: string, c: challenge_entity, status: attempt_status, started_at = new Date('2026-12-02T10:00:00.000Z')): attempt_entity {
  counter += 1;
  const finished = status !== 'active';
  return {
    attempt_id: `aaaaaaaa-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    user_id,
    challenge_id: c.challenge_id,
    mode: c.mode,
    current_title: c.start_title,
    status,
    started_at,
    finished_at: finished ? new Date(started_at.getTime() + 6000) : null,
    elapsed_ms: finished ? 6000 : null,
    hops: 0,
    score: status === 'won' ? 844 : finished ? 0 : null,
    version: 0,
    hints_used: 0,
  };
}

function setup() {
  const store = new fake_store();
  const knowledge = new fake_knowledge();
  const time = { now: () => new Date(NOW) };
  const outbox = { nudge() {} };
  const attempts = new attempts_service(
    store as unknown as attempts_store,
    knowledge as unknown as knowledge_client,
    {} as challenges_service,
    time as unknown as clock,
    outbox as unknown as outbox_dispatcher,
  );
  const service = new replays_service(attempts, store as unknown as attempts_store, knowledge as unknown as knowledge_client, time as unknown as clock);
  const today = challenge('c_today', 'daily', '2026-12-02');
  const yesterday = challenge('c_yesterday', 'daily', '2026-12-01');
  const practice = challenge('c_practice', 'practice', null);
  const today_games = challenge('c_today_games', 'daily', '2026-12-02', 'video_games');
  for (const c of [today, yesterday, practice, today_games]) store.challenges.set(c.challenge_id, c);

  const add = (a: attempt_entity, route: string[] = []): attempt_entity => {
    store.attempts.set(a.attempt_id, a);
    let from = store.challenges.get(a.challenge_id)!.start_title;
    route.forEach((to, index) => {
      store.moves.push({
        attempt_id: a.attempt_id,
        sequence: index + 1,
        request_id: `${a.attempt_id}-${index}`,
        from_title: from,
        to_title: to,
        to_display_title: to === 'Netherlands' ? 'the <i>Netherlands</i>' : to,
        accepted_at: new Date(a.started_at.getTime() + (index + 1) * 1500),
      });
      from = to;
    });
    a.hops = route.length;
    a.current_title = from;
    return a;
  };
  return { service, store, knowledge, today, yesterday, practice, today_games, add };
}

// ---------------------------------------------------------------- tests
describe('replays_service', () => {
  it('builds the replay: player, steps with offsets from started_at, short route', async () => {
    const { service, today, add } = setup();
    const a = add(attempt(OWNER.user_id, today, 'won'), ['Germany', 'Netherlands', 'Rembrandt']);
    const replay = await service.get_replay(OWNER, a.attempt_id);
    expect(replay).toMatchObject({
      attempt_id: a.attempt_id,
      mode: 'daily',
      status: 'won',
      score: 844,
      hops: 3,
      elapsed_ms: 6000,
      utc_date: '2026-12-02',
      theme: 'general',
      theme_label: 'General',
      player: { user_id: OWNER.user_id, nickname: 'marco' },
      challenge: { start: { title: 'Pac-Man' }, target: { title: 'Rembrandt' } },
      shortest_hops: 3,
    });
    expect(replay.steps).toEqual([
      { sequence: 1, from_title: 'Pac-Man', to_title: 'Germany', display_title: 'Germany', offset_ms: 1500 },
      { sequence: 2, from_title: 'Germany', to_title: 'Netherlands', display_title: 'the <i>Netherlands</i>', offset_ms: 3000 },
      { sequence: 3, from_title: 'Netherlands', to_title: 'Rembrandt', display_title: 'Rembrandt', offset_ms: 4500 },
    ]);
    expect(replay.shortest_route.map((step) => step.title)).toEqual(['Pac-Man', 'Netherlands', 'Rembrandt']);
  });

  it('404s for unknown attempts and for races that are still running', async () => {
    const { service, practice, add } = setup();
    await expect(service.get_replay(undefined, 'ffffffff-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(NotFoundException);
    const running = add(attempt(OWNER.user_id, practice, 'active', new Date('2026-12-02T11:59:00.000Z')), ['Germany']);
    await expect(service.get_replay(OWNER, running.attempt_id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.get_replay_article(OWNER, running.attempt_id, 'Pac-Man')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lazily expires an overdue active attempt and then replays it', async () => {
    const { service, store, practice, add } = setup();
    const overdue = add(attempt(OWNER.user_id, practice, 'active', new Date('2026-12-02T11:00:00.000Z')), ['Germany']);
    const replay = await service.get_replay(undefined, overdue.attempt_id);
    expect(replay.status).toBe('expired');
    expect(replay.elapsed_ms).toBe(300_000);
    expect(store.attempts.get(overdue.attempt_id)?.status).toBe('expired');
  });

  it('replays abandoned attempts (also with zero clicks)', async () => {
    const { service, practice, add } = setup();
    const gave_up = add(attempt(OWNER.user_id, practice, 'abandoned'));
    const replay = await service.get_replay(undefined, gave_up.attempt_id);
    expect(replay).toMatchObject({ status: 'abandoned', score: 0, hops: 0, steps: [] });
  });

  describe('spoiler rule', () => {
    it("today's daily: the owner can watch it", async () => {
      const { service, today, add } = setup();
      const a = add(attempt(OWNER.user_id, today, 'won'), ['Rembrandt']);
      await expect(service.get_replay(OWNER, a.attempt_id)).resolves.toMatchObject({ attempt_id: a.attempt_id });
    });

    it("today's daily: anonymous viewers and players who have not played get 403 with a clear message", async () => {
      const { service, today, add } = setup();
      const a = add(attempt(OWNER.user_id, today, 'won'), ['Rembrandt']);
      await expect(service.get_replay(undefined, a.attempt_id)).rejects.toThrow(new ForbiddenException(SPOILER_MESSAGE));
      await expect(service.get_replay(VIEWER, a.attempt_id)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.get_replay_article(VIEWER, a.attempt_id, 'Rembrandt')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("today's daily: a viewer whose own daily is still running gets 403, after finishing 200", async () => {
      const { service, store, today, add } = setup();
      const a = add(attempt(OWNER.user_id, today, 'won'), ['Rembrandt']);
      const own = add(attempt(VIEWER.user_id, today, 'active', new Date('2026-12-02T11:58:00.000Z')));
      await expect(service.get_replay(VIEWER, a.attempt_id)).rejects.toBeInstanceOf(ForbiddenException);
      store.attempts.set(own.attempt_id, { ...own, status: 'abandoned', hops: 1 });
      await expect(service.get_replay(VIEWER, a.attempt_id)).resolves.toMatchObject({ player: { nickname: 'marco' } });
    });

    it("today's daily: abandoning your own daily with 0 moves does not unlock its replays", async () => {
      const { service, store, today, add } = setup();
      const a = add(attempt(OWNER.user_id, today, 'won'), ['Rembrandt']);
      const own = add(attempt(VIEWER.user_id, today, 'abandoned'));
      await expect(service.get_replay(VIEWER, a.attempt_id)).rejects.toThrow(new ForbiddenException(SPOILER_MESSAGE));
      await expect(service.get_replay_article(VIEWER, a.attempt_id, 'Rembrandt')).rejects.toBeInstanceOf(ForbiddenException);
      store.attempts.set(own.attempt_id, { ...own, hops: 1 });
      await expect(service.get_replay(VIEWER, a.attempt_id)).resolves.toBeDefined();
    });

    it('unlocks_daily_replays: won/lost/expired, abandoned after a move, or past the deadline', () => {
      const started_at = new Date('2026-12-02T11:00:00.000Z');
      const c = { duration_s: 300 };
      expect(['won', 'lost', 'expired'].map((status) => unlocks_daily_replays({ status: status as attempt_status, hops: 0, started_at }, c, NOW))).toEqual([true, true, true]);
      expect(unlocks_daily_replays({ status: 'abandoned', hops: 0, started_at }, c, NOW)).toBe(false);
      expect(unlocks_daily_replays({ status: 'abandoned', hops: 2, started_at }, c, NOW)).toBe(true);
      expect(unlocks_daily_replays({ status: 'active', hops: 0, started_at }, c, NOW)).toBe(true);
      expect(unlocks_daily_replays({ status: 'active', hops: 0, started_at: new Date(NOW.getTime() - 1000) }, c, NOW)).toBe(false);
    });

    it("today's daily: a viewer whose own daily ran out of time (not yet flipped) counts as finished", async () => {
      const { service, today, add } = setup();
      const a = add(attempt(OWNER.user_id, today, 'lost'));
      add(attempt(VIEWER.user_id, today, 'active', new Date('2026-12-02T09:00:00.000Z')));
      await expect(service.get_replay(VIEWER, a.attempt_id)).resolves.toBeDefined();
    });

    it("a finished daily of another day does not unlock today's replays", async () => {
      const { service, today, yesterday, add } = setup();
      const a = add(attempt(OWNER.user_id, today, 'won'), ['Rembrandt']);
      add(attempt(VIEWER.user_id, yesterday, 'won', new Date('2026-12-01T10:00:00.000Z')));
      await expect(service.get_replay(VIEWER, a.attempt_id)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("is per theme: finishing today's general daily does not unlock today's video games replays, and vice versa", async () => {
      const { service, today, today_games, add } = setup();
      const games_run = add(attempt(OWNER.user_id, today_games, 'won'), ['Rembrandt']);
      const general_run = add(attempt(OWNER.user_id, today, 'won'), ['Rembrandt']);
      add(attempt(VIEWER.user_id, today, 'abandoned'), ['Netherlands']);
      await expect(service.get_replay(VIEWER, general_run.attempt_id)).resolves.toMatchObject({ theme: 'general' });
      await expect(service.get_replay(VIEWER, games_run.attempt_id)).rejects.toThrow(new ForbiddenException(spoiler_message('video_games')));
      add(attempt(VIEWER.user_id, today_games, 'won'));
      await expect(service.get_replay(VIEWER, games_run.attempt_id)).resolves.toMatchObject({ theme: 'video_games', theme_label: 'Video games' });
      expect(spoiler_message('video_games')).toContain("Finish today's daily");
    });

    it('past dailies and practice races are public', async () => {
      const { service, yesterday, practice, add } = setup();
      const past = add(attempt(OWNER.user_id, yesterday, 'won', new Date('2026-12-01T10:00:00.000Z')), ['Rembrandt']);
      const free = add(attempt(OWNER.user_id, practice, 'lost'), ['Germany']);
      await expect(service.get_replay(undefined, past.attempt_id)).resolves.toMatchObject({ utc_date: '2026-12-01' });
      await expect(service.get_replay(undefined, free.attempt_id)).resolves.toMatchObject({ mode: 'practice', utc_date: '2026-12-02' });
    });

    it('is_live_daily only flags dailies of today or later', () => {
      expect(is_live_daily({ mode: 'daily' }, { utc_date: '2026-12-02' }, NOW)).toBe(true);
      expect(is_live_daily({ mode: 'daily' }, { utc_date: '2026-12-01' }, NOW)).toBe(false);
      expect(is_live_daily({ mode: 'practice' }, { utc_date: null }, NOW)).toBe(false);
    });
  });

  describe('get_replay_article', () => {
    it('serves the pinned article for the start and every clicked title (case/underscore tolerant)', async () => {
      const { service, knowledge, yesterday, add } = setup();
      const a = add(attempt(OWNER.user_id, yesterday, 'won', new Date('2026-12-01T10:00:00.000Z')), ['Germany', 'Netherlands', 'Rembrandt']);
      const start = await service.get_replay_article(undefined, a.attempt_id, 'Pac-Man');
      expect(start).toEqual({
        title: 'Pac-Man',
        display_title: 'Pac-Man',
        revision_id: 4242,
        html: '<section><p>Pac-Man</p></section>',
        source_url: 'https://en.wikipedia.org/w/index.php?title=Pac-Man&oldid=4242',
        license: 'CC BY-SA 4.0',
      });
      await service.get_replay_article(undefined, a.attempt_id, 'netherlands');
      await service.get_replay_article(undefined, a.attempt_id, 'Rembrandt');
      expect(knowledge.article_calls).toEqual([
        { title: 'Pac-Man', utc_date: '2026-12-01' },
        { title: 'Netherlands', utc_date: '2026-12-01' },
        { title: 'Rembrandt', utc_date: '2026-12-01' },
      ]);
    });

    it('404s for a title outside the route without calling knowledge_service', async () => {
      const { service, knowledge, practice, add } = setup();
      const a = add(attempt(OWNER.user_id, practice, 'won'), ['Germany']);
      await expect(service.get_replay_article(undefined, a.attempt_id, 'Photosynthesis')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.get_replay_article(undefined, a.attempt_id, '   ')).rejects.toBeInstanceOf(NotFoundException);
      expect(knowledge.article_calls).toHaveLength(0);
    });

    it('maps a knowledge_service outage to 503', async () => {
      const { service, knowledge, practice, add } = setup();
      const a = add(attempt(OWNER.user_id, practice, 'won'), ['Germany']);
      knowledge.down = true;
      await expect(service.get_replay_article(undefined, a.attempt_id, 'Germany')).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
