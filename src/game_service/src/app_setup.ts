import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { http_exception_filter } from './common/http_exception_filter.js';
import { strip_api_prefix_middleware } from './common/request_logging_middleware.js';

// Shared by main.ts and the e2e tests.
export function configure_app(app: INestApplication): void {
  app.use(strip_api_prefix_middleware);
  app.use(helmet());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: false }));
  app.useGlobalFilters(new http_exception_filter());
  app.enableShutdownHooks();
}

