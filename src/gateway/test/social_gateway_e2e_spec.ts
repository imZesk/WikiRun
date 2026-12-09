import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { app_module } from '../src/app_module.js';
import { configure_app } from '../src/bootstrap_app.js';

const JWT_SECRET = 'test_secret_for_social_e2e';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const INTERNAL_TOKEN = 'internal_token_for_tests';
// smallest valid-looking webp header + payload
const WEBP_BYTES = Buffer.concat([Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1'), Buffer.alloc(32, 7)]);

interface recorded_request {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: Buffer;
}

/** Fake social_service: answers /internal/* like the real one (shape only). */
function start_fake_social(recorded: recorded_request[]): Promise<Server> {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      recorded.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body });
      const send = (status: number, payload: unknown, headers: Record<string, string> = {}) => {
        res.writeHead(status, { 'content-type': 'application/json', ...headers });
        res.end(JSON.stringify(payload));
      };
      const path = (req.url ?? '').split('?')[0];
      const user_id = req.headers['x-user-id'];
      if (path === '/internal/health') return send(200, { status: 'ok', service: 'social_service' });
      if (path === '/internal/media/avatar_abc123.webp') {
        if (req.headers['if-none-match'] === '"v1"') {
          res.writeHead(304, { etag: '"v1"', 'cache-control': 'public, max-age=31536000, immutable' });
          return res.end();
        }
        res.writeHead(200, {
          'content-type': 'image/webp',
          'content-length': String(WEBP_BYTES.length),
          'cache-control': 'public, max-age=31536000, immutable',
          etag: '"v1"',
        });
        return res.end(WEBP_BYTES);
      }
      if (path === '/internal/media/banner_html.webp') {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end('<script>alert(1)</script>');
      }
      if (path.startsWith('/internal/media/')) return send(404, { status_code: 404, error: 'not_found', message: 'media not found' });
      if (path.startsWith('/internal/me/') || path === '/internal/feed' || path.startsWith('/internal/follows/')) {
        if (!user_id) return send(401, { status_code: 401, error: 'unauthorized', message: 'login required' });
      }
      if (path === '/internal/profiles/marco') {
        return send(200, { user_id: USER_ID, nickname: 'marco', is_following: Boolean(user_id), is_friend: false, viewer: user_id ?? null });
      }
      if (path === '/internal/profiles/nobody') return send(404, { status_code: 404, error: 'not_found', message: 'player not found' });
      if (path === '/internal/me/avatar' && req.method === 'POST') {
        return send(200, { avatar_url: '/media/avatar_abc123.webp', file: 'avatar_abc123.webp', content_type: 'image/webp', bytes: 1234 });
      }
      if (path === '/internal/me/avatar' && req.method === 'DELETE') return send(200, { deleted: true });
      if (path === '/internal/me/profile') return send(200, { nickname: 'marco', method: req.method });
      if (path === '/internal/follows/grace_hopper') {
        return send(200, { nickname: 'grace_hopper', is_following: req.method === 'POST', is_friend: false });
      }
      if (path.startsWith('/internal/')) return send(200, { items: [], path });
      send(404, { status_code: 404, error: 'not_found', message: 'nope' });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function create_app(social_url: string): Promise<INestApplication> {
  process.env.GAME_SERVICE_URL = social_url;
  process.env.KNOWLEDGE_SERVICE_URL = social_url;
  process.env.SOCIAL_SERVICE_URL = social_url;
  process.env.INTERNAL_API_TOKEN = INTERNAL_TOKEN;
  process.env.JWT_SECRET = JWT_SECRET;
  process.env.RATE_LIMIT_PER_MINUTE = '1000';
  process.env.AUTH_RATE_LIMIT_PER_MINUTE = '100';
  process.env.UPLOAD_MAX_BYTES = String(3 * 1024 * 1024);
  const module_ref = await Test.createTestingModule({ imports: [app_module] }).compile();
  const app = module_ref.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: false });
  configure_app(app);
  await app.init();
  return app;
}

describe('gateway social routes (e2e, social_service mocked)', () => {
  const recorded: recorded_request[] = [];
  let social: Server;
  let app: INestApplication;
  const jwt = new JwtService();
  const token = () => jwt.sign({ sub: USER_ID, nickname: 'marco' }, { secret: JWT_SECRET, algorithm: 'HS256', expiresIn: 3600 });
  const expired_token = () =>
    jwt.sign({ sub: USER_ID, nickname: 'marco', exp: Math.floor(Date.now() / 1000) - 60 }, { secret: JWT_SECRET, algorithm: 'HS256' });

  beforeAll(async () => {
    social = await start_fake_social(recorded);
    app = await create_app(`http://127.0.0.1:${(social.address() as AddressInfo).port}`);
  });

  afterAll(async () => {
    await app.close();
    await new Promise((resolve) => social.close(resolve));
    delete process.env.INTERNAL_API_TOKEN;
  });

  beforeEach(() => {
    recorded.length = 0;
  });

  describe('public routes with optional auth', () => {
    it('anonymous profile request reaches /internal/profiles/{nickname} without identity headers', async () => {
      const res = await request(app.getHttpServer()).get('/api/profiles/marco').expect(200);
      expect(res.body).toMatchObject({ nickname: 'marco', is_following: false, viewer: null });
      expect(recorded[0]).toMatchObject({ method: 'GET', url: '/internal/profiles/marco' });
      expect(recorded[0].headers['x-user-id']).toBeUndefined();
      expect(recorded[0].headers['x-internal-token']).toBe(INTERNAL_TOKEN);
      expect(recorded[0].headers['x-request-id']).toBeDefined();
    });

    it('with a valid token forwards the verified X-User-Id / X-User-Nickname and never the raw token', async () => {
      const res = await request(app.getHttpServer()).get('/api/profiles/marco').set('Authorization', `Bearer ${token()}`).expect(200);
      expect(res.body.viewer).toBe(USER_ID);
      expect(recorded[0].headers['x-user-id']).toBe(USER_ID);
      expect(recorded[0].headers['x-user-nickname']).toBe('marco');
      expect(recorded[0].headers.authorization).toBeUndefined();
    });

    it('an expired or forged token on an optional-auth route is treated as anonymous (no 401)', async () => {
      await request(app.getHttpServer()).get('/api/profiles/marco').set('Authorization', `Bearer ${expired_token()}`).expect(200);
      const forged = jwt.sign({ sub: 'attacker' }, { secret: 'other', algorithm: 'HS256' });
      await request(app.getHttpServer()).get('/api/profiles/marco').set('Authorization', `Bearer ${forged}`).expect(200);
      expect(recorded.map((r) => r.headers['x-user-id'])).toEqual([undefined, undefined]);
    });

    it('strips client-supplied identity headers', async () => {
      await request(app.getHttpServer())
        .get('/api/profiles/marco')
        .set('X-User-Id', '99999999-9999-4999-8999-999999999999')
        .set('X-User-Nickname', 'admin')
        .set('X-Internal-Token', 'guess')
        .expect(200);
      expect(recorded[0].headers['x-user-id']).toBeUndefined();
      expect(recorded[0].headers['x-user-nickname']).toBeUndefined();
      expect(recorded[0].headers['x-internal-token']).toBe(INTERNAL_TOKEN);

      await request(app.getHttpServer())
        .get('/api/me/profile')
        .set('Authorization', `Bearer ${token()}`)
        .set('X-User-Id', '99999999-9999-4999-8999-999999999999')
        .expect(200);
      expect(recorded[1].headers['x-user-id']).toBe(USER_ID);
    });

    it('maps every public social route 1:1 to /internal/<path> with the query string', async () => {
      const server = app.getHttpServer();
      const paths = [
        '/api/profiles/marco/achievements',
        '/api/profiles/marco/activity?limit=5&before=10',
        '/api/profiles/marco/heatmap',
        '/api/profiles/marco/followers?page=2&page_size=10',
        '/api/profiles/marco/following',
        '/api/profiles/marco/attempts',
        '/api/achievements',
        '/api/medals/catalog',
        '/api/geo/countries',
        '/api/geo/regions?country_code=ES',
        '/api/players?query=gra&country_code=ES&sort=streak&page=1&page_size=20',
        '/api/leaderboards/streaks?order=longest',
        '/api/leaderboards/xp',
        '/api/leaderboards/wins?limit=10',
        '/api/leaderboards/today_finishers',
      ];
      for (const path of paths) await request(server).get(path).expect(200);
      expect(recorded.map((r) => r.url)).toEqual(paths.map((p) => p.replace(/^\/api\//, '/internal/')));
    });

    it('upstream 404 passes through in the uniform shape', async () => {
      const res = await request(app.getHttpServer()).get('/api/profiles/nobody').expect(404);
      expect(res.body).toEqual({ status_code: 404, error: 'not_found', message: 'player not found' });
    });

    it('rejects dot-segment path params instead of letting fetch normalise them', async () => {
      await request(app.getHttpServer()).get('/api/profiles/%2E%2E/followers').expect(404);
      await request(app.getHttpServer()).post('/api/follows/%2E%2E').set('Authorization', `Bearer ${token()}`).expect(404);
      expect(recorded).toHaveLength(0);
    });

    it('rejects encoded slashes / backslashes in path params (one segment must stay one segment upstream)', async () => {
      await request(app.getHttpServer()).get('/api/profiles/marco%2F..%2F..%2Fadmin%2Fstatus').expect(404);
      await request(app.getHttpServer()).get('/api/profiles/marco%5Cfollowers').expect(404);
      await request(app.getHttpServer()).post('/api/me/missions/a%2Fb/claim').set('Authorization', `Bearer ${token()}`).expect(404);
      expect(recorded).toHaveLength(0);
    });

    it('validates /api/players query params before forwarding', async () => {
      const res = await request(app.getHttpServer()).get('/api/players?sort=nonsense&page=0').expect(400);
      expect(res.body.message).toMatch(/sort/);
      expect(recorded).toHaveLength(0);
    });
  });

  describe('protected routes', () => {
    const protected_calls: Array<[string, string]> = [
      ['get', '/api/me/profile'],
      ['patch', '/api/me/profile'],
      ['post', '/api/me/avatar'],
      ['post', '/api/me/banner'],
      ['delete', '/api/me/avatar'],
      ['delete', '/api/me/banner'],
      ['get', '/api/me/missions'],
      ['post', '/api/me/missions/finish_daily/claim'],
      ['get', '/api/me/rewards/3f0e7a52-5b8e-4a55-9c1e-0d6f3c7a1b2c'],
      ['post', '/api/follows/grace_hopper'],
      ['delete', '/api/follows/grace_hopper'],
      ['get', '/api/feed'],
    ];

    it.each(protected_calls)('%s %s without a token -> 401, never forwarded', async (method, path) => {
      const res = await (request(app.getHttpServer()) as any)[method](path).expect(401);
      expect(res.body).toEqual({ status_code: 401, error: 'unauthorized', message: 'Missing bearer token' });
      expect(recorded).toHaveLength(0);
    });

    it('expired token on a protected route -> 401 Token expired', async () => {
      const res = await request(app.getHttpServer()).get('/api/feed').set('Authorization', `Bearer ${expired_token()}`).expect(401);
      expect(res.body.message).toBe('Token expired');
    });

    it('PATCH /api/me/profile forwards the JSON body untouched', async () => {
      const body = { display_name: 'Marco', bio: 'Hi', accent_color: 'teal', country_code: 'ES', region_code: 'ES-CE', showcase_medals: ['verified'] };
      const res = await request(app.getHttpServer()).patch('/api/me/profile').set('Authorization', `Bearer ${token()}`).send(body).expect(200);
      expect(res.body.method).toBe('PATCH');
      expect(recorded[0]).toMatchObject({ method: 'PATCH', url: '/internal/me/profile' });
      expect(JSON.parse(recorded[0].body.toString('utf8'))).toEqual(body);
      expect(recorded[0].headers['content-type']).toBe('application/json');
    });

    it('PATCH /api/me/profile validates field shapes', async () => {
      const res = await request(app.getHttpServer())
        .patch('/api/me/profile')
        .set('Authorization', `Bearer ${token()}`)
        .send({ bio: 'x'.repeat(281), showcase_medals: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })
        .expect(400);
      expect(res.body.message).toMatch(/bio/);
      expect(res.body.message).toMatch(/showcase_medals/);
      expect(recorded).toHaveLength(0);
    });

    it('follow / unfollow / claim map to the right upstream method and path', async () => {
      const server = app.getHttpServer();
      const auth = `Bearer ${token()}`;
      const followed = await request(server).post('/api/follows/grace_hopper').set('Authorization', auth).expect(200);
      expect(followed.body.is_following).toBe(true);
      await request(server).delete('/api/follows/grace_hopper').set('Authorization', auth).expect(200);
      await request(server).post('/api/me/missions/finish_daily/claim').set('Authorization', auth).expect(200);
      expect(recorded.map((r) => `${r.method} ${r.url}`)).toEqual([
        'POST /internal/follows/grace_hopper',
        'DELETE /internal/follows/grace_hopper',
        'POST /internal/me/missions/finish_daily/claim',
      ]);
    });
  });

  describe('avatar / banner uploads (multipart pass-through)', () => {
    it('forwards the raw multipart body and its boundary untouched', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/me/avatar')
        .set('Authorization', `Bearer ${token()}`)
        .attach('file', WEBP_BYTES, { filename: 'me.webp', contentType: 'image/webp' })
        .expect(200);
      expect(res.body.avatar_url).toBe('/media/avatar_abc123.webp');
      const upstream = recorded[0];
      expect(upstream).toMatchObject({ method: 'POST', url: '/internal/me/avatar' });
      expect(upstream.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
      expect(upstream.headers['x-user-id']).toBe(USER_ID);
      const boundary = String(upstream.headers['content-type']).split('boundary=')[1];
      const text = upstream.body.toString('latin1');
      expect(text).toContain(`--${boundary}`);
      expect(text).toContain('name="file"; filename="me.webp"');
      expect(upstream.body.includes(WEBP_BYTES)).toBe(true);
    });

    it('accepts a file just under 3 MB', async () => {
      await request(app.getHttpServer())
        .post('/api/me/banner')
        .set('Authorization', `Bearer ${token()}`)
        .attach('file', Buffer.alloc(3 * 1024 * 1024 - 1024, 1), { filename: 'big.png', contentType: 'image/png' })
        .expect(200);
      expect(recorded[0].url).toBe('/internal/me/banner');
      expect(recorded[0].body.length).toBeGreaterThan(3 * 1024 * 1024 - 1024);
    });

    it('rejects files over 3 MB with 413 before reaching social_service', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/me/avatar')
        .set('Authorization', `Bearer ${token()}`)
        .attach('file', Buffer.alloc(3 * 1024 * 1024 + 200 * 1024, 1), { filename: 'huge.png', contentType: 'image/png' })
        .catch((error: { response?: request.Response }) => error.response as request.Response);
      expect(res.status).toBe(413);
      expect(res.body).toMatchObject({ status_code: 413, error: 'payload_too_large' });
      expect(recorded).toHaveLength(0);
    });

    it('rejects non-multipart uploads with 415', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/me/avatar')
        .set('Authorization', `Bearer ${token()}`)
        .send({ file: 'data:image/png;base64,AAAA' })
        .expect(415);
      expect(res.body).toMatchObject({ status_code: 415, error: 'unsupported_media_type' });
      expect(recorded).toHaveLength(0);
    });

    it('uploads have their own, stricter rate-limit budget', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/me/avatar')
        .set('Authorization', `Bearer ${token()}`)
        .attach('file', WEBP_BYTES, { filename: 'me.webp', contentType: 'image/webp' })
        .expect(200);
      expect(res.headers['ratelimit-limit']).toBe('20');
      const other = await request(app.getHttpServer()).get('/api/profiles/marco').expect(200);
      expect(other.headers['ratelimit-limit']).toBe('1000');
    });

    it('DELETE /api/me/avatar forwards', async () => {
      const res = await request(app.getHttpServer()).delete('/api/me/avatar').set('Authorization', `Bearer ${token()}`).expect(200);
      expect(res.body).toEqual({ deleted: true });
      expect(recorded[0]).toMatchObject({ method: 'DELETE', url: '/internal/me/avatar' });
    });
  });

  describe('GET /media/{file}', () => {
    it('is public, outside /api, streams the bytes with long cache headers', async () => {
      const res = await request(app.getHttpServer())
        .get('/media/avatar_abc123.webp')
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(res.headers.etag).toBe('"v1"');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBe("default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
      expect(Buffer.compare(res.body as Buffer, WEBP_BYTES)).toBe(0);
      expect(recorded[0]).toMatchObject({ method: 'GET', url: '/internal/media/avatar_abc123.webp' });
      expect(recorded[0].headers['x-user-id']).toBeUndefined();
    });

    it('supports conditional requests (304)', async () => {
      const res = await request(app.getHttpServer()).get('/media/avatar_abc123.webp').set('If-None-Match', '"v1"').expect(304);
      expect(res.headers.etag).toBe('"v1"');
    });

    it('404s unknown files and rejects suspicious names without calling upstream', async () => {
      const missing = await request(app.getHttpServer()).get('/media/avatar_missing.webp').expect(404);
      expect(missing.body).toMatchObject({ status_code: 404, error: 'not_found' });
      expect(missing.headers['cache-control']).toBe('no-store');
      recorded.length = 0;
      await request(app.getHttpServer()).get('/media/..%2Finternal%2Fadmin').expect(404);
      await request(app.getHttpServer()).get('/media/evil.svg').expect(404);
      expect(recorded).toHaveLength(0);
    });

    it('never relays a non-image upstream body as media', async () => {
      const res = await request(app.getHttpServer()).get('/media/banner_html.webp').expect(502);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(JSON.stringify(res.body)).not.toContain('<script>');
    });

    it('is not served under /api', async () => {
      await request(app.getHttpServer()).get('/api/media/avatar_abc123.webp').expect(404);
    });
  });

  it('returns 502 social_service is unavailable when it is down', async () => {
    const down = await create_app('http://127.0.0.1:1');
    try {
      const res = await request(down.getHttpServer()).get('/api/leaderboards/xp').expect(502);
      expect(res.body).toEqual({ status_code: 502, error: 'bad_gateway', message: 'social_service is unavailable' });
      await request(down.getHttpServer()).get('/media/avatar_abc123.webp').expect(502);
    } finally {
      await down.close();
    }
  });

  it('documents every social route in OpenAPI with snake_case schemas', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs/openapi.json').expect(200);
    const paths = res.body.paths as Record<string, Record<string, unknown>>;
    for (const path of [
      '/api/profiles/{nickname}',
      '/api/profiles/{nickname}/achievements',
      '/api/profiles/{nickname}/activity',
      '/api/profiles/{nickname}/heatmap',
      '/api/profiles/{nickname}/followers',
      '/api/profiles/{nickname}/following',
      '/api/profiles/{nickname}/attempts',
      '/api/me/profile',
      '/api/me/avatar',
      '/api/me/banner',
      '/api/me/missions',
      '/api/me/missions/{mission_id}/claim',
      '/api/achievements',
      '/api/medals/catalog',
      '/api/follows/{nickname}',
      '/api/feed',
      '/api/players',
      '/api/leaderboards/streaks',
      '/api/leaderboards/xp',
      '/api/leaderboards/today_finishers',
      '/api/geo/countries',
      '/api/geo/regions',
      '/media/{file}',
    ]) {
      expect(paths).toHaveProperty([path]);
    }
    expect(Object.keys(paths['/api/me/profile']).sort()).toEqual(['get', 'patch']);
    expect(Object.keys(paths['/api/me/avatar']).sort()).toEqual(['delete', 'post']);
    expect(Object.keys(paths['/api/me/avatar'] as object)).toContain('post');
    const upload = (paths['/api/me/avatar'] as any).post;
    expect(Object.keys(upload.requestBody.content)).toEqual(['multipart/form-data']);
    const schemas = res.body.components.schemas;
    for (const name of Object.keys(schemas)) expect(name).toMatch(/^[a-z0-9_]+$/);
    expect(schemas.register_request.required).toEqual(expect.arrayContaining(['nickname', 'password', 'country_code']));
    expect(schemas.register_request.properties).toHaveProperty('region_code');
    expect(schemas.public_profile_response.properties).toHaveProperty('medals');
    for (const schema of Object.values(schemas) as Array<{ properties?: Record<string, unknown> }>) {
      for (const prop of Object.keys(schema.properties ?? {})) expect(prop).toMatch(/^[a-z0-9_]+$/);
    }
  });
});
