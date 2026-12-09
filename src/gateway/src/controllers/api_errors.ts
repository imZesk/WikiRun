import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { STATUS_CODES } from 'node:http';
import { error_response } from '../dto/common_dtos.js';

const DEFAULT_DESCRIPTIONS: Record<number, string> = {
  400: 'Invalid input',
  401: 'Missing, invalid or expired bearer token',
  403: 'Not allowed for this attempt or mode',
  404: 'Not found',
  409: 'Conflict',
  410: 'Attempt already finished or expired',
  413: 'Payload too large',
  415: 'Unsupported media type',
  422: 'Unprocessable entity',
  503: 'Downstream data source unavailable',
  429: 'Rate limit exceeded',
  502: 'Upstream service (game_service / social_service) unavailable',
  504: 'Upstream service timed out',
};

/** Documents error responses (uniform {status_code, error, message} body). */
export function api_errors(...entries: Array<number | [number, string]>) {
  return applyDecorators(
    ...[...entries, 429, 502].map((entry) => {
      const [status, description] = Array.isArray(entry)
        ? entry
        : [entry, DEFAULT_DESCRIPTIONS[entry] ?? STATUS_CODES[entry] ?? 'Error'];
      return ApiResponse({ status, description, type: error_response });
    }),
  );
}
