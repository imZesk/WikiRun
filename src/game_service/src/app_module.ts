import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { request_logging_middleware } from './common/request_logging_middleware.js';
import { load_app_config } from './config/app_config.js';
import { config_module } from './config/config_module.js';
import { build_database_options } from './database/database_options.js';
import { health_controller } from './health/health_controller.js';

@Module({
  imports: [
    config_module,
    TypeOrmModule.forRootAsync({
      useFactory: () => {
        const config = load_app_config();
        return { ...build_database_options(config.game_db_url, config.run_migrations), retryAttempts: 10, retryDelay: 3000 };
      },
    }),
  ],
  controllers: [health_controller],
})
export class app_module implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(request_logging_middleware).forRoutes('*path');
  }
}
