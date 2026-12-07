import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

// Every error leaves the service as {status_code, error, message}.
@Catch()
export class http_exception_filter implements ExceptionFilter {
  private readonly logger = new Logger('exception_filter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status_code = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'internal server error';

    if (exception instanceof HttpException) {
      status_code = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') message = body;
      else if (body && typeof body === 'object') {
        const raw = (body as Record<string, unknown>).message;
        message = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'string' ? raw : exception.message;
      }
    } else {
      this.logger.error({ message: 'unhandled error', error: String(exception) }, (exception as Error)?.stack);
    }

    const error = (HttpStatus[status_code] || 'error').toLowerCase();
    res.status(status_code).json({ status_code, error, message });
  }
}
