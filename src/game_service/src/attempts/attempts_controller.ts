import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { auth_user } from '../auth/auth_types.js';
import { current_user, jwt_auth_guard } from '../auth/jwt_auth_guard.js';
import { attempts_service } from './attempts_service.js';
import { create_attempt_dto, submit_move_dto } from './dto/attempt_dtos.js';

@ApiTags('attempts')
@ApiBearerAuth()
@UseGuards(jwt_auth_guard)
@Controller('attempts')
export class attempts_controller {
  constructor(private readonly attempts: attempts_service) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Start a race (daily: one ranked attempt per account and theme; practice: random verified race, unranked, optionally themed)' })
  @ApiResponse({ status: 409, description: "today's daily of that theme already played" })
  create(@current_user() user: auth_user, @Body() body: create_attempt_dto) {
    return this.attempts.create_attempt(user, body.mode, body.theme ?? 'general');
  }

  @Get(':attempt_id')
  @ApiOperation({ summary: 'Current attempt state (refresh-safe; timing is server-side)' })
  get_state(@current_user() user: auth_user, @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string) {
    return this.attempts.get_attempt_state(user, attempt_id);
  }

  @Get(':attempt_id/article')
  @ApiOperation({ summary: 'Full sanitised HTML of the current Wikipedia article (pinned revision for the race date)' })
  @ApiResponse({ status: 410, description: 'attempt finished' })
  @ApiResponse({ status: 503, description: 'Wikipedia/knowledge_service unavailable and article not cached' })
  article(@current_user() user: auth_user, @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string) {
    return this.attempts.get_current_article(user, attempt_id);
  }

  @Post(':attempt_id/moves')
  @HttpCode(200)
  @ApiOperation({ summary: 'Click a link inside the current article. Idempotent by request_id; optimistic by expected_version.' })
  @ApiResponse({ status: 409, description: 'version mismatch' })
  @ApiResponse({ status: 410, description: 'attempt expired or finished' })
  @ApiResponse({ status: 422, description: 'the title is not a race-valid link of the current article' })
  @ApiResponse({ status: 503, description: 'knowledge_service unavailable (nothing was applied)' })
  submit_move(@current_user() user: auth_user, @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string, @Body() body: submit_move_dto) {
    return this.attempts.submit_move(user, attempt_id, body);
  }

  @Post(':attempt_id/abandon')
  @HttpCode(200)
  @ApiOperation({ summary: 'Give up the race (status abandoned, score 0)' })
  @ApiResponse({ status: 410, description: 'attempt already finished' })
  abandon(@current_user() user: auth_user, @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string) {
    return this.attempts.abandon(user, attempt_id);
  }

  @Get(':attempt_id/result')
  @ApiOperation({ summary: 'Final result with the player route and the short route found by WikiRun (only when finished)' })
  @ApiResponse({ status: 409, description: 'attempt still active' })
  result(@current_user() user: auth_user, @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string) {
    return this.attempts.get_result(user, attempt_id);
  }

  @Post(':attempt_id/hint')
  @HttpCode(200)
  @ApiOperation({ summary: 'Spoiler-light hint for the current article (practice races only)' })
  @ApiResponse({ status: 403, description: 'daily races cannot use hints' })
  hint(@current_user() user: auth_user, @Param('attempt_id', new ParseUUIDPipe()) attempt_id: string) {
    return this.attempts.get_hint(user, attempt_id);
  }
}
