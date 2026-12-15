import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { THEMES } from './themes.js';

@ApiTags('themes')
@Controller('themes')
export class themes_controller {
  @Get()
  @ApiOperation({ summary: 'Theme catalog of the daily challenges (static, display order)' })
  list() {
    return { items: THEMES.map(({ theme, label, description }) => ({ theme, label, description })) };
  }
}
