import { HttpStatus, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { jwt_claims } from '../auth/jwt_precheck_guard.js';
import { APP_CONFIG, type app_config } from '../common/app_config.js';
import { build_error_body } from '../common/http_error_filter.js';

/** Request headers copied upstream (everything else, including any client X-User-Id, is dropped). */
const FORWARDED_REQUEST_HEADERS = ['authorization', 'accept', 'accept-language', 'x-request-id'];
/** social_service authenticates by the verified identity headers, never by the raw token. */
const SOCIAL_FORWARDED_REQUEST_HEADERS = ['accept', 'accept-language', 'x-request-id'];
/** Response headers copied back to the client. */
const FORWARDED_RESPONSE_HEADERS = ['content-type', 'retry-after', 'location', 'cache-control'];
/** Headers relayed for media (conditional GET + caching). */
const MEDIA_REQUEST_HEADERS = ['if-none-match', 'if-modified-since', 'x-request-id'];
const MEDIA_RESPONSE_HEADERS = ['cache-control', 'etag', 'last-modified', 'content-length'];
export const MEDIA_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const MEDIA_CONTENT_SECURITY_POLICY = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
/** Avatar/banner file names created by social_service: random token + image extension. */
export const MEDIA_FILE_PATTERN = /^[A-Za-z0-9_-]{1,128}\.(webp|png|jpe?g|gif)$/;

export type upstream_name = 'game_service' | 'social_service';

export interface forward_options {
  upstream?: upstream_name;
  /** Raw body forwarded untouched (multipart uploads) instead of the parsed JSON body. */
  raw_body?: { buffer: Buffer; content_type: string };
  /**
   * Optional-auth route on game_service: the bearer token travels upstream only when jwt_precheck_guard
   * verified it, so a forged or expired token reaches game_service as an anonymous call.
   */
  optional_auth?: boolean;
}

/**
 * Encodes one path segment for an upstream URL. Rejects '.' and '..' (fetch would resolve them as
 * dot segments and reach a different upstream route), slashes / backslashes / control characters
 * (the upstream decodes %2F back into a separator, so one segment could become several) and anything absurdly long.
 */
export function safe_segment(value: string): string {
  if (
    typeof value !== 'string' ||
    value === '' ||
    value === '.' ||
    value === '..' ||
    value.length > 200 ||
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused here
    /[/\\\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new NotFoundException('Not found');
  }
  return encodeURIComponent(value);
}

export interface upstream_result {
  status_code: number;
  /** Parsed JSON body (used for error bodies built here and for tests). */
  body: unknown;
  /** Upstream JSON text, already validated, written verbatim to avoid re-serialising large article HTML. */
  raw_json?: string;
  headers: Record<string, string>;
}

/**
 * Thin reverse proxy towards game_service: preserves method, path, query string, JSON body,
 * status code and the Authorization header. Upstream failures become 502/504 in the uniform
 * error shape.
 */
@Injectable()
export class proxy_service {
  private readonly logger = new Logger('proxy_service');

  constructor(@Inject(APP_CONFIG) private readonly config: app_config) {}

  /**
   * Forwards `req` to `upstream_path` on game_service (default) or social_service and writes the upstream
   * answer to `res`. For social_service the verified identity travels as X-User-Id / X-User-Nickname.
   */
  async forward(req: Request, res: Response, upstream_path: string, options: forward_options = {}): Promise<void> {
    const query_index = req.originalUrl.indexOf('?');
    const query_string = query_index >= 0 ? req.originalUrl.slice(query_index) : '';
    const upstream = options.upstream ?? 'game_service';
    const base_url = upstream === 'social_service' ? this.config.social_service_url : this.config.game_service_url;
    const result = await this.send(req.method, `${base_url}${upstream_path}${query_string}`, req, upstream, options.raw_body, options.optional_auth);
    for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
    res.status(result.status_code);
    if (result.body === undefined) {
      res.end();
    } else if (result.raw_json !== undefined) {
      res.type('application/json').send(result.raw_json);
    } else {
      res.json(result.body);
    }
  }

  /** Streams one media file (avatar/banner) from social_service with long-lived cache headers. */
  async forward_media(req: Request, res: Response, file: string): Promise<void> {
    if (!MEDIA_FILE_PATTERN.test(file)) throw new NotFoundException('Media file not found');
    const url = `${this.config.social_service_url}/internal/media/${encodeURIComponent(file)}`;
    const headers: Record<string, string> = {};
    for (const name of MEDIA_REQUEST_HEADERS) {
      const value = req.headers[name];
      if (typeof value === 'string') headers[name] = value;
    }
    if (this.config.internal_api_token) headers['x-internal-token'] = this.config.internal_api_token;

    let upstream: globalThis.Response;
    try {
      upstream = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(this.config.upstream_timeout_ms) });
    } catch (error) {
      const name = (error as { name?: string }).name;
      const timed_out = name === 'TimeoutError' || name === 'AbortError';
      const status_code = timed_out ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY;
      res.status(status_code).json(build_error_body(status_code, timed_out ? 'social_service timed out' : 'social_service is unavailable'));
      return;
    }

    const content_type = upstream.headers.get('content-type') ?? '';
    if (upstream.status === 200 && content_type.toLowerCase().startsWith('image/')) {
      let bytes: Buffer;
      try {
        bytes = await read_bytes_limited(upstream, this.config.max_media_bytes);
      } catch (error) {
        if (!(error instanceof response_too_large_error)) throw error;
        res.status(HttpStatus.BAD_GATEWAY).json(build_error_body(HttpStatus.BAD_GATEWAY, 'Upstream response too large'));
        return;
      }
      for (const name of MEDIA_RESPONSE_HEADERS) {
        const value = upstream.headers.get(name);
        if (value !== null && name !== 'content-length') res.setHeader(name, value);
      }
      if (!upstream.headers.get('cache-control')) res.setHeader('cache-control', MEDIA_CACHE_CONTROL);
      res.setHeader('content-type', content_type);
      res.setHeader('x-content-type-options', 'nosniff');
      // same policy nginx adds: a media URL opened directly can never run anything
      res.setHeader('content-security-policy', MEDIA_CONTENT_SECURITY_POLICY);
      res.status(200).end(bytes);
      return;
    }
    if (upstream.status === 304) {
      await upstream.body?.cancel();
      for (const name of ['cache-control', 'etag', 'last-modified']) {
        const value = upstream.headers.get(name);
        if (value !== null) res.setHeader(name, value);
      }
      res.status(304).end();
      return;
    }

    // anything else becomes the uniform JSON error (never relay non-image bodies as media)
    const text = await upstream.text().catch(() => '');
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    const status_code = upstream.status >= 400 ? upstream.status : HttpStatus.BAD_GATEWAY;
    const is_error_shape = body && typeof body === 'object' && 'status_code' in (body as object) && upstream.status >= 400;
    res.setHeader('cache-control', 'no-store');
    res.status(status_code).json(is_error_shape ? body : build_error_body(status_code, status_code === 404 ? 'Media file not found' : 'Upstream error'));
  }

  private async send(
    method: string,
    url: string,
    req: Request & { jwt_claims?: jwt_claims },
    upstream_name: upstream_name,
    raw_body?: { buffer: Buffer; content_type: string },
    optional_auth = false,
  ): Promise<upstream_result> {
    const headers: Record<string, string> = {};
    const allowed = upstream_name === 'social_service' ? SOCIAL_FORWARDED_REQUEST_HEADERS : FORWARDED_REQUEST_HEADERS;
    for (const name of allowed) {
      const value = req.headers[name];
      if (typeof value === 'string') headers[name] = value;
    }
    // unverified identity never travels upstream on optional-auth routes
    if (optional_auth && !req.jwt_claims?.sub) delete headers['authorization'];
    if (req.ip) headers['x-forwarded-for'] = req.ip;
    if (upstream_name === 'social_service') {
      // set only from claims verified by jwt_precheck_guard; client-sent copies were never copied above
      const claims = req.jwt_claims;
      if (claims?.sub) {
        headers['x-user-id'] = claims.sub;
        if (typeof claims.nickname === 'string' && /^[a-z0-9_]{1,32}$/.test(claims.nickname)) headers['x-user-nickname'] = claims.nickname;
      }
      if (this.config.internal_api_token) headers['x-internal-token'] = this.config.internal_api_token;
    }

    const has_body = !['GET', 'HEAD', 'DELETE'].includes(method.toUpperCase());
    let body: string | Uint8Array | undefined;
    if (raw_body) {
      body = new Uint8Array(raw_body.buffer.buffer, raw_body.buffer.byteOffset, raw_body.buffer.byteLength);
      headers['content-type'] = raw_body.content_type;
    } else if (has_body) {
      body = JSON.stringify(req.body && typeof req.body === 'object' ? req.body : {});
      headers['content-type'] = 'application/json';
    }

    let upstream: globalThis.Response;
    try {
      upstream = await fetch(url, {
        method,
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.config.upstream_timeout_ms),
      });
    } catch (error) {
      const name = (error as { name?: string }).name;
      const timed_out = name === 'TimeoutError' || name === 'AbortError';
      this.logger.warn({
        event: 'upstream_unreachable',
        request_id: req.headers['x-request-id'],
        method,
        url,
        reason: timed_out ? 'timeout' : String((error as Error).message ?? error),
      });
      const status_code = timed_out ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY;
      return {
        status_code,
        body: build_error_body(status_code, timed_out ? `${upstream_name} timed out` : `${upstream_name} is unavailable`),
        headers: {},
      };
    }

    const response_headers: Record<string, string> = {};
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value !== null && name !== 'content-type') response_headers[name] = value;
    }

    const max_bytes = this.config.max_upstream_response_bytes;
    const declared_length = Number.parseInt(upstream.headers.get('content-length') ?? '', 10);
    let text: string;
    try {
      if (declared_length > max_bytes) {
        await upstream.body?.cancel();
        throw new response_too_large_error();
      }
      text = await read_text_limited(upstream, max_bytes);
    } catch (error) {
      if (!(error instanceof response_too_large_error)) throw error;
      this.logger.warn({ event: 'upstream_response_too_large', request_id: req.headers['x-request-id'], url, max_bytes });
      return {
        status_code: HttpStatus.BAD_GATEWAY,
        body: build_error_body(HttpStatus.BAD_GATEWAY, 'Upstream response too large'),
        headers: {},
      };
    }
    if (text === '') return { status_code: upstream.status, body: undefined, headers: response_headers };
    try {
      return { status_code: upstream.status, body: JSON.parse(text), raw_json: text, headers: response_headers };
    } catch {
      // upstream answered with something that is not JSON: never leak it raw
      this.logger.warn({ event: 'upstream_non_json', request_id: req.headers['x-request-id'], url, status_code: upstream.status });
      const status_code = upstream.status >= 400 ? upstream.status : HttpStatus.BAD_GATEWAY;
      return {
        status_code,
        body: build_error_body(status_code, upstream.status >= 400 ? 'Upstream error' : 'Invalid upstream response'),
        headers: response_headers,
      };
    }
  }
}

class response_too_large_error extends Error {}

/** Reads a fetch body as UTF-8 text, aborting once more than `max_bytes` arrive. */
async function read_text_limited(upstream: globalThis.Response, max_bytes: number): Promise<string> {
  return (await read_bytes_limited(upstream, max_bytes)).toString('utf8');
}

/** Reads a fetch body into a Buffer, aborting once more than `max_bytes` arrive. */
async function read_bytes_limited(upstream: globalThis.Response, max_bytes: number): Promise<Buffer> {
  const declared_length = Number.parseInt(upstream.headers.get('content-length') ?? '', 10);
  if (declared_length > max_bytes) {
    await upstream.body?.cancel();
    throw new response_too_large_error();
  }
  if (!upstream.body) return Buffer.alloc(0);
  const reader = upstream.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max_bytes) {
      await reader.cancel();
      throw new response_too_large_error();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
