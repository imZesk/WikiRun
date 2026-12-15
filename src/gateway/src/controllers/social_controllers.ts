import { applyDecorators, Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { optional_auth_route, public_route } from '../auth/public_route.js';
import { APP_CONFIG, type app_config } from '../common/app_config.js';
import { read_multipart_body } from '../common/raw_body.js';
import {
  achievements_catalog_response,
  activity_response,
  claim_mission_response,
  delete_media_response,
  follow_list_response,
  follow_response,
  geo_countries_response,
  geo_regions_response,
  heatmap_response,
  leaderboard_social_response,
  medals_catalog_response,
  missions_response,
  player_achievements_response,
  players_query,
  players_response,
  public_attempts_response,
  public_profile_response,
  rewards_response,
  today_finishers_response,
  update_profile_request,
  upload_request,
  upload_response,
} from '../dto/social_dtos.js';
import { theme_ids, theme_query } from '../dto/game_dtos.js';
import { proxy_service, safe_segment } from '../proxy/proxy_service.js';
import { rate_limit_bucket } from '../rate_limit/rate_limit_guard.js';
import { api_errors } from './api_errors.js';

// Public /api/<path> -> social_service /internal/<path> (see src/social_service/README.md).
const SOCIAL = { upstream: 'social_service' } as const;
const nickname_param = () => ApiParam({ name: 'nickname', example: 'marco' });
const page_queries = () =>
  applyDecorators(
    ApiQuery({ name: 'page', required: false, type: Number, example: 1 }),
    ApiQuery({ name: 'page_size', required: false, type: Number, example: 20 }),
  );
const limit_query = () => ApiQuery({ name: 'limit', required: false, type: Number, example: 50 });

@ApiTags('profiles')
@ApiBearerAuth()
@Controller('profiles')
export class profiles_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get(':nickname')
  @optional_auth_route()
  @nickname_param()
  @ApiOperation({
    summary: 'Public profile',
    description: 'Public. With a valid token, is_following / is_friend / is_self are filled for the caller.',
  })
  @ApiOkResponse({ type: public_profile_response })
  @api_errors(404)
  async profile(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/profiles/${safe_segment(nickname)}`, SOCIAL);
  }

  @Get(':nickname/achievements')
  @optional_auth_route()
  @nickname_param()
  @ApiOperation({ summary: "A player's achievements, locked and unlocked, with progress" })
  @ApiOkResponse({ type: player_achievements_response })
  @api_errors(404)
  async achievements(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/profiles/${safe_segment(nickname)}/achievements`, SOCIAL);
  }

  @Get(':nickname/activity')
  @optional_auth_route()
  @nickname_param()
  @limit_query()
  @ApiQuery({ name: 'before', required: false, type: Number, description: 'activity_id cursor (next_before)' })
  @ApiOperation({ summary: "A player's activity (won_daily, new_streak_record, achievement_unlocked, level_up, followed)" })
  @ApiOkResponse({ type: activity_response })
  @api_errors(404)
  async activity(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/profiles/${safe_segment(nickname)}/activity`, SOCIAL);
  }

  @Get(':nickname/heatmap')
  @optional_auth_route()
  @nickname_param()
  @ApiOperation({ summary: 'Daily completions over the last 365 UTC days (contribution-style heatmap) and streaks' })
  @ApiOkResponse({ type: heatmap_response })
  @api_errors(404)
  async heatmap(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/profiles/${safe_segment(nickname)}/heatmap`, SOCIAL);
  }

  @Get(':nickname/followers')
  @optional_auth_route()
  @nickname_param()
  @page_queries()
  @ApiOperation({ summary: 'Players following this player' })
  @ApiOkResponse({ type: follow_list_response })
  @api_errors(404)
  async followers(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/profiles/${safe_segment(nickname)}/followers`, SOCIAL);
  }

  @Get(':nickname/following')
  @optional_auth_route()
  @nickname_param()
  @page_queries()
  @ApiOperation({ summary: 'Players this player follows' })
  @ApiOkResponse({ type: follow_list_response })
  @api_errors(404)
  async following(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/profiles/${safe_segment(nickname)}/following`, SOCIAL);
  }

  @Get(':nickname/attempts')
  @optional_auth_route()
  @nickname_param()
  @limit_query()
  @ApiOperation({
    summary: 'Recent public race results',
    description: "Routes of today's daily stay hidden (route_titles null) until the UTC day is over.",
  })
  @ApiOkResponse({ type: public_attempts_response })
  @api_errors(404)
  async attempts(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/profiles/${safe_segment(nickname)}/attempts`, SOCIAL);
  }
}

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class me_controller {
  constructor(
    private readonly proxy: proxy_service,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {}

  @Get('profile')
  @ApiOperation({ summary: 'My editable profile' })
  @ApiOkResponse({ type: public_profile_response })
  @api_errors(401)
  async get_profile(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/me/profile', SOCIAL);
  }

  @Patch('profile')
  @ApiOperation({
    summary: 'Customise my profile',
    description:
      'Every field optional. region_code is required iff country_code is ES (one of the 19 ES-xx codes) and must be null otherwise. ' +
      'showcase_medals: up to 6 medal ids I own.',
  })
  @ApiOkResponse({ type: public_profile_response })
  @api_errors(400, 401, [422, 'Invalid value (accent colour, country/region, medal not owned)'])
  async patch_profile(@Body() _body: update_profile_request, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/me/profile', SOCIAL);
  }

  @Post('avatar')
  @HttpCode(200)
  @rate_limit_bucket('upload')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: upload_request })
  @ApiOperation({
    summary: 'Upload my avatar',
    description: 'Multipart field "file": jpeg/png/webp/gif (first frame), at most 3 MB. Re-encoded to a 256x256 centre-cropped webp, EXIF stripped.',
  })
  @ApiOkResponse({ type: upload_response })
  @api_errors(401, [413, 'File larger than 3 MB'], [415, 'Not multipart/form-data or not a supported image'], 422)
  async upload_avatar(@Req() req: Request, @Res() res: Response): Promise<void> {
    const raw_body = await read_multipart_body(req, this.config.upload_max_bytes);
    await this.proxy.forward(req, res, '/internal/me/avatar', { ...SOCIAL, raw_body });
  }

  @Post('banner')
  @HttpCode(200)
  @rate_limit_bucket('upload')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: upload_request })
  @ApiOperation({
    summary: 'Upload my profile banner',
    description: 'Multipart field "file": jpeg/png/webp/gif (first frame), at most 3 MB. Re-encoded to a 1500x500 webp, EXIF stripped.',
  })
  @ApiOkResponse({ type: upload_response })
  @api_errors(401, [413, 'File larger than 3 MB'], [415, 'Not multipart/form-data or not a supported image'], 422)
  async upload_banner(@Req() req: Request, @Res() res: Response): Promise<void> {
    const raw_body = await read_multipart_body(req, this.config.upload_max_bytes);
    await this.proxy.forward(req, res, '/internal/me/banner', { ...SOCIAL, raw_body });
  }

  @Delete('avatar')
  @ApiOperation({ summary: 'Remove my avatar' })
  @ApiOkResponse({ type: delete_media_response })
  @api_errors(401)
  async delete_avatar(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/me/avatar', SOCIAL);
  }

  @Delete('banner')
  @ApiOperation({ summary: 'Remove my banner' })
  @ApiOkResponse({ type: delete_media_response })
  @api_errors(401)
  async delete_banner(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/me/banner', SOCIAL);
  }

  @Get('missions')
  @ApiOperation({ summary: "Today's 3 daily missions and this week's mission, with my progress" })
  @ApiOkResponse({ type: missions_response })
  @api_errors(401)
  async missions(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/me/missions', SOCIAL);
  }

  @Post('missions/:mission_id/claim')
  @HttpCode(200)
  @ApiParam({ name: 'mission_id', example: 'finish_daily' })
  @ApiOperation({ summary: 'Claim the XP of a completed mission' })
  @ApiOkResponse({ type: claim_mission_response })
  @api_errors(401, 404, [409, 'Mission not completed yet or already claimed'])
  async claim(@Param('mission_id') mission_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/me/missions/${safe_segment(mission_id)}/claim`, SOCIAL);
  }

  @Get('rewards/:attempt_id')
  @ApiParam({ name: 'attempt_id', format: 'uuid' })
  @ApiOperation({
    summary: 'What one finished race earned me (XP, achievements unlocked, mission progress, level up)',
    description: 'Shown by the result screen. 404 until social_service has processed the attempt_finished event (retry shortly).',
  })
  @ApiOkResponse({ type: rewards_response })
  @api_errors(401, 404)
  async rewards(@Param('attempt_id') attempt_id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/me/rewards/${safe_segment(attempt_id)}`, SOCIAL);
  }
}

@ApiTags('catalog')
@Controller()
export class catalog_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get('achievements')
  @public_route()
  @ApiOperation({ summary: 'Achievements catalog (~20, bronze/silver/gold)' })
  @ApiOkResponse({ type: achievements_catalog_response })
  @api_errors()
  async achievements(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/achievements', SOCIAL);
  }

  @Get('medals/catalog')
  @public_route()
  @ApiOperation({ summary: 'Medal catalog (verified, level, streak flames, achievement medals; flags via /api/geo)' })
  @ApiOkResponse({ type: medals_catalog_response })
  @api_errors()
  async medals(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/medals/catalog', SOCIAL);
  }

  @Get('geo/countries')
  @public_route()
  @ApiOperation({ summary: 'All ISO 3166-1 countries with English and Spanish names and flag URL' })
  @ApiOkResponse({ type: geo_countries_response })
  @api_errors()
  async countries(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/geo/countries', SOCIAL);
  }

  @Get('geo/regions')
  @public_route()
  @ApiQuery({ name: 'country_code', required: true, example: 'ES' })
  @ApiOperation({ summary: 'Regions of a country (ES: 17 autonomous communities + Ceuta and Melilla, with flags)' })
  @ApiOkResponse({ type: geo_regions_response })
  @api_errors(400)
  async regions(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/geo/regions', SOCIAL);
  }
}

@ApiTags('social')
@ApiBearerAuth()
@Controller()
export class social_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Post('follows/:nickname')
  @HttpCode(200)
  @nickname_param()
  @ApiOperation({ summary: 'Follow a player (friends = mutual follows)' })
  @ApiOkResponse({ type: follow_response })
  @api_errors(401, 404, [409, 'Cannot follow yourself'])
  async follow(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/follows/${safe_segment(nickname)}`, SOCIAL);
  }

  @Delete('follows/:nickname')
  @nickname_param()
  @ApiOperation({ summary: 'Unfollow a player' })
  @ApiOkResponse({ type: follow_response })
  @api_errors(401, 404)
  async unfollow(@Param('nickname') nickname: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, `/internal/follows/${safe_segment(nickname)}`, SOCIAL);
  }

  @Get('feed')
  @limit_query()
  @ApiQuery({ name: 'before', required: false, type: Number })
  @ApiOperation({ summary: 'Activity of the players I follow, plus my own' })
  @ApiOkResponse({ type: activity_response })
  @api_errors(401)
  async feed(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/feed', SOCIAL);
  }

  @Get('players')
  @optional_auth_route()
  @ApiOperation({ summary: 'Player directory (search by nickname/display name, filter by country, sort by xp | streak | recent)' })
  @ApiOkResponse({ type: players_response })
  @api_errors(400)
  async players(@Query() _query: players_query, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/players', SOCIAL);
  }
}

@ApiTags('leaderboards')
@Controller('leaderboards')
export class leaderboards_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get('streaks')
  @public_route()
  @ApiQuery({ name: 'order', required: false, enum: ['current', 'longest'] })
  @limit_query()
  @ApiOperation({ summary: 'Daily streak leaderboard (current or longest)' })
  @ApiOkResponse({ type: leaderboard_social_response })
  @api_errors(400)
  async streaks(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/leaderboards/streaks', SOCIAL);
  }

  @Get('xp')
  @public_route()
  @limit_query()
  @ApiOperation({ summary: 'XP leaderboard' })
  @ApiOkResponse({ type: leaderboard_social_response })
  @api_errors(400)
  async xp(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/leaderboards/xp', SOCIAL);
  }

  @Get('wins')
  @public_route()
  @limit_query()
  @ApiOperation({ summary: 'Wins leaderboard (daily + practice wins)' })
  @ApiOkResponse({ type: leaderboard_social_response })
  @api_errors(400)
  async wins(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/leaderboards/wins', SOCIAL);
  }

  @Get('today_finishers')
  @public_route()
  @ApiQuery({ name: 'utc_date', required: false, example: '2026-12-02' })
  @ApiQuery({ name: 'theme', required: false, enum: theme_ids, description: 'default general' })
  @limit_query()
  @ApiOperation({ summary: "Everyone who completed today's daily of a theme, in finishing order, with their streak (never routes)" })
  @ApiOkResponse({ type: today_finishers_response })
  @api_errors(400)
  async today_finishers(@Query() _query: theme_query, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/internal/leaderboards/today_finishers', SOCIAL);
  }
}
