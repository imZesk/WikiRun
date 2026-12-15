// HTTP-level test of the themed dailies: theme catalog, ?theme= validation, today/all with optional auth,
// POST /attempts {theme}. Persistence and knowledge_service are stubbed.
import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configure_app } from '../src/app_setup.js';
import type { attempt_entity } from '../src/attempts/attempt_entity.js';
import { attempts_controller } from '../src/attempts/attempts_controller.js';
import { attempts_service } from '../src/attempts/attempts_service.js';
import { attempts_store } from '../src/attempts/attempts_store.js';
import { jwt_auth_guard, optional_jwt_auth_guard } from '../src/auth/jwt_auth_guard.js';
import type { challenge_entity } from '../src/challenges/challenge_entity.js';
import { challenges_controller } from '../src/challenges/challenges_controller.js';
import { challenges_service } from '../src/challenges/challenges_service.js';
import { clock } from '../src/common/clock.js';
import { knowledge_client } from '../src/knowledge/knowledge_client.js';
import { themes_controller } from '../src/themes/themes_controller.js';

const NOW = new Date('2026-12-02T12:00:00.000Z');

function daily(theme: string): challenge_entity {
  return {
    challenge_id: `0000000${theme.length}-0000-4000-8000-${theme.padEnd(12, '0').slice(0, 12).replace(/[^0-9a-f]/g, '0')}`,
    utc_date: '2026-12-02',
    mode: 'daily',
    theme,
    wiki_lang: 'en',
    start_title: `Start ${theme}`,
    target_title: `Target ${theme}`,
    rules_version: 2,
    duration_s: 300,
    shortest_hops: 3,
    shortest_path: [`Start ${theme}`, 'Middle', `Target ${theme}`],
    created_at: NOW,
  };
}

describe('themes http', () => {
  let app: INestApplication;
  let token: string;
  const requested_themes: string[] = [];
  const created: Array<{ mode: string; theme: string }> = [];
  const my_attempts = new Map<string, attempt_entity>();

  beforeAll(async () => {
    const fake_challenges = {
      get_or_create_daily: async (_now: Date, theme = 'general') => {
        requested_themes.push(theme);
        return daily(theme);
      },
    };
    const fake_store = {
      find_daily_attempt: async (user_id: string, challenge_id: string) => my_attempts.get(`${user_id}|${challenge_id}`) ?? null,
      count_finishers: async (challenge_id: string) => (challenge_id === daily('video_games').challenge_id ? 3 : 0),
    };
    const fake_knowledge = {
      get_summary_or_fallback: async (title: string) => ({ title, display_title: title, description: null, extract: `${title}.`, thumbnail_url: null }),
    };
    const fake_attempts = {
      create_attempt: async (_user: unknown, mode: string, theme: string) => {
        created.push({ mode, theme });
        return { attempt_id: 'a1', mode, theme };
      },
    };
    const module_ref = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test_secret', signOptions: { algorithm: 'HS256', expiresIn: '1h' } })],
      controllers: [themes_controller, challenges_controller, attempts_controller],
      providers: [
        optional_jwt_auth_guard,
        jwt_auth_guard,
        { provide: challenges_service, useValue: fake_challenges },
        { provide: attempts_store, useValue: fake_store },
        { provide: knowledge_client, useValue: fake_knowledge },
        { provide: attempts_service, useValue: fake_attempts },
        { provide: clock, useValue: { now: () => new Date(NOW) } },
      ],
    }).compile();
    app = module_ref.createNestApplication({ logger: false });
    configure_app(app);
    await app.init();
    token = await module_ref.get(JwtService).signAsync({ sub: 'u1', nickname: 'marco' });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    requested_themes.length = 0;
    created.length = 0;
    my_attempts.clear();
  });

  it('GET /themes lists the five themes in catalog order', async () => {
    const res = await request(app.getHttpServer()).get('/api/themes');
    expect(res.status).toBe(200);
    expect(res.body.items.map((t: { theme: string }) => t.theme)).toEqual(['general', 'video_games', 'pop_culture', 'science_nature', 'history_geography']);
    expect(res.body.items[0]).toEqual({ theme: 'general', label: 'General', description: 'Anything goes: the classic daily race' });
  });

  it('GET /challenges/today defaults to general and accepts ?theme=', async () => {
    const general = await request(app.getHttpServer()).get('/challenges/today');
    expect(general.status).toBe(200);
    expect(general.body).toMatchObject({ theme: 'general', theme_label: 'General', already_played: false, attempt_id: null });
    const games = await request(app.getHttpServer()).get('/challenges/today?theme=video_games');
    expect(games.body).toMatchObject({ theme: 'video_games', theme_label: 'Video games', start: { title: 'Start video_games' } });
    expect(requested_themes).toEqual(['general', 'video_games']);
  });

  it('GET /challenges/today rejects an unknown theme (400)', async () => {
    const res = await request(app.getHttpServer()).get('/challenges/today?theme=cooking');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ status_code: 400 });
    expect(requested_themes).toEqual([]);
  });

  it('GET /challenges/today/all returns one item per theme; anonymous: never played', async () => {
    const res = await request(app.getHttpServer()).get('/challenges/today/all');
    expect(res.status).toBe(200);
    expect(res.body.utc_date).toBe('2026-12-02');
    expect(res.body.items.map((i: { theme: string }) => i.theme)).toEqual(['general', 'video_games', 'pop_culture', 'science_nature', 'history_geography']);
    for (const item of res.body.items) {
      expect(item).toMatchObject({ already_played: false, my_status: null, my_attempt_id: null, duration_s: 300 });
      expect(typeof item.finishers_count).toBe('number');
      expect(item.start.title).toBe(`Start ${item.theme}`);
    }
    expect(res.body.items[1]).toMatchObject({ theme_label: 'Video games', finishers_count: 3 });
  });

  it("GET /challenges/today/all shows the caller's status per theme (overdue active = expired)", async () => {
    const won: attempt_entity = {
      attempt_id: 'aaaaaaaa-0000-4000-8000-000000000001', user_id: 'u1', challenge_id: daily('pop_culture').challenge_id, mode: 'daily',
      current_title: 'x', status: 'won', started_at: new Date('2026-12-02T10:00:00Z'), finished_at: null, elapsed_ms: 1, hops: 1, score: 900, version: 1, hints_used: 0,
    };
    const overdue: attempt_entity = { ...won, attempt_id: 'aaaaaaaa-0000-4000-8000-000000000002', challenge_id: daily('general').challenge_id, status: 'active' };
    my_attempts.set(`u1|${won.challenge_id}`, won);
    my_attempts.set(`u1|${overdue.challenge_id}`, overdue);
    const res = await request(app.getHttpServer()).get('/challenges/today/all').set('Authorization', `Bearer ${token}`);
    const by_theme = Object.fromEntries(res.body.items.map((i: { theme: string }) => [i.theme, i]));
    expect(by_theme.pop_culture).toMatchObject({ already_played: true, my_status: 'won', my_attempt_id: won.attempt_id });
    expect(by_theme.general).toMatchObject({ already_played: true, my_status: 'expired', my_attempt_id: overdue.attempt_id });
    expect(by_theme.video_games).toMatchObject({ already_played: false, my_status: null });
  });

  it('POST /attempts passes the theme (default general) and rejects unknown themes', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request(app.getHttpServer()).post('/attempts').set(auth).send({ mode: 'daily', theme: 'pop_culture' })).status).toBe(201);
    expect((await request(app.getHttpServer()).post('/attempts').set(auth).send({ mode: 'practice' })).status).toBe(201);
    const bad = await request(app.getHttpServer()).post('/attempts').set(auth).send({ mode: 'daily', theme: 'Pop Culture' });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toContain('theme');
    expect(created).toEqual([
      { mode: 'daily', theme: 'pop_culture' },
      { mode: 'practice', theme: 'general' },
    ]);
  });
});
