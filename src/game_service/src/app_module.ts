import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { arena_module } from './arena/arena_module.js';
import { attempts_module } from './attempts/attempts_module.js';
import { attempts_store_module } from './attempts/attempts_store_module.js';
import { auth_module } from './auth/auth_module.js';
import { challenges_module } from './challenges/challenges_module.js';
import { request_logging_middleware } from './common/request_logging_middleware.js';
import { load_app_config } from './config/app_config.js';
import { config_module } from './config/config_module.js';
import { build_database_options } from './database/database_options.js';
import { health_controller } from './health/health_controller.js';
import { knowledge_module } from './knowledge/knowledge_module.js';
import { leaderboard_module } from './leaderboard/leaderboard_module.js';
import { outbox_module } from './outbox/outbox_module.js';
import { replays_module } from './replays/replays_module.js';
import { users_module } from './users/users_module.js';

@Module({
  imports: [
    config_module,
    TypeOrmModule.forRootAsync({
      useFactory: () => {
        const config = load_app_config();
        return { ...build_database_options(config.game_db_url, config.run_migrations), retryAttempts: 10, retryDelay: 3000 };
      },
    }),
    knowledge_module,
    outbox_module,
    attempts_store_module,
    auth_module,
    challenges_module,
    attempts_module,
    leaderboard_module,
    replays_module,
    users_module,
    arena_module,
  ],
  controllers: [health_controller],
})
export class app_module implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(request_logging_middleware).forRoutes('*path');
  }
}
