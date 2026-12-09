import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleDestroy,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { APP_CONFIG, type app_config } from '../common/app_config.js';

/**
 * Fixed-window per-client rate limiting (in memory, one gateway instance).
 *
 * Why not @nestjs/throttler: it ships as CommonJS and requires the ESM-only NestJS 12 packages.
 * Node 22 runs that fine, but Jest on Node 22 cannot load it, so it cannot be tested. This guard
 * is small, dependency free and fully covered by the e2e tests. For several gateway replicas,
 * swap the Map for Redis (INCR + EXPIRE) behind the same interface.
 */
export const RATE_LIMIT_BUCKET = 'rate_limit_bucket';

export type rate_limit_bucket_name = 'default' | 'auth' | 'upload' | 'skip';

/** Selects the budget of a route: 'auth' (strict), 'upload' (image decoding is CPU heavy), 'skip' (no limit) or 'default'. */
export const rate_limit_bucket = (bucket: rate_limit_bucket_name) => SetMetadata(RATE_LIMIT_BUCKET, bucket);

const WINDOW_MS = 60_000;

interface window_counter {
  window_start: number;
  count: number;
}

@Injectable()
export class rate_limit_guard implements CanActivate, OnModuleDestroy {
  private readonly counters = new Map<string, window_counter>();
  private readonly sweeper: NodeJS.Timeout;

  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {
    // drop expired windows so memory stays bounded
    this.sweeper = setInterval(() => this.sweep(Date.now()), WINDOW_MS);
    this.sweeper.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  canActivate(context: ExecutionContext): boolean {
    const bucket =
      this.reflector.getAllAndOverride<rate_limit_bucket_name>(RATE_LIMIT_BUCKET, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'default';
    if (bucket === 'skip') return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const limit =
      bucket === 'auth'
        ? this.config.auth_rate_limit_per_minute
        : bucket === 'upload'
          ? this.config.upload_rate_limit_per_minute
          : this.config.rate_limit_per_minute;
    const key = `${bucket}:${req.ip ?? 'unknown'}`;

    const now = Date.now();
    let counter = this.counters.get(key);
    if (!counter || now - counter.window_start >= WINDOW_MS) {
      counter = { window_start: now, count: 0 };
      this.counters.set(key, counter);
    }
    counter.count += 1;

    const reset_s = Math.max(1, Math.ceil((counter.window_start + WINDOW_MS - now) / 1000));
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - counter.count)));
    res.setHeader('RateLimit-Reset', String(reset_s));

    if (counter.count > limit) {
      res.setHeader('Retry-After', String(reset_s));
      throw new HttpException('Too many requests, slow down and retry later', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private sweep(now: number): void {
    for (const [key, counter] of this.counters) {
      if (now - counter.window_start >= WINDOW_MS) this.counters.delete(key);
    }
  }
}
