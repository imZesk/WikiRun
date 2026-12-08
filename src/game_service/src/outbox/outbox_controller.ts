import { Controller, Get, Headers, Inject, Query, UnauthorizedException } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { outbox_store } from './outbox_store.js';

const MAX_REPLAY_PAGE = 1000;

function same_secret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Private (docker network only; the gateway never routes /internal/*).
@ApiTags('internal')
@Controller('internal')
export class outbox_controller {
  constructor(
    private readonly store: outbox_store,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {}

  @Get('events')
  @ApiOperation({
    summary: 'Replay every domain event in seq order (social_service backfill)',
    description: 'Page with after_seq = last seq received. Includes delivered events; social_service de-duplicates by event_id.',
  })
  @ApiQuery({ name: 'after_seq', required: false, type: Number, example: 0 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 500 })
  @ApiHeader({ name: 'X-Internal-Token', required: false, description: 'Required when INTERNAL_API_TOKEN is set' })
  async replay(
    @Query('after_seq') after_seq_raw?: string,
    @Query('limit') limit_raw?: string,
    @Headers('x-internal-token') token?: string,
  ) {
    this.check_token(token);
    const after_seq = Math.max(0, Number.parseInt(after_seq_raw ?? '0', 10) || 0);
    const limit = Math.min(MAX_REPLAY_PAGE, Math.max(1, Number.parseInt(limit_raw ?? '500', 10) || 500));
    const items = await this.store.list_after(after_seq, limit);
    return { items, next_after_seq: items.length > 0 ? items[items.length - 1].seq : after_seq, has_more: items.length === limit };
  }

  @Get('outbox/stats')
  @ApiOperation({ summary: 'Pending outbox events (delivery lag towards social_service)' })
  async stats(@Headers('x-internal-token') token?: string) {
    this.check_token(token);
    return this.store.stats();
  }

  private check_token(token: string | undefined): void {
    const expected = this.config.internal_api_token;
    if (expected && !same_secret(token ?? '', expected)) throw new UnauthorizedException('invalid internal token');
  }
}
