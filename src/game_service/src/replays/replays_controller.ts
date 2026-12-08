import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { auth_user } from '../auth/auth_types.js';
import { current_user, optional_jwt_auth_guard } from '../auth/jwt_auth_guard.js';
import { replay_article_query_dto } from './replay_dtos.js';
import { replays_service } from './replays_service.js';

@ApiTags('replays')
@ApiBearerAuth()
@UseGuards(optional_jwt_auth_guard)
@Controller('replays')
export class replays_controller {
  constructor(private readonly replays: replays_service) {}

  @Get(':attempt_id')
  @ApiOperation({ summary: 'Replay of a finished attempt: every click with its offset from the start (public; token optional)' })
  @ApiResponse({ status: 403, description: "today's daily: only the owner and players who finished their own daily today" })
  @ApiResponse({ status: 404, description: 'unknown attempt, or still active' })
  get(@current_user() user: auth_user | undefined, @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string) {
    return this.replays.get_replay(user, attempt_id);
  }

  @Get(':attempt_id/article')
  @ApiOperation({ summary: 'Pinned sanitised article of one title of the replayed route (same shape as the race article)' })
  @ApiResponse({ status: 403, description: 'spoiler rule (see GET /replays/:attempt_id)' })
  @ApiResponse({ status: 404, description: 'title is not part of the replayed route' })
  @ApiResponse({ status: 503, description: 'Wikipedia/knowledge_service unavailable and article not cached' })
  article(
    @current_user() user: auth_user | undefined,
    @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string,
    @Query() query: replay_article_query_dto,
  ) {
    return this.replays.get_replay_article(user, attempt_id, query.title);
  }
}
