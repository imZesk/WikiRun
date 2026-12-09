import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { Request, Response } from 'express';

/** Uniform error body used by every WikiRun service. */
export interface error_body {
  status_code: number;
  error: string;
  message: string;
}

/** snake_case error code derived from the HTTP status (e.g. 404 -> "not_found"), same as game_service. */
export function error_code_for(status_code: number): string {
  const text = STATUS_CODES[status_code];
  if (!text) return 'error';
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function build_error_body(status_code: number, message: string): error_body {
  return { status_code, error: error_code_for(status_code), message };
}

function extract_message(exception: HttpException): string {
  const response = exception.getResponse();
  if (typeof response === 'string') return response;
  const raw = (response as { message?: unknown }).message;
  if (Array.isArray(raw)) return raw.map(String).join('; ');
  if (typeof raw === 'string') return raw;
  return exception.message;
}

/** Converts every thrown error into {status_code, error, message}. */
@Catch()
export class http_error_filter implements ExceptionFilter {
  private readonly logger = new Logger('http_error_filter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status_code = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      status_code = exception.getStatus();
      message = extract_message(exception);
      if (status_code === HttpStatus.TOO_MANY_REQUESTS) message = 'Too many requests, slow down and retry later';
    } else if (exception && typeof exception === 'object' && (exception as { type?: string }).type === 'entity.parse.failed') {
      // malformed JSON body rejected by body-parser
      status_code = HttpStatus.BAD_REQUEST;
      message = 'Malformed JSON body';
    } else {
      this.logger.error(
        {
          event: 'unhandled_error',
          request_id: req.headers['x-request-id'],
          path: req.originalUrl,
          error: exception instanceof Error ? exception.stack : String(exception),
        },
      );
    }

    if (res.headersSent) return;
    res.status(status_code).json(build_error_body(status_code, message));
  }
}
