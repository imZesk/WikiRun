import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { auth_user } from '../auth/auth_types.js';
import { current_user, jwt_auth_guard, optional_jwt_auth_guard } from '../auth/jwt_auth_guard.js';
import { arena_history_query_dto, arena_leaderboard_query_dto, arena_queue_dto } from './arena_dtos.js';
import { arena_service } from './arena_service.js';

@ApiTags('arena')
@ApiBearerAuth()
@Controller('arena')
export class arena_controller {
  constructor(private readonly arena: arena_service) {}

  @Post('queue')
  @HttpCode(200)
  @UseGuards(jwt_auth_guard)
  @ApiOperation({ summary: 'Join the ranked queue (theme optional). Already in a match: status matched with its match_id.' })
  join(@current_user() user: auth_user, @Body() body: arena_queue_dto) {
    return this.arena.join_queue(user, body.theme ?? null);
  }

  @Get('queue')
  @UseGuards(jwt_auth_guard)
  @ApiOperation({ summary: 'Queue state (poll every 2 s; also runs pairing). bot_offer after 20 s.' })
  poll(@current_user() user: auth_user) {
    return this.arena.poll_queue(user);
  }

  @Delete('queue')
  @HttpCode(204)
  @UseGuards(jwt_auth_guard)
  @ApiOperation({ summary: 'Leave the queue' })
  async leave(@current_user() user: auth_user): Promise<void> {
    await this.arena.leave_queue(user);
  }

  @Post('queue/bot')
  @HttpCode(201)
  @UseGuards(jwt_auth_guard)
  @ApiOperation({ summary: 'Leave the queue and start a match against WikiBot (AI, half rating weight)' })
  bot(@current_user() user: auth_user, @Body() body: arena_queue_dto) {
    return this.arena.start_bot_match(user, body.theme ?? null);
  }

  @Get('me')
  @UseGuards(jwt_auth_guard)
  @ApiOperation({ summary: 'My arena rank card' })
  me(@current_user() user: auth_user) {
    return this.arena.my_profile(user);
  }

  @Get('players/:nickname')
  @ApiOperation({ summary: 'Public arena rank card of a player' })
  @ApiResponse({ status: 404, description: 'unknown player' })
  player(@Param('nickname') nickname: string) {
    return this.arena.public_profile(nickname);
  }

  @Get('leaderboard')
  @ApiOperation({ summary: 'Placed players by display rating' })
  leaderboard(@Query() query: arena_leaderboard_query_dto) {
    return this.arena.leaderboard(query.limit ?? 50);
  }

  @Get('history')
  @UseGuards(optional_jwt_auth_guard)
  @ApiOperation({ summary: "Finished matches of a player (nickname, or the caller's own)" })
  history(@current_user() user: auth_user | undefined, @Query() query: arena_history_query_dto) {
    return this.arena.history(user, query.nickname, query.limit ?? 20);
  }

  @Get('matches/:match_id')
  @UseGuards(jwt_auth_guard)
  @ApiOperation({ summary: 'Match state for a participant (poll every 1 s while live; counts as heartbeat)' })
  @ApiResponse({ status: 404, description: 'unknown match or not a participant' })
  match(@current_user() user: auth_user, @Param('match_id', new ParseUUIDPipe()) match_id: string) {
    return this.arena.get_match(user, match_id);
  }

  @Post('matches/:match_id/forfeit')
  @HttpCode(200)
  @UseGuards(jwt_auth_guard)
  @ApiOperation({ summary: 'Give up the match (a loss; during the countdown or before anybody clicked: no contest, unrated)' })
  forfeit(@current_user() user: auth_user, @Param('match_id', new ParseUUIDPipe()) match_id: string) {
    return this.arena.forfeit(user, match_id);
  }

  @Get('matches/:match_id/replay')
  @ApiOperation({ summary: 'Both routes with timestamps (and WikiBot reasons), only once finished. Public, like the history.' })
  @ApiResponse({ status: 409, description: 'match still being played' })
  replay(@Param('match_id', new ParseUUIDPipe()) match_id: string) {
    return this.arena.get_replay(match_id);
  }
}
