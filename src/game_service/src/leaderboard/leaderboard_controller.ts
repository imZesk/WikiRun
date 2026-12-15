import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { DEFAULT_THEME, THEME_IDS } from '../themes/themes.js';
import { leaderboard_service } from './leaderboard_service.js';

export class leaderboard_query_dto {
  @ApiPropertyOptional({ description: "defaults to today's daily challenge" })
  @IsOptional()
  @IsUUID()
  challenge_id?: string;

  @ApiPropertyOptional({ enum: THEME_IDS, default: DEFAULT_THEME, description: "today's daily of this theme (ignored with challenge_id)" })
  @IsOptional()
  @IsIn(THEME_IDS, { message: `theme must be one of: ${THEME_IDS.join(', ')}` })
  theme?: string;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

@ApiTags('leaderboard')
@Controller('leaderboard')
export class leaderboard_controller {
  constructor(private readonly leaderboard: leaderboard_service) {}

  @Get()
  @ApiOperation({ summary: 'Ranked finished daily attempts (score desc, elapsed asc, finished_at asc)' })
  get(@Query() query: leaderboard_query_dto) {
    return this.leaderboard.get_leaderboard(query.challenge_id, query.limit ?? 20, query.theme ?? DEFAULT_THEME);
  }
}
