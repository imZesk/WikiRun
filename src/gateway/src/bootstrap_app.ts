import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import { load_app_config } from './common/app_config.js';
import { trusted_proxies } from './common/trusted_proxies.js';

export const API_PREFIX = 'api';
export const DOCS_PATH = 'api/docs';

/** Shared app wiring used by main.ts and the e2e tests. */
export function configure_app(app: NestExpressApplication): INestApplication {
  const config = load_app_config();

  // req.ip (rate limiting) honours X-Forwarded-For only from the nginx container (or loopback), one hop deep:
  // a client hitting the published port 3000 directly cannot choose its own rate-limit key
  const proxies = new trusted_proxies(config.trusted_proxy_hosts);
  void proxies.refresh();
  app.set('trust proxy', proxies.trust);
  app.disable('x-powered-by');
  // JSON request bodies stay tiny (moves, auth, profile edits); avatar/banner uploads are multipart and read
  // only by their two routes (3 MB limit, common/raw_body.ts). Responses can be large (article HTML): compress them
  app.useBodyParser('json', { limit: '32kb' });
  app.use(compression({ threshold: 1024 }));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Swagger UI loads its scripts as files (no inline script needed) but uses inline styles and data: images
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'https://upload.wikimedia.org'],
          // the stack is served over plain http locally; do not force https sub-resources
          'upgrade-insecure-requests': null,
        },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.enableCors({
    origin: config.cors_origins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 600,
  });

  // /media/{file} (avatars, banners) lives outside /api so nginx can proxy /media straight through
  app.setGlobalPrefix(API_PREFIX, { exclude: [{ path: 'media/:file', method: RequestMethod.GET }] });
  // validates the documented DTOs early; the original body is forwarded untouched
  app.useGlobalPipes(new ValidationPipe({ transform: false, whitelist: false, stopAtFirstError: false }));

  const openapi_config = new DocumentBuilder()
    .setTitle('WikiRun public API')
    .setDescription(
      'Public REST API of WikiRun, a race through real English Wikipedia articles: start on one article and reach the target by clicking links inside the article body. All JSON fields are snake_case. ' +
        'Protected routes require `Authorization: Bearer <access_token>` (HS256 JWT from /api/auth/register or /api/auth/login). ' +
        'Social layer (profiles, follows, stats, streaks, achievements, missions, medals, leaderboards, geo) is served by social_service behind the same JWT check. ' +
        'Avatars and banners are public at /media/{file}. Errors always use {status_code, error, message}.',
    )
    .setVersion('3.0.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .addServer('/', 'This gateway')
    .build();
  const document = SwaggerModule.createDocument(app, openapi_config);
  SwaggerModule.setup(DOCS_PATH, app, document, {
    jsonDocumentUrl: `${DOCS_PATH}/openapi.json`,
    customSiteTitle: 'WikiRun API docs',
    swaggerOptions: { persistAuthorization: true },
  });

  return app;
}
