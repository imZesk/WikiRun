import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { THEME_IDS } from '../themes/themes.js';

export class arena_queue_dto {
  @ApiPropertyOptional({ enum: THEME_IDS, nullable: true, description: 'null or absent = any theme' })
  @IsOptional()
  @IsIn(THEME_IDS, { message: `theme must be one of: ${THEME_IDS.join(', ')}` })
  theme?: string | null;
}

export class arena_leaderboard_query_dto {
  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class arena_history_query_dto {
  @ApiPropertyOptional({ description: "player nickname; defaults to the caller's own history when a token is sent" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9_]+$/, { message: 'nickname must be letters, digits or underscores' })
  nickname?: string;

  @ApiPropertyOptional({ default: 20, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
