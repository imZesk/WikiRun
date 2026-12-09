import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { app_module } from './app_module.js';
import { configure_app, DOCS_PATH } from './bootstrap_app.js';
import { load_app_config } from './common/app_config.js';

async function bootstrap(): Promise<void> {
  const config = load_app_config();
  const app = await NestFactory.create<NestExpressApplication>(app_module, {
    logger: new ConsoleLogger({ json: process.env.LOG_FORMAT !== 'pretty', context: 'gateway' }),
    bodyParser: false,
  });
  configure_app(app);
  app.enableShutdownHooks();
  await app.listen(config.port, '::');

  const logger = new Logger('bootstrap');
  logger.log({
    event: 'gateway_started',
    port: config.port,
    game_service_url: config.game_service_url,
    knowledge_service_url: config.knowledge_service_url,
    docs: `/${DOCS_PATH}`,
    rate_limit_per_minute: config.rate_limit_per_minute,
    auth_rate_limit_per_minute: config.auth_rate_limit_per_minute,
  });
  if (config.jwt_secret === 'change_me_to_a_long_random_secret') {
    logger.warn({ event: 'insecure_default_jwt_secret', message: 'Set JWT_SECRET outside local development' });
  }
}

void bootstrap();
