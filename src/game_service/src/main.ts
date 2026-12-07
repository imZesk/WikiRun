import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { app_module } from './app_module.js';
import { json_logger } from './common/json_logger.js';
import { configure_app } from './app_setup.js';
import { load_app_config } from './config/app_config.js';

async function bootstrap(): Promise<void> {
  const config = load_app_config();
  const logger = new json_logger(config.log_level);
  const app = await NestFactory.create(app_module, { logger, bufferLogs: true });
  configure_app(app);

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('WikiRun game_service')
      .setDescription('Private service: accounts, challenges, attempts, moves, scoring, leaderboard and history. Reached through the gateway at /api.')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('docs', app, document);

  // '::' is dual-stack: reachable via IPv4 and IPv6 (busybox wget resolves localhost to ::1)
  await app.listen(config.port, '::');
  logger.log({ message: 'game_service listening', port: config.port, knowledge_service_url: config.knowledge_service_url }, 'bootstrap');
}

void bootstrap();
