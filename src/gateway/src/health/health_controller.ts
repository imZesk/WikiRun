import { Controller, Get, Inject, Logger } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { public_route } from '../auth/public_route.js';
import { APP_CONFIG, type app_config } from '../common/app_config.js';
import { health_response } from '../dto/common_dtos.js';
import { rate_limit_bucket } from '../rate_limit/rate_limit_guard.js';

const HEALTH_TIMEOUT_MS = 3000;

@ApiTags('health')
@Controller('health')
export class health_controller {
  private readonly logger = new Logger('health_controller');

  constructor(@Inject(APP_CONFIG) private readonly config: app_config) {}

  /**
   * Aggregated health. Always answers 200 so orchestrators can tell "gateway alive" apart
   * from "downstream degraded"; the `status` field says which.
   */
  @Get()
  @public_route()
  @rate_limit_bucket('skip')
  @ApiOperation({ summary: 'Aggregated health of gateway, game_service, knowledge_service and social_service' })
  @ApiOkResponse({ type: health_response })
  async check(): Promise<health_response> {
    const [game_up, knowledge_up, social_up] = await Promise.all([
      this.probe('game_service', `${this.config.game_service_url}/health`),
      this.probe('knowledge_service', `${this.config.knowledge_service_url}/internal/health`),
      this.probe('social_service', `${this.config.social_service_url}/internal/health`),
    ]);
    return {
      status: game_up && knowledge_up && social_up ? 'ok' : 'degraded',
      services: {
        game_service: game_up ? 'up' : 'down',
        knowledge_service: knowledge_up ? 'up' : 'down',
        social_service: social_up ? 'up' : 'down',
      },
    };
  }

  private async probe(service_name: string, url: string): Promise<boolean> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
      await response.body?.cancel();
      return response.ok;
    } catch (error) {
      this.logger.warn({ event: 'health_probe_failed', service_name, reason: (error as Error).message });
      return false;
    }
  }
}
