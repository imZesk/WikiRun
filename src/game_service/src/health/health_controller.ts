import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { DataSource } from 'typeorm';

@ApiTags('health')
@Controller('health')
export class health_controller {
  constructor(private readonly data_source: DataSource) {}

  @Get()
  @ApiOperation({ summary: 'Liveness/readiness: 200 when the database is reachable' })
  async health(@Res({ passthrough: true }) res: Response) {
    const database = await this.data_source.query('SELECT 1').then(() => 'up' as const, () => 'down' as const);
    if (database !== 'up') res.status(503);
    return { status: database === 'up' ? 'ok' : 'down', service: 'game_service', checks: { database } };
  }
}
