import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { optional_auth_route, public_route } from '../auth/public_route.js';
import {
  arena_history_query,
  arena_history_response,
  arena_leaderboard_query,
  arena_leaderboard_response,
  arena_match_state,
  arena_profile,
  arena_queue_request,
  arena_queue_state,
  arena_replay,
} from '../dto/arena_dtos.js';
import { proxy_service, safe_segment } from '../proxy/proxy_service.js';
import { api_errors } from './api_errors.js';

const match_id_param = () => ApiParam({ name: 'match_id', format: 'uuid' });

/**
 * Public /api/arena/* -> game_service /arena/*. Same JWT pre-check and per-client budget (RATE_LIMIT_PER_MINUTE,
 * default 600/min) as the other game routes: a live match polls its state once a second (60/min) and the queue
 * every 2 s (30/min), well inside the budget next to the article and move calls of the race itself.
 */
@ApiTags('arena')
@ApiBearerAuth()
@Controller('arena')
export class arena_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Post('queue')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Join the ranked queue',
    description:
      'theme optional (null = any). Pairing is by rating within a window of 150 + 25 points per second waited. ' +
      'Already in an unfinished match: status matched with its match_id instead of queueing.',
  })
  @ApiOkResponse({ type: arena_queue_state })
  @api_errors(400, 401, 503)
  async join(@Body() _body: arena_queue_request, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/arena/queue');
  }

  @Get('queue')
  @ApiOperation({ summary: 'Queue state (poll every 2 s; also runs pairing)', description: 'bot_offer turns true after 20 s in the queue.' })
  @ApiOkResponse({ type: arena_queue_state })
  @api_errors(401)
  async poll(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/arena/queue');
  }

  @Delete('queue')
  @HttpCode(204)
  @ApiOperation({ summary: 'Leave the queue' })
  @ApiNoContentResponse()
  @api_errors(401)
  async leave(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/arena/queue');
  }

  @Post('queue/bot')
  @ApiOperation({
    summary: 'Play WikiBot now',
    description:
      'Leaves the queue and starts a match against WikiBot, an AI (DeepSeek choosing links, algorithmic fallback) that is always labelled as such. ' +
      'Counts for ranked at half rating weight; after 20 rated WikiBot matches in a UTC day the next ones are unrated (rated false, delta 0). ' +
      'Once placed, a WikiBot win never lifts the display rating to 1600 (Good article) or above. Already in a match (or with a creation ' +
      'in flight): returns that match, never a second one.',
  })
  @ApiCreatedResponse({ type: arena_match_state })
  @api_errors(400, 401, 503)
  async bot(@Body() _body: arena_queue_request, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/arena/queue/bot');
  }

  @Get('matches/:match_id')
  @match_id_param()
  @ApiOperation({
    summary: 'Match state (participants only)',
    description:
      'Poll every 1 s while live; each poll is the heartbeat (30 s without one while live = forfeit). Opponent: clicks and proximity only, ' +
      'routes appear in result once finished. Race with my_attempt_id on the regular /attempts endpoints (moves are rejected during the countdown).',
  })
  @ApiOkResponse({ type: arena_match_state })
  @api_errors(400, 401, [404, 'Unknown match or not a participant'])
  async match(@Param('match_id') match_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/arena/matches/${safe_segment(match_id)}`);
  }

  @Post('matches/:match_id/forfeit')
  @HttpCode(200)
  @match_id_param()
  @ApiOperation({
    summary: 'Forfeit the match (a loss)',
    description: "During the countdown or before anybody clicked it is a no contest instead: reason 'cancelled', draw, delta 0, rated false.",
  })
  @ApiOkResponse({ type: arena_match_state })
  @api_errors(400, 401, 404)
  async forfeit(@Param('match_id') match_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/arena/matches/${safe_segment(match_id)}/forfeit`);
  }

  @Get('matches/:match_id/replay')
  @optional_auth_route()
  @match_id_param()
  @ApiOperation({
    summary: 'Side-by-side replay (public, token optional): both routes with offsets from starts_at, WikiBot reasons',
    description: 'Finished matches only, like the public history. A token is accepted but not needed.',
  })
  @ApiOkResponse({ type: arena_replay })
  @api_errors(400, 404, [409, 'Match still being played'])
  async replay(@Param('match_id') match_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/arena/matches/${safe_segment(match_id)}/replay`, { optional_auth: true });
  }

  @Get('me')
  @ApiOperation({ summary: 'My rank card (rating is hidden; display_rating = rating - 2*rd)' })
  @ApiOkResponse({ type: arena_profile })
  @api_errors(401)
  async me(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/arena/me');
  }

  @Get('players/:nickname')
  @public_route()
  @ApiParam({ name: 'nickname', example: 'marco' })
  @ApiOperation({ summary: "A player's rank card (public)" })
  @ApiOkResponse({ type: arena_profile })
  @api_errors(404)
  async player(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/arena/players/${safe_segment(nickname)}`);
  }

  @Get('leaderboard')
  @public_route()
  @ApiOperation({ summary: 'Ranked leaderboard (public): placed players by display rating' })
  @ApiOkResponse({ type: arena_leaderboard_response })
  @api_errors(400)
  async leaderboard(@Query() _query: arena_leaderboard_query, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/arena/leaderboard');
  }

  @Get('history')
  @optional_auth_route()
  @ApiOperation({ summary: 'Finished matches of a player (public; without nickname the caller’s own, which needs a token)' })
  @ApiOkResponse({ type: arena_history_response })
  @api_errors(400, 404)
  async history(@Query() _query: arena_history_query, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/arena/history', { optional_auth: true });
  }
}
