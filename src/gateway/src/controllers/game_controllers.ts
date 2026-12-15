import { Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { optional_auth_route, public_route } from '../auth/public_route.js';
import {
  attempt_article_response,
  attempt_result,
  attempt_state,
  create_attempt_request,
  hint_response,
  history_response,
  leaderboard_response,
  replay_response,
  submit_move_request,
  theme_ids,
  theme_query,
  themes_response,
  today_all_response,
  today_challenge_response,
} from '../dto/game_dtos.js';
import { proxy_service, safe_segment } from '../proxy/proxy_service.js';
import { api_errors } from './api_errors.js';

const attempt_id_param = () => ApiParam({ name: 'attempt_id', format: 'uuid' });
const enc = safe_segment;

const theme_api_query = () => ApiQuery({ name: 'theme', required: false, enum: theme_ids, description: 'default general' });

@ApiTags('themes')
@Controller('themes')
export class themes_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get()
  @public_route()
  @ApiOperation({ summary: 'Theme catalog of the daily challenges', description: 'Public, static, in display order.' })
  @ApiOkResponse({ type: themes_response })
  @api_errors()
  async list(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/themes');
  }
}

@ApiTags('challenges')
@Controller('challenges')
export class challenges_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get('today')
  @public_route()
  @ApiBearerAuth()
  @theme_api_query()
  @ApiOperation({
    summary: "Today's shared daily challenge of a theme (UTC)",
    description:
      'Public. One daily per theme (default general), created lazily on the first request of the UTC day. ' +
      'With a valid token, `already_played` and `attempt_id` reflect the caller. 400 for an unknown theme.',
  })
  @ApiOkResponse({ type: today_challenge_response })
  @api_errors(400)
  async today(@Query() _query: theme_query, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/challenges/today');
  }

  @Get('today/all')
  @optional_auth_route()
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Today's five themed dailies (UTC), catalog order",
    description:
      "Public, token optional. Each item is the today challenge of one theme plus the caller's `my_status` / `my_attempt_id` " +
      '(null when anonymous or not played) and `finishers_count`. Missing dailies are created on the fly; a theme whose live ' +
      "generation fails falls back to that theme's pre-verified pairs.",
  })
  @ApiOkResponse({ type: today_all_response })
  @api_errors()
  async today_all(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/challenges/today/all', { optional_auth: true });
  }
}

@ApiTags('attempts')
@ApiBearerAuth()
@Controller('attempts')
export class attempts_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Post()
  @ApiOperation({
    summary: 'Start an attempt',
    description:
      "daily: the single ranked attempt of today's daily of `theme` (default general; one per theme, 409 if that theme was already played). " +
      'practice: new random verified race (of `theme`, if given), unranked, unlimited.',
  })
  @ApiCreatedResponse({ type: attempt_state })
  @api_errors(400, 401, [409, "Today's daily of this theme was already played"], [503, 'Wikipedia/knowledge_service unavailable'])
  async create(@Body() _body: create_attempt_request, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/attempts');
  }

  @Get(':attempt_id')
  @attempt_id_param()
  @ApiOperation({ summary: 'Attempt state (owner only, refresh-safe: timing is server-side)' })
  @ApiOkResponse({ type: attempt_state })
  @api_errors(401, 403, 404)
  async get_one(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/attempts/${enc(attempt_id)}`);
  }

  @Get(':attempt_id/article')
  @attempt_id_param()
  @ApiOperation({
    summary: 'Full current Wikipedia article (owner only)',
    description:
      'Sanitised HTML of the article the player is on, pinned to one revision per UTC date. ' +
      'Race-valid links carry class wr_link and data-wr_target. 410 once the attempt is finished.',
  })
  @ApiOkResponse({ type: attempt_article_response })
  @api_errors(401, 403, 404, 410, [503, 'Article not cached and Wikipedia unreachable'])
  async article(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/attempts/${enc(attempt_id)}/article`);
  }

  @Post(':attempt_id/moves')
  @attempt_id_param()
  @ApiOperation({
    summary: 'Click a link inside the current article',
    description:
      'Idempotent by request_id. 422 if to_title is not a race-valid link of the current article, ' +
      '409 on expected_version mismatch, 410 if the attempt is finished or expired, 503 if Wikipedia data is unavailable.',
  })
  @ApiOkResponse({ type: attempt_state })
  @api_errors(400, 401, 403, 404, [409, 'Version mismatch'], 410, [422, 'Link not in current article'], 503)
  async move(
    @Param('attempt_id') attempt_id: string,
    @Body() _body: submit_move_request,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.proxy.forward(req, res, `/attempts/${enc(attempt_id)}/moves`);
  }

  @Post(':attempt_id/abandon')
  @attempt_id_param()
  @ApiOperation({ summary: 'Give up the race (status becomes abandoned, score 0)' })
  @ApiOkResponse({ type: attempt_state })
  @api_errors(401, 403, 404, 410)
  async abandon(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/attempts/${enc(attempt_id)}/abandon`);
  }

  @Get(':attempt_id/result')
  @attempt_id_param()
  @ApiOperation({ summary: 'Final result with the player route and a short route found by WikiRun (only when finished)' })
  @ApiOkResponse({ type: attempt_result })
  @api_errors(401, 403, 404, [409, 'Attempt still active'])
  async result(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/attempts/${enc(attempt_id)}/result`);
  }

  @Post(':attempt_id/hint')
  @attempt_id_param()
  @ApiOperation({
    summary: 'Hint for the current position (practice mode only)',
    description: 'LLM-written when DEEPSEEK_API_KEY is configured on knowledge_service, deterministic heuristic otherwise.',
  })
  @ApiOkResponse({ type: hint_response })
  @api_errors(401, [403, 'Hints are only available in practice mode'], 404, 410)
  async hint(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/attempts/${enc(attempt_id)}/hint`);
  }
}

@ApiTags('replays')
@Controller('replays')
export class replays_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get(':attempt_id')
  @optional_auth_route()
  @ApiBearerAuth()
  @attempt_id_param()
  @ApiOperation({
    summary: 'Replay of a finished attempt (public, token optional)',
    description:
      'Every click of a finished attempt (won, lost, expired or abandoned) with its offset from the start, the player and the short route. ' +
      "Spoiler rule (per theme): a daily attempt of today's challenge of theme T (UTC) is visible only to its owner and to logged-in players " +
      "who already finished their own today's daily of theme T (403 otherwise). Practice races and past dailies are public. 404 while the attempt is still active. " +
      'An invalid or expired token is treated as anonymous; the token is only forwarded once verified here.',
  })
  @ApiOkResponse({ type: replay_response })
  @api_errors(400, [403, "Finish today's daily to watch today's replays"], [404, 'Unknown attempt or still active'])
  async get_one(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/replays/${enc(attempt_id)}`, { optional_auth: true });
  }

  @Get(':attempt_id/article')
  @optional_auth_route()
  @ApiBearerAuth()
  @attempt_id_param()
  @ApiQuery({ name: 'title', required: true, description: 'The start or any clicked title of the replayed route', example: 'Germany' })
  @ApiOperation({
    summary: 'Pinned article of one step of a replay (public, token optional)',
    description:
      'Same shape and sanitiser as the race article (GET /attempts/{attempt_id}/article), pinned to the revision of the race date. ' +
      '404 if the title is not part of the replayed route. Same spoiler rule as GET /replays/{attempt_id}.',
  })
  @ApiOkResponse({ type: attempt_article_response })
  @api_errors(400, 403, [404, 'Title not in the replayed route'], [503, 'Article not cached and Wikipedia unreachable'])
  async article(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/replays/${enc(attempt_id)}/article`, { optional_auth: true });
  }
}

@ApiTags('leaderboard')
@Controller('leaderboard')
export class leaderboard_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get()
  @public_route()
  @ApiQuery({ name: 'challenge_id', required: false, description: "Defaults to today's daily challenge of `theme`" })
  @theme_api_query()
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiOperation({ summary: 'Daily leaderboard of a theme (finished daily attempts; score desc, elapsed asc, finished_at asc)' })
  @ApiOkResponse({ type: leaderboard_response })
  @api_errors(400, 404)
  async list(@Query() _query: theme_query, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/leaderboard');
  }
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class users_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get('me/attempts')
  @ApiOperation({ summary: "The current user's attempt history" })
  @ApiOkResponse({ type: history_response })
  @api_errors(401)
  async my_attempts(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/users/me/attempts');
  }
}
