import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { jwt_precheck_guard } from './auth/jwt_precheck_guard.js';
import { APP_CONFIG, load_app_config } from './common/app_config.js';
import { http_error_filter } from './common/http_error_filter.js';
import { request_id_middleware } from './common/request_id_middleware.js';
import { arena_controller } from './controllers/arena_controller.js';
import { auth_controller } from './controllers/auth_controller.js';
import {
  attempts_controller,
  challenges_controller,
  leaderboard_controller,
  replays_controller,
  themes_controller,
  users_controller,
} from './controllers/game_controllers.js';
import { media_controller } from './controllers/media_controller.js';
import {
  catalog_controller,
  leaderboards_controller,
  me_controller,
  profiles_controller,
  social_controller,
} from './controllers/social_controllers.js';
import { health_controller } from './health/health_controller.js';
import { proxy_service } from './proxy/proxy_service.js';
import { rate_limit_guard } from './rate_limit/rate_limit_guard.js';

@Module({
  imports: [JwtModule.register({})],
  controllers: [
    auth_controller,
    themes_controller,
    challenges_controller,
    attempts_controller,
    leaderboard_controller,
    replays_controller,
    users_controller,
    arena_controller,
    profiles_controller,
    me_controller,
    catalog_controller,
    social_controller,
    leaderboards_controller,
    media_controller,
    health_controller,
  ],
  providers: [
    { provide: APP_CONFIG, useFactory: load_app_config },
    proxy_service,
    // order matters: rate limit first (cheap), then JWT pre-check
    { provide: APP_GUARD, useClass: rate_limit_guard },
    { provide: APP_GUARD, useClass: jwt_precheck_guard },
    { provide: APP_FILTER, useClass: http_error_filter },
  ],
})
export class app_module implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(request_id_middleware).forRoutes('*path');
  }
}
