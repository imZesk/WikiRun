import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { app_module } from '../src/app_module.js';
import { configure_app } from '../src/bootstrap_app.js';

const JWT_SECRET = 'test_secret_for_gateway_e2e';
// ~1.5 MB of article-like HTML with non-ASCII text: must pass through the proxy intact
const BIG_ARTICLE_HTML =
  '<section><p>Einstein – “relativity” ü <a class="wr_link" href="#/wiki/Physics" data-wr_target="Physics">physics</a></p></section>'.repeat(
    12_000,
  );
const jwt_service = new JwtService();
const sign = (payload: object, secret: string, options: { algorithm: 'HS256'; expiresIn?: number }) =>
  jwt_service.sign(payload, { secret, ...options });

interface recorded_request {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: string;
}

/** Fake game_service + knowledge_service on one random port. */
function start_fake_upstream(recorded: recorded_request[]): Promise<Server> {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      recorded.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body });
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const path = (req.url ?? '').split('?')[0];
      if (path === '/health') return send(200, { status: 'ok' });
      if (path.startsWith('/arena/')) {
        if (req.method === 'DELETE' && path === '/arena/queue') {
          res.writeHead(204);
          return res.end();
        }
        return send(200, { echo_path: path, authorization: req.headers.authorization ?? null, body: body ? JSON.parse(body) : null });
      }
      if (path === '/internal/health') {
        return send(200, { status: 'ok', candidate_count: 3, cached_articles: 2, wikipedia_reachable: true });
      }
      if (path === '/auth/register') {
        const parsed = JSON.parse(body);
        return send(201, {
          access_token: 'upstream_token',
          token_type: 'bearer',
          user: { user_id: '11111111-1111-4111-8111-111111111111', nickname: parsed.nickname },
        });
      }
      if (path === '/themes') {
        return send(200, { items: [{ theme: 'general', label: 'General', description: 'Anything goes: the classic daily race' }] });
      }
      if (path === '/challenges/today/all') {
        return send(200, { utc_date: '2026-12-01', items: [], authorization: req.headers.authorization ?? null });
      }
      if (path === '/challenges/today') {
        return send(200, { challenge_id: 'c1', utc_date: '2026-12-01', duration_s: 300, rules_version: 2 });
      }
      if (path.endsWith('/moves')) {
        const parsed = JSON.parse(body);
        if (parsed.to_title === 'Not_A_Link') {
          return send(422, { status_code: 422, error: 'unprocessable_entity', message: 'Link not in current article' });
        }
        return send(409, { status_code: 409, error: 'conflict', message: 'version mismatch' });
      }
      if (path.endsWith('/abandon')) {
        return send(200, { attempt_id: path.split('/')[2], status: 'abandoned', score: 0, version: 3 });
      }
      if (path === '/attempts/finished/article') {
        return send(410, { status_code: 410, error: 'gone', message: 'Attempt already finished' });
      }
      if (path === '/attempts/huge/article') {
        return send(200, { title: 'Huge', html: 'x'.repeat(300_000) });
      }
      if (path === '/replays/spoiler') {
        return send(403, { status_code: 403, error: 'forbidden', message: "Finish today's daily to watch today's replays" });
      }
      if (path === '/replays/abc/article' && !(req.url ?? '').includes('title=Pac-Man')) {
        return send(404, { status_code: 404, error: 'not_found', message: 'not part of this replay' });
      }
      if (path.endsWith('/article')) {
        return send(200, {
          title: 'Albert Einstein',
          display_title: 'Albert Einstein',
          revision_id: 1260000000,
          html: BIG_ARTICLE_HTML,
          source_url: 'https://en.wikipedia.org/w/index.php?title=Albert_Einstein&oldid=1260000000',
          license: 'CC BY-SA 4.0',
        });
      }
      if (path.startsWith('/attempts/')) {
        return send(200, { attempt_id: path.split('/')[2], status: 'active', current: { title: 'Albert Einstein' } });
      }
      if (path.startsWith('/replays/')) {
        return send(200, { attempt_id: path.split('/')[2], status: 'won', player: { user_id: 'u2', nickname: 'kenji_t' }, steps: [] });
      }
      if (path === '/leaderboard') return send(200, { challenge_id: 'c1', items: [] });
      send(404, { status_code: 404, error: 'not_found', message: 'nope' });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function create_app(
  game_service_url: string,
  knowledge_service_url: string,
  max_upstream_response_bytes = 2 * 1024 * 1024,
): Promise<INestApplication> {
  process.env.GAME_SERVICE_URL = game_service_url;
  process.env.KNOWLEDGE_SERVICE_URL = knowledge_service_url;
  process.env.SOCIAL_SERVICE_URL = knowledge_service_url; // the fake answers /internal/health for both
  process.env.JWT_SECRET = JWT_SECRET;
  process.env.RATE_LIMIT_PER_MINUTE = '1000';
  process.env.AUTH_RATE_LIMIT_PER_MINUTE = '3';
  process.env.MAX_UPSTREAM_RESPONSE_BYTES = String(max_upstream_response_bytes);
  // config is read lazily by provider factories, so env set here is picked up
  const module_ref = await Test.createTestingModule({ imports: [app_module] }).compile();
  const app = module_ref.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: false });
  configure_app(app);
  await app.init();
  return app;
}

describe('gateway (e2e, game_service mocked)', () => {
  const recorded: recorded_request[] = [];
  let upstream: Server;
  let app: INestApplication;
  let upstream_url: string;

  beforeAll(async () => {
    upstream = await start_fake_upstream(recorded);
    upstream_url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    app = await create_app(upstream_url, upstream_url);
  });

  afterAll(async () => {
    await app.close();
    await new Promise((resolve) => upstream.close(resolve));
  });

  beforeEach(() => {
    recorded.length = 0;
  });

  const valid_token = () => sign({ sub: '11111111-1111-4111-8111-111111111111', nickname: 'marco' }, JWT_SECRET, { algorithm: 'HS256', expiresIn: 3600 });

  it('GET /api/health aggregates downstream services', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', services: { game_service: 'up', knowledge_service: 'up', social_service: 'up' } });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('sends a CSP that forbids inline script', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    const csp = String(res.headers['content-security-policy'] ?? '');
    const script_src = csp.split(';').find((part) => part.trim().startsWith('script-src')) ?? '';
    expect(script_src).toContain("'self'");
    expect(script_src).not.toContain('unsafe-inline');
    expect(csp).toContain("object-src 'none'");
  });

  it('public route is forwarded with status code and body preserved', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ nickname: 'marco_runner', password: 'correct_horse_42', country_code: 'ES', region_code: 'ES-CE' })
      .expect(201);
    expect(res.body.user.nickname).toBe('marco_runner');
    expect(recorded[0]).toMatchObject({ method: 'POST', url: '/auth/register' });
    expect(JSON.parse(recorded[0].body)).toEqual({
      nickname: 'marco_runner',
      password: 'correct_horse_42',
      country_code: 'ES',
      region_code: 'ES-CE',
    });
  });

  it('rejects invalid input before reaching game_service', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ nickname: 'Bad Nick!', password: 'short' })
      .expect(400);
    expect(res.body).toMatchObject({ status_code: 400, error: 'bad_request' });
    expect(typeof res.body.message).toBe('string');
    expect(recorded).toHaveLength(0);
  });

  it('protected route without token -> 401 uniform error, never forwarded', async () => {
    const res = await request(app.getHttpServer()).get('/api/users/me/attempts').expect(401);
    expect(res.body).toEqual({ status_code: 401, error: 'unauthorized', message: 'Missing bearer token' });
    expect(recorded).toHaveLength(0);
  });

  it('protected route with a forged token -> 401', async () => {
    const forged = sign({ sub: 'x' }, 'another_secret', { algorithm: 'HS256' });
    await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', `Bearer ${forged}`).expect(401);
    expect(recorded).toHaveLength(0);
  });

  it('protected route with valid token forwards Authorization header and query string', async () => {
    const token = valid_token();
    const res = await request(app.getHttpServer())
      .get('/api/attempts/abc-123?x_debug=1')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.attempt_id).toBe('abc-123');
    expect(recorded[0].url).toBe('/attempts/abc-123?x_debug=1');
    expect(recorded[0].headers.authorization).toBe(`Bearer ${token}`);
    expect(recorded[0].headers['x-request-id']).toBeDefined();
  });

  it('upstream error status and body pass through (409 on version mismatch)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/attempts/abc/moves')
      .set('Authorization', `Bearer ${valid_token()}`)
      .send({ to_title: 'Physics', request_id: '5b0a3c4e-8f1d-4a2b-9c3d-1e2f3a4b5c6d', expected_version: 0 })
      .expect(409);
    expect(res.body).toEqual({ status_code: 409, error: 'conflict', message: 'version mismatch' });
    expect(recorded[0].url).toBe('/attempts/abc/moves');
    expect(JSON.parse(recorded[0].body)).toEqual({
      to_title: 'Physics',
      request_id: '5b0a3c4e-8f1d-4a2b-9c3d-1e2f3a4b5c6d',
      expected_version: 0,
    });
  });

  it('move to a link outside the current article -> upstream 422 passes through', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/attempts/abc/moves')
      .set('Authorization', `Bearer ${valid_token()}`)
      .send({ to_title: 'Not_A_Link', request_id: '5b0a3c4e-8f1d-4a2b-9c3d-1e2f3a4b5c6e', expected_version: 1 })
      .expect(422);
    expect(res.body.message).toBe('Link not in current article');
  });

  it('rejects v1 move bodies (edge_id) and missing to_title before forwarding', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/attempts/abc/moves')
      .set('Authorization', `Bearer ${valid_token()}`)
      .send({ edge_id: 'e1', request_id: 'not-a-uuid', expected_version: -1 })
      .expect(400);
    expect(res.body).toMatchObject({ status_code: 400, error: 'bad_request' });
    expect(res.body.message).toMatch(/to_title/);
    expect(recorded).toHaveLength(0);
  });

  it('GET article forwards and returns large HTML intact (gzip when accepted)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/attempts/abc/article')
      .set('Authorization', `Bearer ${valid_token()}`)
      .set('Accept-Encoding', 'gzip')
      .expect(200);
    expect(recorded[0]).toMatchObject({ method: 'GET', url: '/attempts/abc/article' });
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.html).toBe(BIG_ARTICLE_HTML);
    expect(res.body.license).toBe('CC BY-SA 4.0');
  });

  it('GET article requires a token', async () => {
    await request(app.getHttpServer()).get('/api/attempts/abc/article').expect(401);
    expect(recorded).toHaveLength(0);
  });

  it('GET article of a finished attempt -> 410 passes through', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/attempts/finished/article')
      .set('Authorization', `Bearer ${valid_token()}`)
      .expect(410);
    expect(res.body).toMatchObject({ status_code: 410, error: 'gone' });
  });

  it('upstream bodies above MAX_UPSTREAM_RESPONSE_BYTES become 502', async () => {
    const small_app = await create_app(upstream_url, upstream_url, 100_000);
    try {
      const res = await request(small_app.getHttpServer())
        .get('/api/attempts/huge/article')
        .set('Authorization', `Bearer ${valid_token()}`)
        .expect(502);
      expect(res.body).toEqual({ status_code: 502, error: 'bad_gateway', message: 'Upstream response too large' });
    } finally {
      await small_app.close();
    }
  });

  it('POST abandon forwards to game_service', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/attempts/abc/abandon')
      .set('Authorization', `Bearer ${valid_token()}`)
      .expect(200);
    expect(res.body).toMatchObject({ status: 'abandoned', score: 0 });
    expect(recorded[0]).toMatchObject({ method: 'POST', url: '/attempts/abc/abandon' });
  });

  it('challenges/today and leaderboard are public', async () => {
    await request(app.getHttpServer()).get('/api/challenges/today').expect(200);
    await request(app.getHttpServer()).get('/api/leaderboard?limit=5').expect(200);
    expect(recorded.map((r) => r.url)).toEqual(['/challenges/today', '/leaderboard?limit=5']);
  });

  describe('themed dailies', () => {
    it('GET /api/themes is public and proxied to game_service', async () => {
      const res = await request(app.getHttpServer()).get('/api/themes').expect(200);
      expect(res.body.items[0]).toMatchObject({ theme: 'general', label: 'General' });
      expect(recorded[0]).toMatchObject({ method: 'GET', url: '/themes' });
    });

    it('?theme= is validated before forwarding (today, leaderboard, today_finishers)', async () => {
      await request(app.getHttpServer()).get('/api/challenges/today?theme=video_games').expect(200);
      await request(app.getHttpServer()).get('/api/leaderboard?theme=pop_culture&limit=5').expect(200);
      expect(recorded.map((r) => r.url)).toEqual(['/challenges/today?theme=video_games', '/leaderboard?theme=pop_culture&limit=5']);
      for (const path of ['/api/challenges/today?theme=cooking', '/api/leaderboard?theme=x', '/api/leaderboards/today_finishers?theme=GENERAL']) {
        const res = await request(app.getHttpServer()).get(path).expect(400);
        expect(res.body.message).toContain('theme must be one of');
      }
      expect(recorded).toHaveLength(2);
    });

    it('today/all is public with optional auth: the token travels only once verified', async () => {
      const anonymous = await request(app.getHttpServer()).get('/api/challenges/today/all').expect(200);
      expect(anonymous.body.authorization).toBeNull();
      const forged = await request(app.getHttpServer()).get('/api/challenges/today/all').set('Authorization', 'Bearer not.a.jwt').expect(200);
      expect(forged.body.authorization).toBeNull();
      const token = valid_token();
      const authed = await request(app.getHttpServer()).get('/api/challenges/today/all').set('Authorization', `Bearer ${token}`).expect(200);
      expect(authed.body.authorization).toBe(`Bearer ${token}`);
    });

    it('POST /api/attempts validates the optional theme', async () => {
      const auth = { Authorization: `Bearer ${valid_token()}` };
      const bad = await request(app.getHttpServer()).post('/api/attempts').set(auth).send({ mode: 'daily', theme: 'cooking' }).expect(400);
      expect(JSON.stringify(bad.body.message)).toContain('theme');
      expect(recorded).toHaveLength(0);
    });
  });

  describe('replays (public, optional auth)', () => {
    it('anonymous: forwarded without any Authorization header', async () => {
      const res = await request(app.getHttpServer()).get('/api/replays/abc').expect(200);
      expect(res.body).toMatchObject({ attempt_id: 'abc', player: { nickname: 'kenji_t' } });
      expect(recorded[0]).toMatchObject({ method: 'GET', url: '/replays/abc' });
      expect(recorded[0].headers.authorization).toBeUndefined();
    });

    it('valid token: the verified bearer token is forwarded so game_service can apply the spoiler rule', async () => {
      const token = valid_token();
      await request(app.getHttpServer()).get('/api/replays/abc').set('Authorization', `Bearer ${token}`).expect(200);
      expect(recorded[0].headers.authorization).toBe(`Bearer ${token}`);
    });

    it('forged or expired token: treated as anonymous (never 401, token not forwarded)', async () => {
      const forged = sign({ sub: 'x', nickname: 'x' }, 'another_secret', { algorithm: 'HS256' });
      const expired = sign({ sub: 'u1', nickname: 'marco' }, JWT_SECRET, { algorithm: 'HS256', expiresIn: -10 });
      for (const token of [forged, expired, 'not.a.jwt']) {
        recorded.length = 0;
        await request(app.getHttpServer()).get('/api/replays/abc').set('Authorization', `Bearer ${token}`).expect(200);
        expect(recorded[0].headers.authorization).toBeUndefined();
      }
    });

    it('client identity headers are stripped', async () => {
      await request(app.getHttpServer())
        .get('/api/replays/abc')
        .set('X-User-Id', '11111111-1111-4111-8111-111111111111')
        .set('X-User-Nickname', 'marco')
        .expect(200);
      expect(recorded[0].headers['x-user-id']).toBeUndefined();
      expect(recorded[0].headers['x-user-nickname']).toBeUndefined();
    });

    it('article: forwards the title query and passes 404 through', async () => {
      const ok = await request(app.getHttpServer()).get('/api/replays/abc/article?title=Pac-Man').expect(200);
      expect(ok.body.html).toBe(BIG_ARTICLE_HTML);
      expect(recorded[0].url).toBe('/replays/abc/article?title=Pac-Man');
      const missing = await request(app.getHttpServer()).get('/api/replays/abc/article?title=Photosynthesis').expect(404);
      expect(missing.body).toMatchObject({ status_code: 404, error: 'not_found' });
    });

    it("spoiler 403 passes through with its message", async () => {
      const res = await request(app.getHttpServer()).get('/api/replays/spoiler').expect(403);
      expect(res.body).toEqual({ status_code: 403, error: 'forbidden', message: "Finish today's daily to watch today's replays" });
    });
  });

  describe('arena', () => {
    const auth = () => ({ Authorization: `Bearer ${valid_token()}` });

    it('queue routes need a token and are proxied with it', async () => {
      await request(app.getHttpServer()).get('/api/arena/queue').expect(401);
      await request(app.getHttpServer()).post('/api/arena/queue').send({}).expect(401);
      expect(recorded).toHaveLength(0);
      const joined = await request(app.getHttpServer()).post('/api/arena/queue').set(auth()).send({ theme: 'video_games' }).expect(200);
      expect(joined.body).toMatchObject({ echo_path: '/arena/queue', body: { theme: 'video_games' } });
      expect(joined.body.authorization).toMatch(/^Bearer /);
      await request(app.getHttpServer()).post('/api/arena/queue').set(auth()).send({ theme: null }).expect(200);
      await request(app.getHttpServer()).get('/api/arena/queue').set(auth()).expect(200);
      await request(app.getHttpServer()).delete('/api/arena/queue').set(auth()).expect(204);
      const bot = await request(app.getHttpServer()).post('/api/arena/queue/bot').set(auth()).send({}).expect(200);
      expect(bot.body.echo_path).toBe('/arena/queue/bot');
      expect(recorded.map((r) => `${r.method} ${r.url}`)).toEqual([
        'POST /arena/queue', 'POST /arena/queue', 'GET /arena/queue', 'DELETE /arena/queue', 'POST /arena/queue/bot',
      ]);
    });

    it('validates the queue theme before forwarding', async () => {
      const res = await request(app.getHttpServer()).post('/api/arena/queue').set(auth()).send({ theme: 'cooking' }).expect(400);
      expect(res.body.message).toContain('theme must be one of');
      expect(recorded).toHaveLength(0);
    });

    it('match, forfeit and me are protected; ids are path-safe', async () => {
      const id = '6b1f3c1e-8f0e-4a43-9a52-7c7c1d6e2f10';
      await request(app.getHttpServer()).get(`/api/arena/matches/${id}`).expect(401);
      await request(app.getHttpServer()).post(`/api/arena/matches/${id}/forfeit`).expect(401);
      await request(app.getHttpServer()).get('/api/arena/me').expect(401);
      expect((await request(app.getHttpServer()).get(`/api/arena/matches/${id}`).set(auth()).expect(200)).body.echo_path).toBe(`/arena/matches/${id}`);
      await request(app.getHttpServer()).post(`/api/arena/matches/${id}/forfeit`).set(auth()).expect(200);
      await request(app.getHttpServer()).get('/api/arena/me').set(auth()).expect(200);
      await request(app.getHttpServer()).get('/api/arena/matches/..%2Fqueue').set(auth()).expect(404);
    });

    it('match replays are public with optional auth (like the history)', async () => {
      const id = '6b1f3c1e-8f0e-4a43-9a52-7c7c1d6e2f10';
      const anonymous = await request(app.getHttpServer()).get(`/api/arena/matches/${id}/replay`).expect(200);
      expect(anonymous.body).toMatchObject({ echo_path: `/arena/matches/${id}/replay`, authorization: null });
      const forged = sign({ sub: 'x', nickname: 'x' }, 'another_secret', { algorithm: 'HS256' });
      const forged_res = await request(app.getHttpServer()).get(`/api/arena/matches/${id}/replay`).set('Authorization', `Bearer ${forged}`).expect(200);
      expect(forged_res.body.authorization).toBeNull();
      const mine = await request(app.getHttpServer()).get(`/api/arena/matches/${id}/replay`).set(auth()).expect(200);
      expect(mine.body.authorization).toMatch(/^Bearer /);
      await request(app.getHttpServer()).get('/api/arena/matches/not-a-uuid%2F..%2Fqueue/replay').expect(404);
    });

    it('leaderboard and player cards are public; history has optional auth', async () => {
      const board = await request(app.getHttpServer()).get('/api/arena/leaderboard?limit=10').expect(200);
      expect(board.body.authorization).toBeNull();
      expect(recorded[0].url).toBe('/arena/leaderboard?limit=10');
      await request(app.getHttpServer()).get('/api/arena/leaderboard?limit=500').expect(400);
      await request(app.getHttpServer()).get('/api/arena/players/marco').expect(200);
      const anonymous = await request(app.getHttpServer()).get('/api/arena/history?nickname=marco').expect(200);
      expect(anonymous.body.authorization).toBeNull();
      const forged = sign({ sub: 'x', nickname: 'x' }, 'another_secret', { algorithm: 'HS256' });
      const forged_res = await request(app.getHttpServer()).get('/api/arena/history').set('Authorization', `Bearer ${forged}`).expect(200);
      expect(forged_res.body.authorization).toBeNull();
      const mine = await request(app.getHttpServer()).get('/api/arena/history').set(auth()).expect(200);
      expect(mine.body.authorization).toMatch(/^Bearer /);
    });

    it('documents the arena routes in the OpenAPI document', async () => {
      const res = await request(app.getHttpServer()).get('/api/docs/openapi.json').expect(200);
      for (const path of ['/api/arena/queue', '/api/arena/queue/bot', '/api/arena/matches/{match_id}', '/api/arena/matches/{match_id}/forfeit',
        '/api/arena/matches/{match_id}/replay', '/api/arena/me', '/api/arena/players/{nickname}', '/api/arena/leaderboard', '/api/arena/history']) {
        expect(res.body.paths).toHaveProperty([path]);
      }
      expect(res.body.components.schemas.arena_match_state.properties).toHaveProperty('my_attempt_id');
      expect(res.body.components.schemas.arena_player_view.properties).toHaveProperty('proximity');
    });
  });

  it('unknown routes return the uniform 404 shape', async () => {
    const res = await request(app.getHttpServer()).get('/api/does_not_exist').expect(404);
    expect(res.body).toMatchObject({ status_code: 404, error: 'not_found' });
  });

  it('serves the OpenAPI document with snake_case schemas', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs/openapi.json').expect(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/auth/register',
        '/api/auth/login',
        '/api/auth/me',
        '/api/challenges/today',
        '/api/challenges/today/all',
        '/api/themes',
        '/api/attempts',
        '/api/attempts/{attempt_id}',
        '/api/attempts/{attempt_id}/article',
        '/api/attempts/{attempt_id}/moves',
        '/api/attempts/{attempt_id}/abandon',
        '/api/attempts/{attempt_id}/result',
        '/api/attempts/{attempt_id}/hint',
        '/api/leaderboard',
        '/api/users/me/attempts',
        '/api/replays/{attempt_id}',
        '/api/replays/{attempt_id}/article',
        '/api/health',
      ]),
    );
    for (const name of Object.keys(res.body.components.schemas)) expect(name).toMatch(/^[a-z0-9_]+$/);
    const schemas = res.body.components.schemas;
    expect(Object.keys(schemas.submit_move_request.properties).sort()).toEqual(['expected_version', 'request_id', 'to_title']);
    expect(schemas.attempt_state.properties).not.toHaveProperty('choices');
    expect(schemas.attempt_state.properties).not.toHaveProperty('max_hops');
    expect(Object.keys(schemas.attempt_article_response.properties).sort()).toEqual(
      ['display_title', 'html', 'license', 'revision_id', 'source_url', 'title'],
    );
    expect(schemas.attempt_state.properties.status.enum).toContain('abandoned');
    expect(Object.keys(schemas.replay_step.properties).sort()).toEqual(['display_title', 'from_title', 'offset_ms', 'sequence', 'to_title']);
    expect(schemas.replay_response.properties.status.enum).not.toContain('active');
    expect(schemas.leaderboard_item.properties).toHaveProperty('attempt_id');
    expect(Object.keys(schemas.create_attempt_request.properties).sort()).toEqual(['mode', 'theme']);
    expect(schemas.today_all_item.properties).toHaveProperty('my_status');
    expect(schemas.today_all_item.properties).toHaveProperty('finishers_count');
    for (const name of ['attempt_state', 'attempt_result', 'replay_response', 'history_item', 'today_challenge_response']) {
      expect(schemas[name].properties).toHaveProperty('theme');
      expect(schemas[name].properties).toHaveProperty('theme_label');
    }
    expect(res.body.paths['/api/replays/{attempt_id}'].get.security).toBeDefined();
    await request(app.getHttpServer()).get('/api/docs').expect(200);
  });

  it('auth routes are rate limited more strictly', async () => {
    const server = app.getHttpServer();
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await request(server).post('/api/auth/login').send({ nickname: 'Bad Nick!', password: 'x' });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });

  it('returns 502 when game_service is down', async () => {
    const down_app = await create_app('http://127.0.0.1:1', 'http://127.0.0.1:1');
    try {
      const res = await request(down_app.getHttpServer()).get('/api/challenges/today').expect(502);
      expect(res.body).toEqual({ status_code: 502, error: 'bad_gateway', message: 'game_service is unavailable' });
      const health = await request(down_app.getHttpServer()).get('/api/health').expect(200);
      expect(health.body.status).toBe('degraded');
    } finally {
      await down_app.close();
    }
  });
});
