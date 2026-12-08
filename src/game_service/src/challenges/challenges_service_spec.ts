import { BadGatewayException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { app_config } from '../config/app_config.js';
import type { knowledge_client } from '../knowledge/knowledge_client.js';
import type { challenge_entity } from './challenge_entity.js';
import { challenges_service } from './challenges_service.js';

function setup() {
  const rows: challenge_entity[] = [];
  let generate_calls = 0;
  const repo = {
    create: (c: challenge_entity) => c,
    findOne: async ({ where }: { where: Partial<challenge_entity> }) =>
      rows.find((r) => Object.entries(where).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v)) ?? null,
    insert: async (c: challenge_entity) => void rows.push(c),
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
          if (!rows.some((r) => r.mode === 'daily' && r.utc_date === qb.value!.utc_date)) rows.push(qb.value!);
        },
        value: null as challenge_entity | null,
      };
      return qb;
    },
  };
  const knowledge = {
    generate_challenge: async (seed: string, min_hops: number, max_hops: number) => {
      generate_calls += 1;
      await new Promise((r) => setTimeout(r, 5));
      return { start_title: 'minecraft', target_title: 'Japan', shortest_hops: 2, shortest_path: ['Minecraft', 'Sweden', 'Japan'], source: 'seed', seed, min_hops, max_hops };
    },
  };
  const service = new challenges_service(
    repo as unknown as Repository<challenge_entity>,
    knowledge as unknown as knowledge_client,
    { wiki_lang: 'en' } as app_config,
  );
  return { service, rows, calls: () => generate_calls };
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
