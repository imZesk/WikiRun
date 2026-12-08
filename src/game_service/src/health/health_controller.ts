import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { attempts_store } from '../attempts/attempts_store.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';

@ApiTags('health')
@Controller('health')
export class health_controller {
  constructor(
    private readonly store: attempts_store,
    private readonly knowledge: knowledge_client,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Liveness/readiness: 200 when the database is reachable (knowledge_service reported, not required)' })
  async health(@Res({ passthrough: true }) res: Response) {
    const [database, knowledge] = await Promise.all([
      this.store.ping().then(() => 'up' as const, () => 'down' as const),
      this.knowledge.health().then(() => 'up' as const, () => 'down' as const),
    ]);
    const status = database === 'up' ? (knowledge === 'up' ? 'ok' : 'degraded') : 'down';
    if (database !== 'up') res.status(503);
    return { status, service: 'game_service', checks: { database, knowledge_service: knowledge } };
  }
}
