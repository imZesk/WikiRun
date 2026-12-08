// HTTP-level test of the public replay routes: optional auth, validation and the error envelope.
import { INestApplication } from '@nestjs/common';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configure_app } from '../src/app_setup.js';
import { optional_jwt_auth_guard } from '../src/auth/jwt_auth_guard.js';
import { replays_controller } from '../src/replays/replays_controller.js';
import { replays_service, SPOILER_MESSAGE } from '../src/replays/replays_service.js';

const ID = '9b146ca9-2ba2-4b73-95ec-592ac94f9916';
const SPOILER_ID = '5e55fc5b-25fd-4c9d-ba4b-58b3c2e79253';

describe('replays http', () => {
  let app: INestApplication;
  let token: string;
  const calls: Array<{ viewer: unknown; attempt_id: string; title?: string }> = [];
  const fake_replays = {
    get_replay: async (viewer: unknown, attempt_id: string) => {
      calls.push({ viewer, attempt_id });
      if (attempt_id === SPOILER_ID && !viewer) throw new ForbiddenException(SPOILER_MESSAGE);
      return { attempt_id, steps: [] };
    },
    get_replay_article: async (viewer: unknown, attempt_id: string, title: string) => {
      calls.push({ viewer, attempt_id, title });
      if (title !== 'Pac-Man') throw new NotFoundException('not part of this replay');
      return { title, html: '<p>x</p>' };
    },
  };

  beforeAll(async () => {
    const module_ref = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test_secret', signOptions: { algorithm: 'HS256', expiresIn: '1h' } })],
      controllers: [replays_controller],
      providers: [optional_jwt_auth_guard, { provide: replays_service, useValue: fake_replays }],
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
    calls.length = 0;
  });

  it('is public: anonymous calls reach the service without a viewer', async () => {
    const res = await request(app.getHttpServer()).get(`/replays/${ID}`);
    expect(res.status).toBe(200);
    expect(calls[0]).toEqual({ viewer: undefined, attempt_id: ID });
  });

  it('passes the verified viewer when a valid token is sent (also behind the /api prefix)', async () => {
    const res = await request(app.getHttpServer()).get(`/api/replays/${ID}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(calls[0].viewer).toEqual({ user_id: 'u1', nickname: 'marco' });
  });

  it('treats a forged or expired token as anonymous, never 401', async () => {
    const res = await request(app.getHttpServer()).get(`/replays/${SPOILER_ID}`).set('Authorization', 'Bearer not.a.jwt');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ status_code: 403, error: 'forbidden', message: SPOILER_MESSAGE });
    expect(calls[0].viewer).toBeUndefined();
  });

  it('validates the attempt id and the title query', async () => {
    expect((await request(app.getHttpServer()).get('/replays/not-a-uuid')).status).toBe(400);
    const missing = await request(app.getHttpServer()).get(`/replays/${ID}/article`);
    expect(missing.status).toBe(400);
    expect(missing.body.message).toContain('title');
    expect((await request(app.getHttpServer()).get(`/replays/${ID}/article?title=%20%20`)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('serves a route article and 404s for other titles', async () => {
    const ok = await request(app.getHttpServer()).get(`/replays/${ID}/article?title=Pac-Man`);
    expect(ok.status).toBe(200);
    expect(ok.body.title).toBe('Pac-Man');
    const other = await request(app.getHttpServer()).get(`/replays/${ID}/article?title=Photosynthesis`);
    expect(other.status).toBe(404);
    expect(other.body).toMatchObject({ status_code: 404, error: 'not_found' });
  });
});
