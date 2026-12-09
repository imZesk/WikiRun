import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Assigns a request id (reuses a sane incoming X-Request-Id, otherwise a new UUID),
 * echoes it in the response and writes one structured JSON access-log line per request.
 */
@Injectable()
export class request_id_middleware implements NestMiddleware {
  private readonly logger = new Logger('http');

  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.headers['x-request-id'];
    const request_id =
      typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
    req.headers['x-request-id'] = request_id;
    res.setHeader('X-Request-Id', request_id);

    const started_at = process.hrtime.bigint();
    res.on('finish', () => {
      const duration_ms = Number(process.hrtime.bigint() - started_at) / 1e6;
      this.logger.log(
        {
          event: 'http_request',
          request_id,
          method: req.method,
          path: req.originalUrl.split('?')[0],
          status_code: res.statusCode,
          duration_ms: Math.round(duration_ms * 10) / 10,
          ip: req.ip,
        },
      );
    });
    next();
  }
}
