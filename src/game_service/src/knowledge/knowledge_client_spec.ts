import { BadGatewayException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { app_config } from '../config/app_config.js';
import { knowledge_client } from './knowledge_client.js';

const CONFIG = {
  knowledge_service_url: 'http://knowledge.test',
  knowledge_timeout_ms: 50,
  knowledge_article_timeout_ms: 50,
  knowledge_generate_timeout_ms: 50,
} as app_config;

function json_response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const ARTICLE = {
  title: 'Minecraft',
  display_title: '<i>Minecraft</i>',
  revision_id: 123,
  html: '<p>x</p>',
  link_count: 1,
  source_url: 'https://en.wikipedia.org/w/index.php?oldid=123',
  license: 'CC BY-SA 4.0',
};

describe('knowledge_client', () => {
  const original_fetch = globalThis.fetch;
  let fetch_mock: jest.Mock<typeof fetch>;

  beforeEach(() => {
    fetch_mock = jest.fn<typeof fetch>();
    globalThis.fetch = fetch_mock as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = original_fetch;
  });

  it('posts snake_case bodies to validate_link', async () => {
    fetch_mock.mockResolvedValue(json_response(200, { valid: false, reason: 'not linked' }));
    const client = new knowledge_client(CONFIG);
    await expect(client.validate_link('Minecraft', 'Mojang Studios', '2026-12-01')).resolves.toEqual({ valid: false, reason: 'not linked' });
    const [url, init] = fetch_mock.mock.calls[0];
    expect(url).toBe('http://knowledge.test/internal/validate_link');
    expect(JSON.parse(String(init?.body))).toEqual({ from_title: 'Minecraft', to_title: 'Mojang Studios', utc_date: '2026-12-01' });
    expect(init?.signal).toBeDefined();
  });

  it('fetches pinned articles with an encoded title and utc_date, and remembers the pin', async () => {
    fetch_mock.mockResolvedValue(json_response(200, { ...ARTICLE, title: 'AC/DC' }));
    const client = new knowledge_client(CONFIG);
    await client.get_article('AC/DC', '2026-12-01');
    const url = new URL(String(fetch_mock.mock.calls[0][0]));
    expect(url.pathname).toBe('/internal/articles/AC%2FDC');
    expect(url.searchParams.get('utc_date')).toBe('2026-12-01');
    expect(client.known_pin('AC/DC', '2026-12-01')).toEqual({ revision_id: 123, display_title: '<i>Minecraft</i>' });
    expect(client.known_pin('AC/DC', '2026-12-02')).toBeNull();
  });

  it('posts hint and generate_challenge bodies', async () => {
    fetch_mock.mockImplementation(async () => json_response(200, {}));
    const client = new knowledge_client(CONFIG);
    await client.hint('Sweden', 'Japan', ['Minecraft', 'Sweden'], '2026-12-01');
    await client.generate_challenge('2026-12-01', 2, 4);
    await client.generate_challenge('2026-12-01', 2, 4, 'video_games', false);
    expect(JSON.parse(String(fetch_mock.mock.calls[0][1]?.body))).toEqual({
      current_title: 'Sweden',
      target_title: 'Japan',
      route_titles: ['Minecraft', 'Sweden'],
      utc_date: '2026-12-01',
    });
    expect(JSON.parse(String(fetch_mock.mock.calls[1][1]?.body))).toEqual({ seed: '2026-12-01', min_hops: 2, max_hops: 4, theme: 'general', allow_live: true });
    expect(JSON.parse(String(fetch_mock.mock.calls[2][1]?.body))).toEqual({ seed: '2026-12-01', min_hops: 2, max_hops: 4, theme: 'video_games', allow_live: false });
  });

  it('maps network errors and timeouts to 503', async () => {
    fetch_mock.mockRejectedValue(new DOMException('The operation timed out', 'TimeoutError'));
    await expect(new knowledge_client(CONFIG).validate_link('A', 'B', '2026-12-01')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('maps 5xx responses to 503 and passes the upstream message through', async () => {
    fetch_mock.mockResolvedValue(json_response(503, { status_code: 503, error: 'service_unavailable', message: 'wikipedia unreachable and article not cached' }));
    await expect(new knowledge_client(CONFIG).get_article('X', '2026-12-01')).rejects.toThrow('wikipedia unreachable and article not cached');
  });

  it('retries idempotent GETs once', async () => {
    fetch_mock.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(json_response(200, ARTICLE));
    await expect(new knowledge_client(CONFIG).get_article('Minecraft', '2026-12-01')).resolves.toMatchObject({ revision_id: 123 });
    expect(fetch_mock).toHaveBeenCalledTimes(2);
  });

  it('caches summaries and falls back to the bare title when unavailable', async () => {
    fetch_mock.mockResolvedValueOnce(
      json_response(200, { title: 'Japan', display_title: 'Japan', description: 'Country in East Asia', extract: 'Japan is...', thumbnail_url: null }),
    );
    const client = new knowledge_client(CONFIG);
    await client.get_summary('Japan');
    await client.get_summary('japan');
    expect(fetch_mock).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetch_mock.mock.calls[0][0])).pathname).toBe('/internal/articles/Japan/summary');

    fetch_mock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(client.get_summary_or_fallback('Sweden')).resolves.toEqual({
      title: 'Sweden',
      display_title: 'Sweden',
      description: null,
      extract: null,
      thumbnail_url: null,
    });
  });

  it('maps 404 to NotFound and other 4xx to 502', async () => {
    fetch_mock.mockResolvedValueOnce(json_response(404, {})).mockResolvedValueOnce(json_response(422, {}));
    const client = new knowledge_client(CONFIG);
    await expect(client.get_article('Nope', '2026-12-01')).rejects.toBeInstanceOf(NotFoundException);
    await expect(client.generate_challenge('seed', 2, 4)).rejects.toBeInstanceOf(BadGatewayException);
  });
});
