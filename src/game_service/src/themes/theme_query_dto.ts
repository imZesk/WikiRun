import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { DEFAULT_THEME, THEME_IDS } from './themes.js';

export class theme_query_dto {
  @ApiPropertyOptional({ enum: THEME_IDS, default: DEFAULT_THEME })
  @IsOptional()
  @IsIn(THEME_IDS, { message: `theme must be one of: ${THEME_IDS.join(', ')}` })
  theme?: string;
}
