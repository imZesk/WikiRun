import { ApiProperty } from '@nestjs/swagger';

export class error_response {
  @ApiProperty({ example: 401 })
  status_code: number;

  @ApiProperty({ example: 'unauthorized' })
  error: string;

  @ApiProperty({ example: 'Missing bearer token' })
  message: string;
}

export const service_statuses = ['up', 'down'] as const;

export class health_services {
  @ApiProperty({ enum: service_statuses })
  game_service: (typeof service_statuses)[number];

  @ApiProperty({ enum: service_statuses })
  knowledge_service: (typeof service_statuses)[number];

  @ApiProperty({ enum: service_statuses })
  social_service: (typeof service_statuses)[number];
}

export class health_response {
  @ApiProperty({ enum: ['ok', 'degraded'], description: 'ok when every downstream service is up' })
  status: 'ok' | 'degraded';

  @ApiProperty({ type: health_services })
  services: health_services;
}
