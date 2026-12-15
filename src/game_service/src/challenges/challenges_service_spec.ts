import { BadGatewayException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { app_config } from '../config/app_config.js';
import type { knowledge_client } from '../knowledge/knowledge_client.js';
import type { challenge_entity } from './challenge_entity.js';
import { challenges_service } from './challenges_service.js';

function setup(options: { fail_live?: boolean } = {}) {
  const rows: challenge_entity[] = [];
  let generate_calls = 0;
  const generate_args: Array<{ seed: string; theme: string; allow_live: boolean }> = [];
  const repo = {
    create: (c: challenge_entity) => c,
    findOne: async ({ where }: { where: Partial<challenge_entity> }) =>
      rows.find((r) => Object.entries(where).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v)) ?? null,
    insert: async (c: challenge_entity) => void rows.push(c),
    // only the shape used by is_upcoming_daily_pair: { mode, utc_date: MoreThanOrEqual(d), start_title, target_title }
    exists: async ({ where }: { where: { mode: string; utc_date: { value: string }; start_title: string; target_title: string } }) =>
      rows.some((r) => r.mode === where.mode && String(r.utc_date) >= where.utc_date.value && r.start_title === where.start_title && r.target_title === where.target_title),
    createQueryBuilder: () => {
      const qb = {
        insert: () => qb,
        into: () => qb,
        values: (c: challenge_entity) => {
          qb.value = c;
          return qb;
        },
        orIgnore: () => qb,
        execute: async () => {
          // partial unique index (utc_date, theme) WHERE mode = 'daily'
          if (!rows.some((r) => r.mode === 'daily' && r.utc_date === qb.value!.utc_date && r.theme === qb.value!.theme)) rows.push(qb.value!);
        },
        value: null as challenge_entity | null,
      };
      return qb;
    },
  };
  const knowledge = {
    generate_challenge: async (seed: string, min_hops: number, max_hops: number, theme = 'general', allow_live = true) => {
      generate_calls += 1;
      generate_args.push({ seed, theme, allow_live });
      await new Promise((r) => setTimeout(r, 5));
      if (options.fail_live && allow_live) throw new Error('knowledge_service timed out');
      if (theme === 'video_games') {
        return { start_title: 'Pac-Man', target_title: 'Nintendo', shortest_hops: 2, shortest_path: ['Pac-Man', 'Namco', 'Nintendo'], source: allow_live ? 'wikidata' : 'seed' };
      }
      return { start_title: 'minecraft', target_title: 'Japan', shortest_hops: 2, shortest_path: ['Minecraft', 'Sweden', 'Japan'], source: 'seed', seed, min_hops, max_hops };
    },
  };
  const service = new challenges_service(
    repo as unknown as Repository<challenge_entity>,
    knowledge as unknown as knowledge_client,
    { wiki_lang: 'en' } as app_config,
  );
  return { service, rows, calls: () => generate_calls, generate_args };
}

describe('challenges_service', () => {
  it('creates the daily race lazily, once per UTC date, even under concurrent first requests', async () => {
    const { service, rows, calls } = setup();
    const now = new Date('2026-12-01T08:00:00Z');
    const [a, b] = await Promise.all([service.get_or_create_daily(now), service.get_or_create_daily(now)]);
    expect(a.challenge_id).toBe(b.challenge_id);
    expect(calls()).toBe(1);
    expect(rows).toHaveLength(1);
    expect(a).toMatchObject({
      utc_date: '2026-12-01',
      mode: 'daily',
      wiki_lang: 'en',
      start_title: 'Minecraft',
      target_title: 'Japan',
      rules_version: 2,
      duration_s: 300,
      shortest_hops: 2,
      shortest_path: ['Minecraft', 'Sweden', 'Japan'],
    });
    await service.get_or_create_daily(now);
    expect(calls()).toBe(1);
  });

  it('creates one daily per (utc_date, theme), concurrency-safe per key', async () => {
    const { service, rows, calls, generate_args } = setup();
    const now = new Date('2026-12-01T08:00:00Z');
    const [general, games_a, games_b] = await Promise.all([
      service.get_or_create_daily(now),
      service.get_or_create_daily(now, 'video_games'),
      service.get_or_create_daily(now, 'video_games'),
    ]);
    expect(games_a.challenge_id).toBe(games_b.challenge_id);
    expect(general.challenge_id).not.toBe(games_a.challenge_id);
    expect(calls()).toBe(2);
    expect(rows).toHaveLength(2);
    expect(general.theme).toBe('general');
    expect(games_a).toMatchObject({ theme: 'video_games', utc_date: '2026-12-01', start_title: 'Pac-Man', target_title: 'Nintendo' });
    expect(generate_args.map((a) => [a.seed, a.theme])).toEqual(
      expect.arrayContaining([
        ['2026-12-01', 'general'],
        ['2026-12-01', 'video_games'],
      ]),
    );
    expect(await service.find_daily('2026-12-01', 'video_games')).toBe(games_a);
    expect(await service.find_daily('2026-12-01', 'pop_culture')).toBeNull();
  });

  it("falls back to the theme's verified pairs when live generation fails or times out", async () => {
    const { service, generate_args } = setup({ fail_live: true });
    const daily = await service.get_or_create_daily(new Date('2026-12-01T08:00:00Z'), 'video_games');
    expect(daily).toMatchObject({ theme: 'video_games', start_title: 'Pac-Man' });
    expect(generate_args).toEqual([
      { seed: '2026-12-01', theme: 'video_games', allow_live: true },
      { seed: '2026-12-01', theme: 'video_games', allow_live: false },
    ]);
  });

  it('passes the theme to practice races', async () => {
    const { service, generate_args } = setup();
    const c = await service.create_practice('video_games');
    expect(c).toMatchObject({ mode: 'practice', theme: 'video_games', utc_date: null });
    expect(generate_args[0].theme).toBe('video_games');
    expect(generate_args[0].seed).toMatch(/^practice_/);
  });

  it("never hands out today's (or a future) daily as a practice race", async () => {
    const { service, rows, generate_args } = setup();
    const now = new Date('2026-12-01T08:00:00Z');
    await service.get_or_create_daily(now); // minecraft -> Japan is today's general daily
    await expect(service.create_practice('general', now)).rejects.toThrow('no practice race available');
    expect(generate_args.filter((a) => a.seed.startsWith('practice_'))).toHaveLength(3);
    expect(rows.filter((r) => r.mode === 'practice')).toHaveLength(0);
    // yesterday's daily is public: fine to practise
    expect((await service.create_practice('general', new Date('2026-12-02T08:00:00Z'))).mode).toBe('practice');
  });

  it('creates practice races with a null date', async () => {
    const { service } = setup();
    const c = await service.create_practice();
    expect(c.utc_date).toBeNull();
    expect(c.mode).toBe('practice');
  });

  it('rejects an invalid generated challenge (502)', () => {
    const { service } = setup();
    expect(() =>
      service.build({ start_title: '', target_title: 'Japan', shortest_hops: 1, shortest_path: [], source: 'seed' }, 'practice', null),
    ).toThrow(BadGatewayException);
  });
});
