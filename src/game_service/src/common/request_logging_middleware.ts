import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

const logger = new Logger('http');

// Logs one structured line per request and propagates an X-Request-Id header.
export function request_logging_middleware(req: Request, res: Response, next: NextFunction): void {
  const started = process.hrtime.bigint();
  const request_id = (req.header('x-request-id') || randomUUID()).slice(0, 100);
  res.setHeader('X-Request-Id', request_id);
  res.on('finish', () => {
    const duration_ms = Number(process.hrtime.bigint() - started) / 1e6;
    logger.log({
      message: 'request',
      request_id,
      method: req.method,
      path: req.originalUrl,
      status_code: res.statusCode,
      duration_ms: Math.round(duration_ms * 10) / 10,
    });
  });
  next();
}

// The gateway exposes /api/...; it may forward with or without the prefix.
// Accept both by stripping a leading /api so routes are always /auth, /attempts, ...
export function strip_api_prefix_middleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.url === '/api' || req.url.startsWith('/api/') || req.url.startsWith('/api?')) {
    req.url = req.url.slice(4) || '/';
  }
  next();
}
