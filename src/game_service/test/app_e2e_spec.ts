// HTTP-level smoke test: real Nest pipeline (validation, guards, error filter,
// /api prefix stripping) with the persistence and knowledge layers stubbed.
import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configure_app } from '../src/app_setup.js';
import { attempts_controller } from '../src/attempts/attempts_controller.js';
import { attempts_service } from '../src/attempts/attempts_service.js';
import { auth_controller } from '../src/auth/auth_controller.js';
import { auth_service } from '../src/auth/auth_service.js';
import { jwt_auth_guard } from '../src/auth/jwt_auth_guard.js';

describe('game_service http (e2e smoke)', () => {
  let app: INestApplication;
  let token: string;
  const register_calls: unknown[] = [];
  const fake_auth = {
    register: async (body: { nickname: string }) => {
      register_calls.push(body);
      return { access_token: 'x', token_type: 'bearer', user: { user_id: 'u1', nickname: body.nickname } };
    },
    login: async () => ({ access_token: 'x', token_type: 'bearer', user: { user_id: 'u1', nickname: 'marco' } }),
    me: async (user_id: string) => ({ user_id, nickname: 'marco', created_at: '2026-12-01T00:00:00.000Z' }),
  };
  const fake_attempts = {
    get_attempt_state: async (_user: unknown, attempt_id: string) => ({ attempt_id, status: 'active' }),
    get_current_article: async (_user: unknown, attempt_id: string) => ({ title: 'Minecraft', attempt_id, html: '<p>x</p>' }),
    submit_move: async (_user: unknown, attempt_id: string, body: { to_title: string; expected_version: number }) => ({
      attempt_id,
      current: { title: body.to_title },
      version: body.expected_version + 1,
    }),
    abandon: async (_user: unknown, attempt_id: string) => ({ attempt_id, status: 'abandoned' }),
  };

  beforeAll(async () => {
    const module_ref = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test_secret', signOptions: { algorithm: 'HS256', expiresIn: '1h' } })],
      controllers: [auth_controller, attempts_controller],
      providers: [jwt_auth_guard, { provide: auth_service, useValue: fake_auth }, { provide: attempts_service, useValue: fake_attempts }],
    }).compile();
    app = module_ref.createNestApplication({ logger: false });
    configure_app(app);
    await app.init();
    token = await module_ref.get(JwtService).signAsync({ sub: 'u1', nickname: 'marco' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('validates register input and returns the error envelope', async () => {
    const res = await request(app.getHttpServer()).post('/auth/register').send({ nickname: 'Bad Name', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ status_code: 400, error: 'bad_request' });
    expect(res.body.message).toContain('nickname');
  });

  it('accepts the /api prefix forwarded by the gateway', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ nickname: 'marco_f', password: 'password123', country_code: 'FR' });
    expect(res.status).toBe(201);
    expect(res.body.user.nickname).toBe('marco_f');
  });

  describe('register: where are you from', () => {
    const post = (body: object) => request(app.getHttpServer()).post('/auth/register').send({ nickname: 'marco_f', password: 'password123', ...body });

    it('requires a valid ISO 3166-1 alpha-2 country_code', async () => {
      for (const country_code of [undefined, '', 'XX', 'ESP', 'E1', 42]) {
        const res = await post({ country_code });
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('country_code');
      }
    });

    it('requires one of the 19 ES regions when country_code is ES', async () => {
      const missing = await post({ country_code: 'ES' });
      expect(missing.status).toBe(400);
      expect(missing.body.message).toContain('region_code is required');
      const wrong = await post({ country_code: 'ES', region_code: 'ES-M' });
      expect(wrong.status).toBe(400);
      const province = await post({ country_code: 'ES', region_code: 'ES-B' }); // a province, not a community
      expect(province.status).toBe(400);
    });

    it('rejects a region for any other country', async () => {
      const res = await post({ country_code: 'PT', region_code: 'ES-AN' });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('region_code must be null unless country_code is ES');
    });

    it('normalises case and accepts Ceuta, Melilla and null regions', async () => {
      register_calls.length = 0;
      expect((await post({ country_code: 'es', region_code: 'es-ce' })).status).toBe(201);
      expect((await post({ country_code: 'ES', region_code: 'ES-ML' })).status).toBe(201);
      expect((await post({ country_code: 'us', region_code: null })).status).toBe(201);
      expect((await post({ country_code: 'XK' })).status).toBe(201);
      expect(register_calls).toEqual([
        expect.objectContaining({ country_code: 'ES', region_code: 'ES-CE' }),
        expect.objectContaining({ country_code: 'ES', region_code: 'ES-ML' }),
        expect.objectContaining({ country_code: 'US', region_code: null }),
        expect.objectContaining({ country_code: 'XK' }),
      ]);
    });
  });

  it('rejects protected routes without a bearer token (401)', async () => {
    const res = await request(app.getHttpServer()).get('/auth/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ status_code: 401, error: 'unauthorized', message: 'missing bearer token' });
  });

  const id = '3f0e7a52-5b8e-4a55-9c1e-0d6f3c7a1b2c';

  it('accepts a valid HS256 token', async () => {
    const res = await request(app.getHttpServer()).get(`/attempts/${id}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ attempt_id: id, status: 'active' });
  });

  it('serves the current article and abandon routes', async () => {
    const article = await request(app.getHttpServer()).get(`/api/attempts/${id}/article`).set('Authorization', `Bearer ${token}`);
    expect(article.status).toBe(200);
    expect(article.body.html).toBe('<p>x</p>');
    const gave_up = await request(app.getHttpServer()).post(`/attempts/${id}/abandon`).set('Authorization', `Bearer ${token}`);
    expect(gave_up.status).toBe(200);
    expect(gave_up.body.status).toBe('abandoned');
  });

  it('validates move bodies: to_title + request_id + expected_version (coerced)', async () => {
    const ok = await request(app.getHttpServer())
      .post(`/attempts/${id}/moves`)
      .set('Authorization', `Bearer ${token}`)
      .send({ to_title: 'Mojang Studios', request_id: '00000000-0000-4000-8000-000000000001', expected_version: '0' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ current: { title: 'Mojang Studios' }, version: 1 });
    const bad = await request(app.getHttpServer())
      .post(`/attempts/${id}/moves`)
      .set('Authorization', `Bearer ${token}`)
      .send({ to_title: '   ', request_id: 'nope', expected_version: -1 });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toContain('request_id');
    expect(bad.body.message).toContain('to_title');
  });

  it('rejects malformed attempt ids (400)', async () => {
    const res = await request(app.getHttpServer()).get('/attempts/not-a-uuid').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
});
